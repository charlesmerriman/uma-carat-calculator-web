// The forecast chart over the planner's rows: a guest's plan of 30 banners that
// runs short near its end, and a change to the pulls on its first row.
//
//   node scripts/motion-gate.mjs --action forecast --how type|arrow --settle 2000
//
// The rows answer the press and the chart follows a moment later. For the chart's
// own answer: --watch .recharts-wrapper
import planner from "./planner.mjs"

/** What 30 banners at 100 pulls spend, near enough: 1,000 pulls on the first takes the line under zero. */
const CARATS = 420_000

export default {
	...planner,
	async storage(options) {
		const { "guestPlan.v1": plan } = await planner.storage(options)
		return {
			"guestPlan.v1": JSON.stringify({ ...JSON.parse(plan), stats: { current_carat: CARATS } }),
			"uma-planner-forecast-position": "top",
		}
	},
	async ready(page) {
		await planner.ready(page)
		// The chart at the top of the window, with the first rows under it.
		await page.run(`document.getElementById("carat-forecast-heading").closest("section").scrollIntoView({ block: "start" })`)
		// A digit typed at the end of the count: 100 to 1,000 and back.
		await page.run("document.activeElement.setSelectionRange(9, 9)")
		await page.wait(1500)
	},
}
