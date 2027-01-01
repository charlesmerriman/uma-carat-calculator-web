import { inWindow } from "../play"
import { createRoller } from "../roll"

/**
 * THE COLLECTION'S COUNTS, over its tabs: the ones that changed roll one after
 * another (useCountsLand.ts). The bars under them are at their new length at once.
 */

/** Further apart than a list's 40 ms: these stand so far from each other that closer looks like one change. */
const STEP_MS = 120

export function createCounts(root: HTMLElement) {
	const roller = createRoller()
	const last = new Map<HTMLElement, string>()

	return {
		/** In a layout effect, whenever a count has changed or the import panel has closed. */
		follow(isImporting: boolean): void {
			const turned: HTMLElement[] = []
			for (const figure of root.querySelectorAll<HTMLElement>("[data-figure]")) {
				const text = figure.firstChild?.nodeValue ?? ""
				const was = last.get(figure)
				if (was === text) continue
				// Scrolled down to the panel's Save: it rolls once the panel is gone and the page has moved up.
				if (was !== undefined && isImporting && !inWindow(figure.getBoundingClientRect())) continue
				last.set(figure, text)
				if (was === undefined) roller.learn([figure])
				else turned.push(figure)
			}
			roller.play(turned.map((figure, at) => ({ figures: [figure], delay: at * STEP_MS })))
		},

		stop: () => roller.stop(),
	}
}
