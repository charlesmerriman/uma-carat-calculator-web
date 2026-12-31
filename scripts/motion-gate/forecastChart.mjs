// The chart's own answer to a change under it, from the frame its new line is in.
// forecast.mjs counts from the rows' answer, and so counts the wait for the chart
// (Recharts draws it anew, on Some as on Full) as frames the bend didn't draw.
//
//   node scripts/motion-gate.mjs --action forecastChart --how type --settle 1800
import forecast from "./forecast.mjs"

export default { ...forecast, watch: ".recharts-wrapper" }
