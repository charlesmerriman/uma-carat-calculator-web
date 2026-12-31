// The forecast's own opening: folded away and opened again, which draws the line in
// on Some and sends an uma along it on Full, as if the session had just begun.
//
//   node scripts/motion-gate.mjs --action forecastRun --settle 4300
import forecast from "./forecast.mjs"

const FOLD = "#carat-forecast-heading"

export default {
	...forecast,
	watch: "section[aria-labelledby=carat-forecast-heading]",
	async act(page) {
		// Folded by script, so the press that opens it is the only input.
		await page.run(`document.querySelector("${FOLD}").closest("button").click(); sessionStorage.removeItem("uma-planner-forecast-ran")`)
		await page.wait(600)
		return page.press(FOLD)
	},
}
