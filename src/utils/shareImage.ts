/**
 * Turn a piece of the page into a PNG, and hand it to the player: copy it,
 * send it through the device's share sheet, or download it.
 *
 * Generic on purpose (notes/share-plan-image-plan.md): the pull plan's picture
 * uses it now, and the PvP team's picture will draw a different component
 * through the same pipe.
 *
 * Every function here touches `navigator` or `document`, so call them from an
 * event handler or an effect, never while rendering (the /app pages are
 * prerendered; frontend-ui.md).
 */

/** What one panel opening keeps between its redraws (renderNodeToPng). */
export interface DrawCache {
	/** Embedded-font CSS, per set of font families. */
	fonts: Map<string, string>
	/** Each picture's inlined copy by URL, or null when it couldn't be loaded. */
	images: Map<string, string | null>
	/** The art worth checking for once drawn (artMissingFrom). */
	checkable: WeakSet<HTMLImageElement>
}

export function newDrawCache(): DrawCache {
	return { fonts: new Map(), images: new Map(), checkable: new WeakSet() }
}

/** A drawn picture, and how many of its pictures (card art, the avatar) were
 *  left out because they couldn't be loaded. */
export interface DrawnPicture {
	blob: Blob
	missingArt: number
}

/**
 * The most canvas pixels an iPhone or iPad will draw: WebKit caps a canvas at
 * 16,777,216 (4096 x 4096) and draws nothing past it. Kept a little under.
 * Desktop browsers allow far more, so this is the one that binds.
 */
const MAX_CANVAS_PIXELS = 16_000_000

/**
 * The widest picture we make, in real pixels. A one-column picture (960 CSS
 * px: a plan up to 30 banners, a PvP team) still draws at 2x, 1,920 wide. A
 * two-column plan (1,880 CSS px) drew at up to 2x before, capped only by
 * MAX_CANVAS_PIXELS: a tester's 41-banner plan came out 3,246 x 4,928 (16
 * million pixels), far more than any screen shows, and slow on a phone. Capped, it is about 2,000 x 3,030
 * (6 million): the same text, a third of the drawing (board post "Plan
 * Images Export", 2026-11-20).
 */
const MAX_OUTPUT_WIDTH = 2000

/**
 * The scale to draw a `width` x `height` (CSS px) picture at: twice its size,
 * so it stays sharp on a phone, but never wider than MAX_OUTPUT_WIDTH and
 * never past MAX_CANVAS_PIXELS. A very long plan then draws a little softer
 * rather than failing on an iPhone (notes/v2-10-feedback-plan.md, item 2).
 */
export function pixelRatioFor(width: number, height: number): number {
	return Math.min(
		2,
		MAX_OUTPUT_WIDTH / Math.max(1, width),
		Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, width * height))
	)
}

/** How many times Safari's engine may paint one picture, and the wait between. */
const MAX_PAINTS = 10
const PAINT_WAIT_MS = 200

/**
 * Paint until no art is missing, or `maxPaints` is reached. `paint` draws the
 * picture and returns how many pieces of art did not show; so does this.
 *
 * Safari's engine can paint a picture before the art inside it is decoded, and
 * leaves blanks. This looks at the art itself. It used to watch the PNG's file
 * size and stop when two passes in a row added nothing, so three blank passes
 * counted as finished (board post "Plan Images Export", 2026-12-22). Those
 * passes also rebuilt the whole picture each time, so the decoding started
 * over: on a phone that was minutes of work that could still end blank.
 * Repainting ONE loaded picture keeps what has been decoded so far.
 */
export async function paintUntilArtShows(paint: () => number, maxPaints = MAX_PAINTS, waitMs = PAINT_WAIT_MS): Promise<number> {
	let missing = paint()
	for (let count = 1; count < maxPaints && missing > 0; count++) {
		await new Promise((resolve) => setTimeout(resolve, waitMs))
		missing = paint()
	}
	return missing
}

/**
 * Draw `node` as a PNG, at pixelRatioFor its size.
 *
 * `html-to-image` is imported on first use: it never runs during the prerender
 * and stays out of the main bundle. It hands the HTML to the browser to draw
 * (an SVG foreignObject), which is why Tailwind 4's oklch() and color-mix()
 * colours come out right; html2canvas re-implements CSS and can't read them.
 *
 * The art is inlined first (inlineImages), so html-to-image fetches nothing
 * and a picture that can't be loaded is counted, never left out silently.
 *
 * Safari's engine needs three things no other browser does (each reproduced in
 * WebKit, 2026-12-22):
 * - its art checked and, if some is blank, painted again (paintUntilArtShows);
 * - the picture built at its final size, with `zoom`. Stretched onto a bigger
 *   canvas instead, every box-shadow broke into a solid block on the right
 *   half of its box: a row's shadow, a pill's ring;
 * - outlined text pinned (keepTextOutlines).
 *
 * `cache` keeps the embedded-font CSS and the inlined art between the redraws
 * of one panel opening. html-to-image embeds only the font families the
 * picture uses, and a checkbox can add text in another family, so the CSS is
 * kept per set of families.
 */
