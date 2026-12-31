import { afterAnswer, canPlay, inWindow } from "../play"

/**
 * THE TILE FLIES INTO ITS PAGE. A press on an Encyclopedia tile sends its
 * picture up into the page's header, while the thin bar of colour under it grows
 * into the header's field. Back sends her home to her own tile.
 *
 * Four moments, because the tile and the header are never on the page together:
 *   look      as the browser sets off, and nothing has moved yet: where she is
 *   liftOff   as React takes that page away: her picture stays, just where it was
 *   landOn…   when the next page is drawn: it flies to its place in it
 *   (or not)  a page that doesn't come in time, a tile that isn't on screen: it
 *             goes, and the page is as it always was
 *
 * What flies is the old page's own picture and not a copy of it (motion/copy.ts): it
 * is needed in the very frame that page goes, and a copy has nothing in it yet.
 *
 * The page is whole and works from the first moment. All that is held back is the
 * picture this one is on its way to, by an animation, so nothing can leave it hidden.
 */

const FLIGHT: KeyframeAnimationOptions = { duration: 460, easing: "cubic-bezier(0.3, 0, 0.1, 1)", fill: "both" }
/** The share of the flight after which she is as good as there. */
const NEARLY = 0.85
/** How long she waits for a page whose data is still on its way. */
const HOLD_MS = 1200
/** Between the press and the page going. Later than that, something else opened it. */
const LOOK_MS = 5000
/** After landing, for a header whose own, larger picture isn't here yet. */
const PICTURE_MS = 1000

const tileOf = (page: string) => document.querySelector<HTMLAnchorElement>(`:is(.enc-grid .enc-tile, .enc-skills--plates .enc-skill)[href=${JSON.stringify(page)}]`)
const TILE_ART = ".enc-tile__art, .enc-tile__art--card, img.enc-skill__icon"
const TILE_BAR = ".enc-tile__silk"
const HERO = ".enc-page > .enc-hero"
const HERO_ART = ":scope > .enc-hero__artbox > *"
const HERO_FIELD = ":scope > .enc-hero__field"
/** What React takes away when a list or a page of hers is left. */
const GOING = ".enc-listwrap, .enc-page"

/** A page's two colours: they are its article's, so a copy outside it brings its own. */
type Silks = Record<"--c1" | "--c2", string>
const silksOf = (hero: HTMLElement): Silks => {
	const style = getComputedStyle(hero)
	return { "--c1": style.getPropertyValue("--c1"), "--c2": style.getPropertyValue("--c2") }
}

interface Look {
	at: number
	/** Where the reader is going, and the page of hers that is one end of it. */
	to: string
	page: string
	picture: HTMLElement
	/** In the window, or there is nothing to look at. */
	box: DOMRect
	/** The bar or the header whose colours fly, and where it is. Only a header is copied. */
	colours: { box: DOMRect; from?: { hero: HTMLElement; field: DOMRect; silks: Silks } } | null
}
interface Copy extends Look {
	copy: HTMLElement
	field: HTMLElement | null
	/** What the next page doesn't show until she is on her way to it. */
	held: Animation[]
	/** Runs out when no page comes for her. */
	wait: ReturnType<typeof setTimeout>
}

const plain = (path: string) => path.replace(/\/+$/, "")
const here = () => plain(location.pathname)

let looked: Look | null = null
let held: Copy | null = null
/** Ends whatever is in the air, with the page as it is. */
let land = () => {}

/** The coloured part of a header, which is what a tile's bar grows into. */
function fieldBox(hero: HTMLElement, box: DOMRect): DOMRect {
	const style = getComputedStyle(hero.querySelector(HERO_FIELD) ?? hero, "::before")
	return new DOMRect(box.left, box.top, parseFloat(style.width) || box.width, parseFloat(style.height) || box.height)
}

function look(to: string): Look | null {
	const from = here()
	const hero = document.querySelector<HTMLElement>(HERO)
	const picture = hero?.querySelector<HTMLElement>(HERO_ART)
	if (hero && picture) {
		// Home is the list her page belongs to and nothing above it: every page here is under /app too.
		if (from.slice(0, from.lastIndexOf("/")) !== to) return null
		const place = picture.getBoundingClientRect()
		if (!inWindow(place)) return null
		const box = hero.getBoundingClientRect()
		return {
			at: performance.now(), to, page: from, picture, box: place,
			colours: { box, from: { hero, field: fieldBox(hero, box), silks: silksOf(hero) } },
		}
	}
	const tile = tileOf(to)
	const small = tile?.querySelector<HTMLElement>(TILE_ART)
	if (!tile || !small) return null
	const place = small.getBoundingClientRect()
	if (!inWindow(place)) return null
	const bar = tile.querySelector(TILE_BAR)
	return { at: performance.now(), to, page: to, picture: small, box: place, colours: bar && { box: bar.getBoundingClientRect() } }
}

