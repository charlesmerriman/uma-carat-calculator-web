// The navbar: a waiting save sent off, and Oguri turning over into a tick
// (motion/savedTick.ts) as its message comes in.
//
//   node scripts/motion-gate.mjs --action save --settle 2500
//
// Saves are for an account, so the page is told it has one (plans.mjs): every
// account route is answered in the page, and nothing is ever sent.
import { STATS, plannedRows, signedIn } from "./plans.mjs"

let plans = null
const SAVE = 'button[aria-label="Save now"]'

export default {
	path: "/app",
	// Where the message goes in, on a build without the tick too.
	watch: 'section[aria-label^="Notifications"]',
	lasts: 1400,
	storage: async ({ api }) => {
		plans ??= [{ name: "Main Plan", rows: (await plannedRows(api, () => true)).slice(0, 30) }]
		return { authToken: "no-account" }
	},
	async ready(page) {
		await page.send("Page.addScriptToEvaluateOnNewDocument", { source: signedIn(plans, STATS) })
		await page.send("Page.reload")
		await page.until(`document.querySelectorAll("[data-planner-index]").length === 30`, "30 rows")
		// Moves all the time on both sides: while the tick stands nothing else does, and those frames aren't late.
		await page.run(`(() => {
			const speck = document.body.appendChild(document.createElement("i"))
			speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
			speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity })
		})()`)
		await page.wait(2500)
	},
	async act(page, turn) {
		await page.run(`__gate.reset("an edit")`)
		await page.until(`!document.querySelector("[data-sonner-toast]")`, "the last save's message gone")
		await page.run(`(() => {
			const field = [...document.querySelectorAll('input[type="number"], input[inputmode="numeric"]')].find((one) => one.getClientRects().length > 0)
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, String(100 + ${turn}))
			field.dispatchEvent(new Event("input", { bubbles: true }))
			field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
		})()`)
		await page.until(`[...document.querySelectorAll(${JSON.stringify(SAVE)})].some((one) => one.getClientRects().length > 0)`, "a save waiting")
		await page.wait(900)
		await page.run(`__gate.reset("${turn - 2}")`)
		return page.press(SAVE)
	},
}