export async function renderNodeToPng(node: HTMLElement, cache: DrawCache = newDrawCache()): Promise<DrawnPicture> {
	const { getFontEmbedCSS, toSvg } = await import("html-to-image")
	const width = node.offsetWidth
	const height = node.offsetHeight
	const ratio = pixelRatioFor(width, height)
	const notLoaded = await inlineImages(node, ratio, cache)
	const families = fontFamiliesIn(node)
	let fontEmbedCSS = cache.fonts.get(families)
	if (fontEmbedCSS === undefined) {
		fontEmbedCSS = await getFontEmbedCSS(node)
		cache.fonts.set(families, fontEmbedCSS)
	}

	const canvas = document.createElement("canvas")
	canvas.width = Math.round(width * ratio)
	canvas.height = Math.round(height * ratio)
	const context = canvas.getContext("2d")
	if (!context) throw new Error("This browser wouldn't make a canvas.")

	const webkit = isWebKit()
	if (webkit) keepTextOutlines(node)
	const restoreIcons = webkit ? thinIconStrokes(node, ratio) : null
	let svg: string
	try {
		svg = await toSvg(node, webkit
			? {
					fontEmbedCSS,
					width: canvas.width,
					height: canvas.height,
					style: { zoom: String(ratio), width: `${width}px`, height: `${height}px` },
				}
			: { fontEmbedCSS })
	} finally {
		restoreIcons?.()
	}
	const picture = await loadPicture(svg)
	const paint = () => {
		context.clearRect(0, 0, canvas.width, canvas.height)
		context.drawImage(picture, 0, 0, canvas.width, canvas.height)
		return webkit ? artMissingFrom(context, node, ratio, cache) : 0
	}
	// Art that never showed is counted with the art that never loaded, so the
	// panel says so instead of handing over a picture with silent holes.
	const neverShown = await paintUntilArtShows(paint)

	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
	if (!blob) throw new Error("The picture came out empty.")
	return { blob, missingArt: notLoaded + neverShown }
}

/** The built SVG as an image, loaded and ready to paint. */
async function loadPicture(svg: string): Promise<HTMLImageElement> {
	const picture = new Image()
	picture.decoding = "sync"
	await new Promise<void>((resolve, reject) => {
		picture.onload = () => resolve()
		picture.onerror = () => reject(new Error("The picture couldn't be built."))
		picture.src = svg
	})
	await picture.decode()
	return picture
}

/**
 * Keep the outline on outlined text (the Team Rank score) in Safari's engine.
 *
 * html-to-image writes every computed style onto its copy, and that includes
 * the SVG ones: `stroke-width: 1px` and a black `stroke-color`. WebKit lets
 * those two, once set, override `-webkit-text-stroke`, so a 6 px white outline
 * came out as a hairline black one. Setting them to the outline's own values
 * makes both say the same thing.
 */
function keepTextOutlines(node: HTMLElement): void {
	for (const element of node.querySelectorAll<HTMLElement>("*")) {
		const style = getComputedStyle(element)
		const outline = style.getPropertyValue("-webkit-text-stroke-width")
		if (!parseFloat(outline)) continue
		element.style.setProperty("stroke-width", outline)
		element.style.setProperty("stroke-color", style.getPropertyValue("-webkit-text-stroke-color"))
	}
}

/**
 * Thin every line icon's strokes by `ratio` while the picture is built, and
 * return what puts them back.
 *
 * `zoom` reaches an icon twice in WebKit: the icon grows, its strokes with it,
 * and then the `stroke-width` html-to-image wrote on it is zoomed as well. At
 * 2x the chart and the handshake filled in to blobs.
 */
function thinIconStrokes(node: HTMLElement, ratio: number): () => void {
	const icons = [...node.querySelectorAll<SVGSVGElement>("svg")].map((icon) => ({
		icon,
		before: icon.style.strokeWidth,
		drawn: parseFloat(getComputedStyle(icon).strokeWidth) || 0,
	}))
	for (const { icon, drawn } of icons) icon.style.strokeWidth = `${drawn / ratio}px`
	return () => {
		for (const { icon, before } of icons) icon.style.strokeWidth = before
	}
}

