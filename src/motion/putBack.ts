import "./putBack.css"

const SIDEWAYS = 60
const LEAVE_MS = 150

/** The way out of a row that isn't on the new list, and the way in of one that wasn't on the old. */
const LEAVE: Keyframe[] = [{ transform: "none", opacity: 1 }, { transform: `translateX(${-SIDEWAYS}px)`, opacity: 0 }]
export const DEAL_IN: Keyframe[] = [{ transform: `translateX(${SIDEWAYS}px)`, opacity: 0 }, { transform: "none", opacity: 1 }]

export const leaveLeft = (row: HTMLElement): Animation => row.animate(LEAVE, { duration: LEAVE_MS, easing: "ease-in", fill: "forwards" })

/**
 * Rows React has just taken off the page, back on it and nobody's any more: over the
 * new ones, each `top` pixels from the list's own top. Returns what takes them off.
 */
export function putBack(list: HTMLElement, rows: Iterable<{ row: HTMLElement; top: number }>): () => void {
	const old = list.cloneNode(false) as HTMLElement
	for (const { name } of [...old.attributes]) if (name !== "class") old.removeAttribute(name)
	old.classList.add("put-back")
	old.inert = true
	old.setAttribute("aria-hidden", "true")
	for (const { row, top } of rows) {
		row.style.top = `${top}px`
		old.append(row)
	}
	list.before(old)
	return () => old.remove()
}
