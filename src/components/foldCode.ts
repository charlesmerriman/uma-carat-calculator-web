import type { MouseEvent } from "react"
import { fetchMotionCode, motionCodeNow, whenIdle } from "../motion/play"
import { motionMode, type MotionMode } from "../services/motionStore"

/** What components/Fold.tsx moves with, fetched on demand. */
export const loadFold = () => import("../motion/fold")

const asked = new Set<MotionMode>()
/** Once for the page, however many foldouts it has, and never under None. Max's half is fetched under Max alone. */
export function askForFold(): void {
	const mode = motionMode()
	if (mode === "none" || asked.has(mode)) return
	asked.add(mode)
	whenIdle(() => {
		fetchMotionCode(loadFold)
			.then(async (fold) => { if (mode === "max") fold.uncoverWith((await import("../motion/max/uncover")).uncover) })
			.catch(() => asked.delete(mode))
	})
}

/**
 * The same for a <details>, whose text has to be findable while it is shut: on
 * its <summary>'s press, with the part marked `data-fold-body`. Without the
 * code the press is the browser's own.
 */
export function pressDetails(event: MouseEvent<HTMLElement>): void {
	const details = event.currentTarget.closest("details")
	const body = details?.querySelector<HTMLElement>("[data-fold-body]")
	const code = motionCodeNow(loadFold)
	if (!details || !body || !code) return
	event.preventDefault()
	if (details.open && details.dataset.shutting === undefined) {
		// The arrow's own sign (pieces.css): the browser still has it open.
		details.dataset.shutting = ""
		const shut = () => {
			details.open = false
			delete details.dataset.shutting
		}
		const slideUp = code.shutFold(body, shut)
		if (!slideUp) return
		shut()
		slideUp()
	} else {
		delete details.dataset.shutting
		details.open = true
		code.openFold(body)
	}
}
