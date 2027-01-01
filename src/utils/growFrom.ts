import { useCallback, type MouseEvent } from "react"
import { motionMode } from "../services/motionStore"

/**
 * WHAT OPENS OUT OF A BUTTON GROWS FROM IT: a window, a menu, a pop-up card. All
 * of them go through this one piece, and all of them close at once.
 *
 *   <section ref={growWindow} className="popup …">      a window in the middle of the screen
 *   <nav ref={growMenu} className="popup …">            what hangs off a button
 *
 * They are ref callbacks (a box with a ref object is handed to them in a layout
 * effect; `useGrowMenu` beside a ref that sets state): the box is measured in the frame it is first drawn in,
 * once it stands where it will stay, and the movement is the stylesheet's
 * (pieces.css, "12. WHAT GROWS"). Something that is on the page while shut
 * calls `growFromPress` itself as it opens.
 *
 * Opened by a shortcut or by the page itself, there is no button to come from,
 * and it grows from its own middle.
 */

interface Point { x: number; y: number }

const PRESSABLE = "button, a, summary, label, input, select, [role='button'], [role='menuitem'], [role='option'], [data-hover-card], [tabindex]"
/** A press this long ago didn't open this. The code of some windows is fetched on the press, so it isn't short. */
const PRESS_LASTS_MS = 3000

let pressed: (Point & { at: number }) | null = null

function onPress(event: Event): void {
	const target = event.target instanceof Element ? event.target : null
	const box = (target?.closest(PRESSABLE) ?? target)?.getBoundingClientRect()
	pressed = box && box.width > 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2, at: performance.now() } : null
}

// Kept from the press, not looked up later: what was pressed is often gone by then (a menu's own item).
if (typeof window !== "undefined") {
	window.addEventListener("pointerdown", onPress, true)
	// A button pressed from the keyboard sends a click and nothing else.
	window.addEventListener("click", onPress, true)
	window.addEventListener("keydown", () => { pressed = null }, true)
}

/** Grow `box` out of the last press, or out of `from` where something else than a press opened it. */
export function growFromPress(box: HTMLElement, kind: "window" | "menu", from?: { getBoundingClientRect: () => Omit<DOMRect, "toJSON"> } | null): void {
	if (motionMode() === "none") return
	// Taken off first, so that what is on the page all along plays it again each time it opens.
	delete box.dataset.grow
	delete box.dataset.dims
	const press = pressed && performance.now() - pressed.at < PRESS_LASTS_MS ? pressed : null
	// Before the first drawing, and after whatever places the box has placed it.
	requestAnimationFrame(() => {
		const opener = from?.getBoundingClientRect()
		const point = opener ? { x: opener.left + opener.width / 2, y: opener.top + opener.height / 2 } : press
		const { left, top, width } = box.getBoundingClientRect()
		if (width === 0) return
		// A box placed by a transform (Floating UI's) is moved by it after the growing, so the point is counted from where it was before.
		const { transform } = getComputedStyle(box)
		const { e, f } = transform === "none" ? { e: 0, f: 0 } : new DOMMatrixReadOnly(transform)
		box.style.transformOrigin = point ? `${point.x - left + e}px ${point.y - top + f}px` : ""
		box.dataset.grow = kind
		// The dark behind it sets off a frame later: a layer as big as the screen, handed to the browser in the
		// frame that answers the press, holds that frame back on a slow phone.
		if (kind === "window") requestAnimationFrame(() => { box.dataset.dims = "" })
	})
}

/** A box is handed to its ref once as it comes onto the page, and again when a parent draws it with another ref. */
const grown = new WeakSet<HTMLElement>()
const grower = (kind: "window" | "menu") => (box: HTMLElement | null) => {
	if (!box || grown.has(box)) return
	grown.add(box)
	growFromPress(box, kind)
}
export const growWindow = grower("window")
export const growMenu = grower("menu")

/** `growMenu` for a box whose own ref sets state. */
export const useGrowMenu = (setBox: (box: HTMLDivElement | null) => void) =>
	useCallback((box: HTMLDivElement | null) => {
		setBox(box)
		growMenu(box)
	}, [setBox])

/** For a <details> that is a menu: on its <summary>'s press. */
export function growDetailsMenu(event: MouseEvent<HTMLElement>): void {
	const details = event.currentTarget.closest("details")
	const menu = details?.querySelector<HTMLElement>("[role='menu']")
	if (menu && !details?.open) growFromPress(menu, "menu")
}
