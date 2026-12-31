// The navbar: from the planner with 30 rows to the Timeline, the two heaviest pages
// the lit key slides between (motion/placeKey.ts). The way back isn't measured, or
// the median would fall between two different pages. `--how calculator` is that way.
import planner from "./planner.mjs"

export default {
	path: "/app",
	watch: "[data-nav-place]",
	lasts: 300,
	storage: planner.storage,
	ready: (page) => page.until(`document.querySelectorAll("[data-planner-index]").length > 0`, "the planner").then(() => page.wait(2500)),
	async act(page, _, { how: to = "timeline" }) {
		const from = to === "timeline" ? "calculator" : "timeline"
		// All of the way back, slowed or not: what is left of it would be counted as this press's.
		if (await page.run(`Boolean(document.querySelector('[data-nav-place="${to}"][aria-current]'))`)) {
			const turn = await page.run("__gate.turn")
			await page.run(`__gate.reset("back")`)
			await page.press(`[data-nav-place="${from}"]`)
			await page.until("__gate.answered > 0", "the way back", 10_000)
			await page.wait(1500)
			await page.run(`__gate.reset(${JSON.stringify(turn)})`)
		}
		await page.press(`[data-nav-place="${to}"]`)
	},
}
