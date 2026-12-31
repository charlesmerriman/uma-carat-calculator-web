// The planner: a staged banner added to a guest's plan of 30, which lands on its
// first row, so every other one makes room.
//
//   node scripts/motion-gate.mjs --action add --settle 1500
//
// Each press needs its banner taken out and staged again first. None of that is
// measured: the clock runs under another name until the press that is.
//
// The green flash that ends it stands still for its first 0.4 s, on every mode, and
// a browser draws no frame when nothing moves: those would count as missed. So a
// speck moves all the time, on both sides (as in skill.mjs).
import planner from "./planner.mjs"

const shown = (css) => `[...document.querySelectorAll(${JSON.stringify(css)})].find((one) => one.getClientRects().length > 0)`

export default {
	...planner,
	watch: "[data-plan-rows]",
	lasts: 1000,
	async ready(page) {
		await page.until(`document.querySelectorAll("[data-planner-index]").length === 30`, "30 rows")
		await page.wait(1500)
		// The three buttons near the top of the window: the staged card and the rows are under them.
		await page.run(`${shown(".add-banner-button")}.scrollIntoView({ block: "start" }); scrollBy(0, -160)`)
		await page.run(`(() => {
			const speck = document.body.appendChild(document.createElement("i"))
			speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
			speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity })
		})()`)
		await page.wait(1200)
	},
	async act(page, turn) {
		await page.run(`__gate.reset("staging")`)
		if (await page.run(`document.querySelectorAll("[data-planner-index]").length > 30`)) {
			await page.run(`${shown('[data-planner-index="0"] [aria-label="Delete banner"]')}.click()`)
			await page.until(`document.querySelectorAll("[data-planner-index]").length === 30`, "the row gone")
			await page.wait(600)
		}
		await page.run(`${shown(".add-banner-button--uma")}.click()`)
		await page.until(shown("[data-staged-id] [data-plan-row]"), "a staged row")
		// A field on a wide window, a button that opens a sheet on a touch screen.
		const sheet = shown("[data-staged-id] button[aria-haspopup=dialog]")
		if (await page.run(`Boolean(${sheet})`)) {
			await page.run(`${sheet}.click()`)
			await page.until(shown("[role=option]"), "the sheet")
			await page.run(`${shown("[role=option]:not([aria-disabled=true])")}.click()`)
		} else {
			await page.run(`${shown("[data-staged-id] input[role=combobox]")}.focus()`)
			await page.key("ArrowDown", { keyCode: 40 })
			await page.until(shown("[role=option]"), "the list")
			await page.key("Enter", { keyCode: 13, text: "\r" })
		}
		await page.until(shown(".add-to-calculator-button:not(:disabled)"), "a banner picked")
		await page.wait(800)
		await page.run(`__gate.reset("${turn - 2}")`)
		return page.press(".add-to-calculator-button:not(:disabled)")
	},
}