/**
 * Swap every <img> in `node` for an inlined copy and wait until each one is
 * decoded. Returns how many couldn't be loaded (those keep their address, and
 * html-to-image draws them blank).
 *
 * Each file is fetched afresh (`cache: "reload"`), never from the page's
 * cache. The image CDN sends its CORS header only to a request that carries
 * an Origin, and the page's own <img> tags send none, so a cached copy may
 * lack the header and fail a CORS read: one of the two suspects for the blank
 * art on iPhones (v2.10). `images` keeps the results for one panel opening.
 *
 * This edits the off-screen copy of the picture in place. It exists only to
 * be drawn and is unmounted when the panel closes, and React leaves an
 * attribute alone until its prop changes, so the inlined copy stays put
 * across redraws. Lazy images are made eager first: an off-screen lazy image
 * never loads, and decode() would wait for it forever.
 *
 * `decoding="sync"` is what gets the art onto an iPhone's picture. The copy
 * html-to-image makes keeps the attribute, and FramedUma and FramedCard ask for
 * "async", which lets Safari's engine paint first and decode later: measured in
 * WebKit on a 36-banner plan, 0 of 69 pictures showed on the first paint with
 * "async" and all 69 with "sync".
 */
async function inlineImages(node: HTMLElement, ratio: number, { images, checkable }: DrawCache): Promise<number> {
	const results = await Promise.all(
		[...node.querySelectorAll("img")].map(async (img) => {
			const url = img.getAttribute("src")
			if (!url || url.startsWith("data:")) return true
			let inlined = images.get(url)
			if (inlined === undefined) {
				inlined = await fetchAsDataUrl(url)
				images.set(url, inlined)
			}
			if (inlined === null) return false
			img.loading = "eager"
			img.decoding = "sync"
			img.src = inlined
			try {
				await img.decode()
				if (await shrinkToDrawnSize(img, ratio)) checkable.add(img)
				return true
			} catch {
				return false
			}
		})
	)
	return results.filter((loaded) => !loaded).length
}

/** Art is kept at this many times the size it is drawn, so it stays sharp. */
const ART_OVERSAMPLE = 1.5

/**
 * Swap an inlined picture for one near the size it is drawn at, and say whether
 * it is worth checking for once drawn (contrastIn).
 *
 * The art files are full size and a plan draws them as thumbnails. Whole, a
 * 36-banner plan's art was 15 MB, and 53 MB once written into the SVG, which
 * is most of what a phone spent its minutes on. An SVG file (a frame, an icon)
 * is small and sharp at any size, so it stays as it is.
 */
async function shrinkToDrawnSize(img: HTMLImageElement, ratio: number): Promise<boolean> {
	if (img.src.startsWith("data:image/svg")) return false
	const { naturalWidth, naturalHeight } = img
	const box = img.getBoundingClientRect()
	if (!naturalWidth || !naturalHeight || !box.width || !box.height) return false
	// The larger of the two, so art that is cropped to its box still fills it.
	const needed = Math.max(box.width / naturalWidth, box.height / naturalHeight) * ratio * ART_OVERSAMPLE
	const scale = Math.min(1, needed)
	const canvas = document.createElement("canvas")
	canvas.width = Math.max(1, Math.round(naturalWidth * scale))
	canvas.height = Math.max(1, Math.round(naturalHeight * scale))
	const context = canvas.getContext("2d")
	if (!context) return false
	context.imageSmoothingQuality = "high"
	context.drawImage(img, 0, 0, canvas.width, canvas.height)
	const busy = contrastIn(context, 0, 0, canvas.width, canvas.height) >= BUSY_ART
	// Not worth a new copy for a small saving.
	if (scale < 0.8) {
		img.src = canvas.toDataURL("image/png")
		await img.decode()
	}
	return busy && isPlainlyDrawn(img)
}

/** Whether `img` is drawn at full strength: a faded backdrop (the team
 *  picture's event art, at 15%) has too little contrast left to check. */
function isPlainlyDrawn(img: HTMLImageElement): boolean {
	return parseFloat(getComputedStyle(img).opacity) > 0.9
}

/** Contrast (0 to 765, the three channels added) a piece of art must have to be
 *  checked for, and the least it shows once drawn. Far apart on purpose: only a
 *  blank box where busy art should be counts as missing. */
const BUSY_ART = 150
const BLANK_BOX = 30

