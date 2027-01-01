// The forecast asked for in another unit: Carats to Pulls and back, on the planner gate's plan of 30 banners.
//
//   node scripts/motion-gate.mjs --action forecastTurn
import forecast from "./forecast.mjs"
import { pressOn, shown } from "./plannerLands.mjs"

export default {
	...forecast,
	watch: "section:has(#carat-forecast-heading)",
	act: (page, turn) => pressOn(page, shown('[aria-label="Chart shows"] button', `one.textContent.trim() === "${turn % 2 ? "Carats" : "Pulls"}"`)),
}
