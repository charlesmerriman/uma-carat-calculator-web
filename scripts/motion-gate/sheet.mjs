// The planner on a phone: a banner's list, which comes up from the bottom edge.
//
//   node scripts/motion-gate.mjs --action sheet --size 390x844
//
// A touch screen only: with a mouse it is a menu. Pulling it down follows the finger
// and has nothing to gate.
import planner from "./planner.mjs"

const shown = (css) => `[...document.querySelectorAll(${JSON.stringify(css)})].find((one) => one.getClientRects().length > 0)`
const SHEET = "[data-staged-id] button[aria-haspopup=dialog]"

export default {
	...planner,
	finger: true,
	// The sheet is put into the body itself: what changes inside it comes later.
	watch: "body",
	async ready(page) {
		await page.until(`document.querySelectorAll("[data-planner-index]").length === 30`, "30 rows")
		await page.wait(1500)
		await page.run(`${shown(".add-banner-button--uma")}.click()`)
		await page.until(shown(SHEET), "a staged row")
		await page.run(`${shown(SHEET)}.scrollIntoView({ block: "center" })`)
		await page.wait(1500)
	},
	async act(page, turn) {
		await page.run(`__gate.reset("closing")`)
		await page.run(`document.querySelector("dialog [aria-label=Close]")?.click()`)
		await page.wait(700)
		await page.run(`__gate.reset("${turn - 2}")`)
		return page.press(SHEET)
	},
}