/** How many of `node`'s checkable pictures are still a flat box on the canvas. */
function artMissingFrom(context: CanvasRenderingContext2D, node: HTMLElement, ratio: number, { checkable }: DrawCache): number {
	const origin = node.getBoundingClientRect()
	return [...node.querySelectorAll("img")].filter((img) => {
		if (!checkable.has(img)) return false
		const box = img.getBoundingClientRect()
		return contrastIn(context, (box.left - origin.left) * ratio, (box.top - origin.top) * ratio, box.width * ratio, box.height * ratio) < BLANK_BOX
	}).length
}

/**
 * The spread between the darkest and the lightest pixel in the middle of a box.
 * The middle only, so a frame or a badge at the edge isn't read as art.
 */
function contrastIn(context: CanvasRenderingContext2D, left: number, top: number, width: number, height: number): number {
	const { data } = context.getImageData(
		Math.round(left + width * 0.25),
		Math.round(top + height * 0.3),
		Math.max(1, Math.round(width * 0.5)),
		Math.max(1, Math.round(height * 0.4))
	)
	let darkest = 765
	let lightest = 0
	// Every third pixel is plenty to tell art from a flat box.
	for (let at = 0; at < data.length; at += 12) {
		const light = data[at] + data[at + 1] + data[at + 2]
		darkest = Math.min(darkest, light)
		lightest = Math.max(lightest, light)
	}
	return lightest - darkest
}

/** `url` as a data: URL, read with a fresh CORS request, or null if it fails. */
async function fetchAsDataUrl(url: string): Promise<string | null> {
	try {
		const response = await fetch(url, { mode: "cors", cache: "reload" })
		if (!response.ok) return null
		const blob = await response.blob()
		return await new Promise<string>((resolve, reject) => {
			const reader = new FileReader()
			reader.onload = () => resolve(reader.result as string)
			reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the picture."))
			reader.readAsDataURL(blob)
		})
	} catch {
		return null
	}
}

/** Every font family `node` draws with, as one key: what html-to-image's
 *  font embedding depends on. */
function fontFamiliesIn(node: HTMLElement): string {
	const families = new Set<string>()
	for (const element of [node, ...node.querySelectorAll("*")]) {
		families.add(getComputedStyle(element).fontFamily)
	}
	return [...families].sort().join("|")
}

/**
 * Whether this browser runs Safari's engine (WebKit), which renderNodeToPng
 * draws for differently. Every browser on an iPhone or iPad does, since
 * Apple requires it (Chrome there says "CriOS", Firefox "FxiOS"); an iPad asking
 * for the desktop site calls itself a Mac but has a touch screen; and Safari on
 * a Mac is WebKit without Chrome's or Edge's name in its user agent.
 */
export function isWebKit(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints): boolean {
	const safari = /AppleWebKit/.test(userAgent) && !/Chrome|Chromium|Android|Edg|OPR/.test(userAgent)
	return isAppleTouch(userAgent, touchPoints) || safari
}

/** What this browser can do with a picture. Download always works. */
export interface ShareSupport {
	copy: boolean
	share: boolean
	/** An iPhone or iPad that can Share: the share sheet's "Save Image" is the
	 *  only way into Photos (Download lands in Files), so the panel leads with
	 *  Share and leaves Download out. */
	preferShare: boolean
}

/** An iPhone or iPad, the desktop-site iPad included (it calls itself a Mac
 *  but has a touch screen). */
function isAppleTouch(userAgent: string, touchPoints: number): boolean {
	return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)
}

export function shareSupport(): ShareSupport {
	const copy = typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function"
	let share = false
	try {
		// Desktop browsers often have navigator.share but refuse files, so ask
		// about a file specifically.
		share =
			typeof navigator.canShare === "function" &&
			navigator.canShare({ files: [new File([], "plan.png", { type: "image/png" })] })
	} catch {
		share = false
	}
	return { copy, share, preferShare: share && isAppleTouch(navigator.userAgent, navigator.maxTouchPoints) }
}

/** Put the picture on the clipboard, ready to paste into Discord or a post. */
export async function copyImage(blob: Blob): Promise<void> {
	await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
}

/** Open the device's share sheet with the picture. Rejects if the player cancels. */
export async function shareImageFile(blob: Blob, filename: string, title: string): Promise<void> {
	await navigator.share({ files: [new File([blob], filename, { type: blob.type })], title })
}

/** Save the picture as a file. */
export function downloadImage(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = filename
	document.body.append(link)
	link.click()
	link.remove()
	// After the click has had its turn: revoking at once can cancel the save.
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}
