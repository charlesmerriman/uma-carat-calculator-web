// The Timeline: a search that narrows the list and is cleared again, on the cards or
// on the compact rows (more of them move), a banner staged, and a compact row that
// opens and folds (Max).
//
//   node scripts/motion-gate.mjs --action timeline --how search|search-compact|stage|open

const SEARCH = ".field-search input"
/** A row a little way down, with rows above it and below it on screen. */
const ROW = "[data-row-key]:nth-of-type(2)"
const STAGE = '.tl-stage[data-status="available"]'

export default {
	path: "/app/timeline",
	watch: ".page-container",
	// A staged banner's flight and the count's bounce. The messages of the presses before
	// it leave while it is measured, and their waiting would be counted as frames missed.
	lasts: 1050,
	storage: ({ how }) => ({ "uma-planner-timeline-compact": ["search-compact", "open"].includes(how) ? "on" : "off" }),
	async ready(page) {
		await page.until('document.querySelectorAll("[data-row-key]").length >= 10', "the list")
		// The entrance, the pictures, and the animations' own code.
		await page.wait(4000)
	},
	/** `turn` counts from 0: there, then back, so every press changes the list. */
	async act(page, turn, { how = "search" }) {
		if (how === "open") return page.press(`${ROW} [data-row-toggle]`)
		if (how.startsWith("search")) {
			await page.run(`document.querySelector(${JSON.stringify(SEARCH)}).focus({ preventScroll: true })`)
			return turn % 2 === 0
				// A letter some of the first rows have and some don't.
				? page.key("f", { code: "KeyF", keyCode: 70, text: "f" })
				: page.key("Backspace", { keyCode: 8 })
		}
		await page.run(`document.querySelector(${JSON.stringify(STAGE)}).scrollIntoView({ block: "center" })`)
		await page.wait(1200)
		return page.press(STAGE)
	},
}
