// The forecast's own opening: folded away and opened again, which draws the line in
// on Normal and sends an uma along it on Max, as if the session had just begun.
//
//   node scripts/motion-gate.mjs --action forecastRun --settle 4300
import forecast from "./forecast.mjs"

const FOLD = "#carat-forecast-heading"

export default {
	...forecast,
	watch: "section[aria-labelledby=carat-forecast-heading]",
	async ready(page) {
		await forecast.ready(page)
		// Its heading out from under the bars, which take the press otherwise.
		await page.run(`{ const chart = document.querySelector("${FOLD}").closest("section"); chart.style.scrollMarginTop = "190px"; chart.scrollIntoView({ block: "start", behavior: "instant" }) }`)
		await page.wait(600)
	},
	async act(page) {
		// Folded by script, so the press that opens it is the only input.
		await page.run(`document.querySelector("${FOLD}").closest("button").click(); sessionStorage.removeItem("uma-planner-forecast-ran")`)
		await page.wait(600)
		return page.press(FOLD)
	},
}