/**
 * The link that was pressed has the focus, and goes with its page. Taking a focused
 * link off the page makes the browser work out every style on it first, and by then
 * React has changed enough of it that this is the whole list, about to be gone: a fifth
 * of a second on a slowed one. Let go of now, while nothing has changed, it costs
 * nothing, and it ends with no focus either way. A keyboard's shows, so it stays.
 */
function letGoOfFocus(): void {
	const focused = document.activeElement
	if (focused instanceof HTMLElement && focused.closest(GOING) && !focused.matches(":focus-visible")) focused.blur()
}

/**
 * Look as the browser sets off for another page, by a link or by Back. Its own
 * `navigate` event is the one moment before both that: a listener for Back alone
 * (`popstate`) runs after the router's, when React has changed the page already. A
 * browser without it opens the page as it always has.
 */
export function watch(): () => void {
	const { navigation } = window as { navigation?: EventTarget }
	const leaves = (event: Event) => {
		const { navigationType, destination } = event as Event & { navigationType: string; destination: { url: string } }
		if (navigationType !== "push" && navigationType !== "traverse") return
		const { origin, pathname } = new URL(destination.url)
		const to = plain(pathname)
		looked = origin === location.origin && to !== here() ? look(to) : null
		if (looked) letGoOfFocus()
	}
	navigation?.addEventListener("navigate", leaves)
	return () => navigation?.removeEventListener("navigate", leaves)
}

/** Puts something the page has no more use for over the page, at `box`. */
function lift(piece: HTMLElement, box: DOMRect): HTMLElement {
	piece.inert = true
	piece.setAttribute("aria-hidden", "true")
	Object.assign(piece.style, {
		position: "fixed", zIndex: "60", margin: "0", pointerEvents: "none", transformOrigin: "0 0",
		top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px`,
	})
	document.body.append(piece)
	return piece
}

/** A copy of a header's colours alone: the header's own box, so they are cut and slanted as they are in it. */
function liftField(hero: HTMLElement, box: DOMRect, silks: Silks): HTMLElement {
	const shell = hero.cloneNode(false) as HTMLElement
	const field = hero.querySelector(HERO_FIELD)
	if (field) shell.append(field.cloneNode(true))
	const copy = lift(shell, box)
	for (const [name, colour] of Object.entries(silks)) copy.style.setProperty(name, colour)
	Object.assign(copy.style, { zIndex: "59", minHeight: "0", background: "none", boxShadow: "none" })
	return copy
}

/**
 * As the page goes: she stays where she was, over the next one. It asks the page
 * nothing, not even the window's size (inWindow): React is halfway through changing it,
 * and it would be laid out as it is now and then once more when it is whole.
 */
export function liftOff(): void {
	const from = looked
	looked = null
	if (!from || from.to !== here() || performance.now() - from.at > LOOK_MS || !canPlay()) return
	land()
	const copy = lift(from.picture, from.box)
	// Her shadow belongs to the place she lands in.
	Object.assign(copy.style, { boxShadow: "none", filter: "none" })
	// Going home, her colours stay with her. Coming from a tile they are its header's to give.
	const header = from.colours?.from
	const field = from.colours && header ? liftField(header.hero, from.colours.box, header.silks) : null
	const mine: Copy = { ...from, copy, field, held: [], wait: setTimeout(() => land(), HOLD_MS) }
	held = mine
	const input = new AbortController()
	for (const type of ["pointerdown", "keydown", "wheel", "touchmove"]) addEventListener(type, () => land(), { capture: true, passive: true, signal: input.signal })
	land = () => {
		clearTimeout(mine.wait)
		input.abort()
		copy.remove()
		mine.field?.remove()
		for (const one of mine.held) one.cancel()
		if (held === mine) held = null
		land = () => {}
	}
}

/** Loaded and decoded: a picture that is only loaded can still be empty for a frame or two. */
const pictureHere = (picture: HTMLElement) =>
	Promise.race([
		Promise.all([picture, ...picture.querySelectorAll("img")].map((one) => (one instanceof HTMLImageElement ? one.decode().catch(() => {}) : null))),
		new Promise((resolve) => setTimeout(resolve, PICTURE_MS)),
	])

interface Colours {
	/** The header's box, and the part of it that is coloured. */
	box: DOMRect
	field: DOMRect
	bar: DOMRect
	/** The copy that flies, and what it is a copy of when that is on the page. */
	copy: HTMLElement
	real: Element | null
}

/** The copy goes to `picture`, and the colours between a tile's bar and a header. */
function flyTo(flying: Copy, picture: HTMLElement, opening: boolean, colours: Colours | null): void {
	const { copy, box: from } = flying
	const to = picture.getBoundingClientRect()
	flying.field = colours?.copy ?? flying.field
	const hidden = [picture.animate([{ opacity: 0 }, { opacity: 0, offset: NEARLY }, { opacity: 1 }], { duration: FLIGHT.duration, fill: "backwards" })]
	if (colours) {
		const { box, field, bar } = colours
		const flat = { transform: `translate(${bar.left - box.left}px, ${bar.top - box.top}px) scale(${bar.width / field.width}, ${bar.height / field.height})` }
		colours.copy.animate(opening ? [flat, { transform: "none" }] : [{ transform: "none" }, flat], FLIGHT)
		if (colours.real) {
			// The last stretch gives way to the header's own, which has her number and her shadow over it.
			hidden.push(colours.real.animate([{ opacity: 0 }, { opacity: 0, offset: NEARLY }, { opacity: 1, offset: NEARLY }, { opacity: 1 }], { duration: FLIGHT.duration, fill: "backwards" }))
			colours.copy.animate([{ opacity: 1 }, { opacity: 1, offset: NEARLY }, { opacity: 0 }], { duration: FLIGHT.duration, fill: "both" })
		}
	}
	const travel = copy.animate(
		[{ transform: "none" }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})` }],
		FLIGHT
	)
	const clear = land
	const down = () => {
		for (const one of hidden) one.cancel()
		clear()
	}
	land = down
	travel.finished.then(() => pictureHere(picture)).then(() => { if (land === down) land() }, () => {})
}

