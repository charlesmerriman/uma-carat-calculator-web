// The Timeline: a search that narrows the list and is cleared again, a banner staged.
//
//   node scripts/motion-gate.mjs --action timeline --how search|stage

const SEARCH = ".field-search input"
const STAGE = '.tl-stage[data-status="available"]'

export default {
	path: "/app/timeline",
	watch: ".page-container",
	storage: () => ({ "uma-planner-timeline-compact": "off" }),
	async ready(page) {
		await page.until('document.querySelectorAll("[data-row-key]").length >= 10', "the list")
		// The entrance, the pictures, and the animations' own code.
		await page.wait(4000)
	},
	/** `turn` counts from 0: there, then back, so every press changes the list. */
	async act(page, turn, { how = "search" }) {
		if (how === "search") {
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
