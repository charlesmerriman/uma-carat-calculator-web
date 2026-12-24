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

/** Art as the picture carries it, and whether it is busy enough to check for once drawn. */
interface ArtCopy {
	src: string
	busy: boolean
}

/** What one panel opening keeps between its redraws (renderNodeToPng). */
export interface DrawCache {
	/** Embedded-font CSS, per set of font families. */
	fonts: Map<string, string>
	/** Each file, loaded once by URL however many times it is drawn, or null
	 *  when it couldn't be. */
	images: Map<string, Promise<HTMLImageElement | null>>
	/** Each file's copy near the size it is drawn at, by URL and size. */
	copies: Map<string, ArtCopy>
	/** The art worth checking for once drawn (artMissingFrom). */
	checkable: WeakSet<HTMLImageElement>
}

export function newDrawCache(): DrawCache {
	return { fonts: new Map(), images: new Map(), copies: new Map(), checkable: new WeakSet() }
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
 * What was painted is checked in every browser: blank art or a hole is painted
 * again (paintUntilArtShows), and what stays blank is said so. Safari's engine
 * is the one known to need the repaints.
 *
 * Safari's engine needs two things no other browser does (each reproduced in
 * WebKit, 2026-12-22):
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
	const { toSvg } = await import("html-to-image")
	const width = node.offsetWidth
	const height = node.offsetHeight
	const ratio = pixelRatioFor(width, height)
	const notLoaded = await inlineImages(node, ratio, cache)
	const families = fontFamiliesIn(node)
	const fontsKey = [...families].sort().join("|")
	let fontEmbedCSS = cache.fonts.get(fontsKey)
	if (fontEmbedCSS === undefined) {
		fontEmbedCSS = await embedFonts(families)
		cache.fonts.set(fontsKey, fontEmbedCSS)
	}

	const canvas = document.createElement("canvas")
	canvas.width = Math.round(width * ratio)
	canvas.height = Math.round(height * ratio)
	const context = softwareContext(canvas)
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
	const picture = await loadImage(svg)
	const paint = () => {
		context.clearRect(0, 0, canvas.width, canvas.height)
		context.drawImage(picture, 0, 0, canvas.width, canvas.height)
		// A hole counts as one missing piece, so it is painted again like blank art.
		return artMissingFrom(context, node, ratio, cache) + (hasHoles(context) ? 1 : 0)
	}
	// Art that never showed is counted with the art that never loaded, so the
	// panel says so instead of handing over a picture with silent holes.
	const neverShown = await paintUntilArtShows(paint)
	// Without its ground a picture is unreadable, so none is better than this one.
	if (hasHoles(context)) throw new Error("The picture came out with holes in it.")

	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
	if (!blob) throw new Error("The picture came out empty.")
	return { blob, missingArt: notLoaded + neverShown }
}

/**
 * A canvas drawn by the processor, never the graphics card.
 *
 * Firefox can put a canvas on the graphics card, where work can be lost without
 * an error. That is the likely cause of the pictures some players got with
 * whatever is painted first gone, the ground and half of a plan's text (board
 * post "Shared pictures come out broken in Firefox", 2026-12-24); it couldn't be
 * reproduced here, so hasHoles checks for it too. Every canvas here is painted
 * and read back, which is what `willReadFrequently` is for: it keeps the canvas
 * in ordinary memory.
 */
function softwareContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
	return canvas.getContext("2d", { willReadFrequently: true })
}

/** How many points hasHoles looks at, across and down. */
const HOLE_GRID = 24

/**
 * Whether any of the picture is see-through. Every picture has a solid ground
 * from edge to edge, so one clear point means part of it was never painted.
 */
export function hasHoles(context: CanvasRenderingContext2D): boolean {
	const { width, height } = context.canvas
	for (let row = 0; row < HOLE_GRID; row++) {
		const { data } = context.getImageData(0, Math.floor(((row + 0.5) * height) / HOLE_GRID), width, 1)
		for (let column = 0; column < HOLE_GRID; column++) {
			if (data[Math.floor(((column + 0.5) * width) / HOLE_GRID) * 4 + 3] < 255) return true
		}
	}
	return false
}

/**
 * `src` as an image of its own, loaded and ready to paint.
 *
 * Always a new Image, never an element already showing something else. Firefox
 * answers `decode()` on an element whose `src` was just changed from the file it
 * is letting go of: it says ready too early, or throws "Invalid image request".
 * `load` is the event to trust. `decode()` after it only gets Safari's engine to
 * decode ahead of the paint, so its complaint is no reason to give up.
 */
async function loadImage(src: string): Promise<HTMLImageElement> {
	const image = new Image()
	image.decoding = "sync"
	await new Promise<void>((resolve, reject) => {
		image.onload = () => resolve()
		image.onerror = () => reject(new Error("The picture couldn't be built."))
		image.src = src
	})
	await image.decode().catch(() => undefined)
	return image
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
 * Swap every <img> in `node` for an inlined copy near the size it is drawn at.
 * Returns how many couldn't be loaded (those keep their address, and
 * html-to-image draws them blank).
 *
 * The copy is made from an image of its own (loadImage), and only the finished
 * copy goes on the element. Working on the element itself raced in Firefox: on a
 * results picture over 100 of 157 images failed `decode()` that way (measured in
 * 142), and a copy taken before the new file has arrived is a copy of nothing.
 * Players on Firefox got pictures with most of the small faces blank (2026-12-24).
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
 * never loads, and html-to-image's copy keeps the attribute.
 *
 * `decoding="sync"` is what gets the art onto an iPhone's picture. The copy
 * html-to-image makes keeps the attribute, and FramedUma and FramedCard ask for
 * "async", which lets Safari's engine paint first and decode later: measured in
 * WebKit on a 36-banner plan, 0 of 69 pictures showed on the first paint with
 * "async" and all 69 with "sync".
 */
