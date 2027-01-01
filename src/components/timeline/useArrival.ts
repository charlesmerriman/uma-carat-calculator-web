import { useLayoutEffect, useRef, type RefObject } from "react"
import { motionMode } from "../../services/motionStore"

/** One after another, 40 ms apart, eight at most: the site's own times (docs/ui-conventions.md, "Animation"). */
const STEP_MS = 40
const MOST = 8

/**
 * Marks what comes in: the line beside the first heading and the cards on the
 * first screen, each card a little after the one above it. The movement itself
 * is CSS (timeline.css, `tl-arrives`), because it has to be there in the first
 * frame, before any animation's own code could have been fetched.
 */
function markArrival(list: HTMLElement): void {
	const rows = [...list.querySelectorAll<HTMLElement>(":scope > [data-row-key]")]
	const line = rows[0]?.querySelector(".tl-month-rule")
	// Measured from the top of the list: the page may still be scrolled to where the last one was.
	const top = list.getBoundingClientRect().top
	const cards = rows
		.slice(0, MOST)
		.filter((row) => row.getBoundingClientRect().top - top < window.innerHeight)
		.flatMap((row) => row.querySelector<HTMLElement>(".tl-anchor") ?? [])
	line?.setAttribute("data-arrives", "line")
	cards.forEach((card, index) => {
		card.style.animationDelay = `${index * STEP_MS}ms`
		card.dataset.arrives = "card"
	})
	const landed = ({ target }: Event) => {
		if (!(target instanceof HTMLElement) || target.dataset.arrives === undefined) return
		delete target.dataset.arrives
		target.style.animationDelay = ""
	}
	list.addEventListener("animationend", landed)
}

/**
 * THE TIMELINE OPENS FROM TODAY: once, as it opens, never for a row that is
 * added later or comes back from a search. Not when a link opened it
 * (`isHeld`): useFocusScroll is holding that card in place and measures it.
 *
 * In a layout effect, so the marks are there before the first frame is drawn.
 */
export function useArrival(list: RefObject<HTMLElement | null>, isHeld: boolean): void {
	const hasOpened = useRef(false)
	useLayoutEffect(() => {
		if (hasOpened.current) return
		hasOpened.current = true
		if (!isHeld && list.current && motionMode() !== "none") markArrival(list.current)
	}, [list, isHeld])
}