const hold = (piece: Element) => piece.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 0, fill: "forwards" })

/**
 * The frame that answers the press shows the page with her copy where it was, and
 * holds back what flies in. She is measured and sent off after it. By then Back
 * has put the scroll where it was too, which takes a frame of its own when the
 * list is drawn a moment late (hooks/useScrollReset.ts).
 */
function onceShown(pieces: (Element | null | undefined)[], play: (flying: Copy) => boolean): void {
	const flying = held
	if (!flying) return
	for (const piece of pieces) if (piece) flying.held.push(hold(piece))
	afterAnswer(() => {
		if (held !== flying) return
		held = null
		clearTimeout(flying.wait)
		const waiting = flying.held
		flying.held = []
		if (!play(flying)) land()
		for (const one of waiting) one.cancel()
	})
}

/** A detail page's header is on the page. Whether her copy is on its way into it. */
export function landOnPage(): boolean {
	if (held?.page !== here()) return false
	const hero = document.querySelector<HTMLElement>(HERO)
	const picture = hero?.querySelector<HTMLElement>(HERO_ART)
	onceShown([picture, held.colours && hero?.querySelector(HERO_FIELD)], (flying) => {
		if (!hero || !picture || !inWindow(picture.getBoundingClientRect())) return false
		const box = hero.getBoundingClientRect()
		const colours = flying.colours && {
			box, field: fieldBox(hero, box), bar: flying.colours.box, copy: liftField(hero, box, silksOf(hero)), real: hero.querySelector(HERO_FIELD),
		}
		flyTo(flying, picture, true, colours)
		return true
	})
	return true
}

/** A list's tiles are on the page: hers is one of them if she came from its page. */
export function landOnList(): void {
	const tile = held && tileOf(held.page)
	const picture = tile?.querySelector<HTMLElement>(TILE_ART)
	onceShown([picture], (flying) => {
		if (!tile || !picture || !inWindow(picture.getBoundingClientRect())) return false
		const bar = tile.querySelector(TILE_BAR)?.getBoundingClientRect()
		const { box, from } = flying.colours ?? {}
		flyTo(flying, picture, false, bar && box && from && flying.field ? { box, field: from.field, bar, copy: flying.field, real: null } : null)
		return true
	})
}