async function inlineImages(node: HTMLElement, ratio: number, cache: DrawCache): Promise<number> {
	const { images, checkable } = cache
	const results = await Promise.all(
		[...node.querySelectorAll("img")].map(async (img) => {
			const url = img.getAttribute("src")
			if (!url || url.startsWith("data:")) return true
			// The promise is kept, not its answer, so 80 tickets of three umas
			// asking at once still fetch three files.
			let loading = images.get(url)
			if (!loading) {
				loading = loadInlined(url)
				images.set(url, loading)
			}
			const art = await loading
			if (!art) return false
			const copy = copyAtDrawnSize(art, url, img, ratio, cache)
			img.loading = "eager"
			img.decoding = "sync"
			img.src = copy.src
			if (copy.busy && isPlainlyDrawn(img)) checkable.add(img)
			return true
		})
	)
	return results.filter((loaded) => !loaded).length
}

/** The file at `url`, inlined and loaded, or null if it can't be. */
async function loadInlined(url: string): Promise<HTMLImageElement | null> {
	const inlined = await fetchAsDataUrl(url)
	return inlined === null ? null : loadImage(inlined).catch(() => null)
}

/** Art is kept at this many times the size it is drawn, so it stays sharp. */
const ART_OVERSAMPLE = 1.5

/**
 * `art` near the size `img` is drawn at, and whether it is worth checking for
 * once drawn (contrastIn).
 *
 * The art files are full size and a plan draws them as thumbnails. Whole, a
 * 36-banner plan's art was 15 MB, and 53 MB once written into the SVG, which
 * is most of what a phone spent its minutes on. An SVG file (a frame, an icon)
 * is small and sharp at any size, so it stays as it is.
 */
function copyAtDrawnSize(art: HTMLImageElement, url: string, img: HTMLImageElement, ratio: number, { copies }: DrawCache): ArtCopy {
	const whole = { src: art.src, busy: false }
	if (art.src.startsWith("data:image/svg")) return whole
	const { naturalWidth, naturalHeight } = art
	const box = img.getBoundingClientRect()
	if (!naturalWidth || !naturalHeight || !box.width || !box.height) return whole
	// The larger of the two, so art that is cropped to its box still fills it.
	const needed = Math.max(box.width / naturalWidth, box.height / naturalHeight) * ratio * ART_OVERSAMPLE
	const scale = Math.min(1, needed)
	const width = Math.max(1, Math.round(naturalWidth * scale))
	const height = Math.max(1, Math.round(naturalHeight * scale))
	const key = `${width}x${height} ${url}`
	const made = copies.get(key)
	if (made) return made
	const canvas = document.createElement("canvas")
	canvas.width = width
	canvas.height = height
	const context = softwareContext(canvas)
	if (!context) return whole
	context.imageSmoothingQuality = "high"
	context.drawImage(art, 0, 0, width, height)
	const contrast = contrastIn(context, 0, 0, width, height)
	const copy = {
		// Not worth a new copy for a small saving, and never one that came out blank.
		src: scale < 0.8 && contrast > 0 ? canvas.toDataURL("image/png") : art.src,
		busy: contrast >= BUSY_ART,
	}
	copies.set(key, copy)
	return copy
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

/** A family name as every place spells it: no quotes, no spaces around it. */
function familyName(name: string): string {
	return name.trim().replace(/["']/g, "")
}

/** Every font family `node` draws with, fallbacks included. */
function fontFamiliesIn(node: HTMLElement): Set<string> {
	const families = new Set<string>()
	for (const element of [node, ...node.querySelectorAll("*")]) {
		for (const name of getComputedStyle(element).fontFamily.split(",")) families.add(familyName(name))
	}
	return families
}

/**
 * The page's @font-face rules for `families`, with the font files written into
 * them: the picture is drawn as a document of its own, which can't reach the
 * page's fonts.
 *
 * Ours, not html-to-image's getFontEmbedCSS. That one reads a rule's family as
 * `rule.style.fontFamily`, which some Firefox versions leave undefined
 * (reproduced in 142), and then throws: no picture at all. `getPropertyValue`
 * works in every browser. It also copied other sites' stylesheets (the ads')
 * into the page on the way; a sheet we may not read is skipped here.
 */
export async function embedFonts(families: Set<string>): Promise<string> {
	const rules: Array<{ css: string; base: string }> = []
	for (const sheet of document.styleSheets) {
		let found: CSSRule[]
		try {
			found = [...sheet.cssRules]
		} catch {
			continue
		}
		for (const rule of found) {
			if (!(rule instanceof CSSFontFaceRule)) continue
			if (!families.has(familyName(rule.style.getPropertyValue("font-family")))) continue
			rules.push({ css: rule.cssText, base: sheet.href ?? document.baseURI })
		}
	}
	const embedded = await Promise.all(
		rules.map(async ({ css, base }) => {
			let result = css
			for (const [whole, , address] of css.matchAll(/url\((["']?)(.*?)\1\)/g)) {
				if (address.startsWith("data:")) continue
				const inlined = await fetchAsDataUrl(new URL(address, base).href)
				// A font that won't load falls back to the next family, as on the page.
				if (inlined) result = result.replace(whole, () => `url("${inlined}")`)
			}
			return result
		})
	)
	return embedded.join("\n")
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
