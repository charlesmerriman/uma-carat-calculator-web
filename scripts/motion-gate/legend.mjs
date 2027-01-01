// Legend Races, with eight umas marked and a count for each.
//
//   node scripts/motion-gate.mjs --action legend --how mark|order|goal
//
// mark    an uma of the first batch is marked: her picture flies to her place at the top
// order   two marked umas trade places, there and back in turn
// goal    the first uma's goal changed in its menu with an arrow key, there and back in turn
import { answerOf } from "./chrome.mjs"

const MARKED = 8
const markOf = (name) => `[aria-label="Mark ${name}"]`
/** Marked by the press that counts. */
let pressed = ""
/** At the top, and in the second place after every other press. */
let first = ""

async function storage({ api }) {
	const { daily_legend_race_data: batches } = JSON.parse(Buffer.from((await answerOf(`${api}/calculator-data`)).body, "base64"))
	const [batch, ...rest] = batches.filter(({ umas }) => umas.length > 0)
	pressed = batch.umas[0].name
	const marked = rest.flatMap(({ umas }) => umas).slice(0, MARKED)
	first = marked[0].name
	const pieces_at = new Date().toISOString()
	return {
		"guestPlan.v1": JSON.stringify({
			version: 1, savedAt: 0, stats: null, banners: [], purchases: [], stepUpSelections: [], campaignNotes: [],
			legendRaceMarks: marked.map(({ id }) => id),
			starPieces: marked.map(({ id }, at) => ({ uma: id, pieces: 120 - 13 * at, pieces_at, goal_kind: "unlock", goal: null })),
		}),
	}
}

export default {
	path: "/app/legend-races",
	watch: "section",
	storage,
	ready: (page) => page.until(`document.querySelectorAll("[data-marked]").length >= ${MARKED}`, "the marked umas").then(() => page.wait(3000)),
	async act(page, turn, { how = "mark" }) {
		if (how === "order") return page.press(`[aria-label="${first}, ${turn % 2 ? "earlier" : "later"}"]`)
		if (how === "goal") {
			await page.run(`[...document.querySelectorAll('[aria-label="Goal for ${first}"]')].find((one) => one.getClientRects().length).focus({ preventScroll: true })`)
			return turn % 2 ? page.key("ArrowUp", { keyCode: 38 }) : page.key("ArrowDown", { keyCode: 40 })
		}
		// The mark off again, for nothing: every press that counts is the same one.
		if (await page.run(`document.querySelector('${markOf(pressed)}').getAttribute("aria-pressed") === "true"`)) {
			const count = await page.run("__gate.turn")
			await page.run(`__gate.reset("back")`)
			await page.press(markOf(pressed))
			await page.until("__gate.answered > 0", "the mark taken off", 10_000)
			await page.wait(1200)
			await page.run(`__gate.reset(${JSON.stringify(count)})`)
		}
		await page.press(markOf(pressed))
	},
}
