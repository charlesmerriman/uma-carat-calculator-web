// The menu's theme list, over the planner with 30 rows: Dark, Tracen, Dark
// (motion/themeSpread.ts). `watch` is the list itself, whose pressed row changes
// with the page.
import planner from "./planner.mjs"

export default {
	path: "/app",
	watch: '[aria-label^="Switch to"]',
	storage: planner.storage,
	async ready(page) {
		await page.until(`document.querySelectorAll("[data-planner-index]").length > 0`, "the planner")
		await page.wait(2000)
		await page.press('button[aria-label="Menu"]')
		await page.until(`[...document.querySelectorAll("button[aria-expanded]")].some((one) => one.textContent.startsWith("Theme") && one.click() === undefined)`, "the menu")
		await page.until(`document.querySelector('[aria-label="Switch to Dark theme"]')`, "the themes")
		await page.wait(1000)
	},
	act: (page, turn) => page.press(`[aria-label="Switch to ${turn % 2 ? "Tracen" : "Dark"} theme"]`),
}
