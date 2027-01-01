// Legend Races opened from the Timeline with a marked uma who has all her Star Pieces:
// the card that comes up for her on Max. The way back isn't measured.
//
//   node scripts/motion-gate.mjs --action piecesReady --settle 3200
import { answerOf } from "./chrome.mjs"

const MARKED = 5
const to = (place) => `a[href$="/app/${place}"]:not([data-nav-place])`

export default {
	path: "/app/legend-races",
	watch: "main",
	lasts: 2600,
	async storage({ api }) {
		const { daily_legend_race_data: batches } = JSON.parse(Buffer.from((await answerOf(`${api}/calculator-data`)).body, "base64"))
		const marked = batches.flatMap(({ umas }) => umas).slice(0, MARKED)
		const pieces_at = new Date().toISOString()
		return {
			"guestPlan.v1": JSON.stringify({
				version: 1, savedAt: 0, stats: null, banners: [], purchases: [], stepUpSelections: [], campaignNotes: [],
				legendRaceMarks: marked.map(({ id }) => id),
				// The second of them has what her goal asks for.
				starPieces: marked.map(({ id }, at) => ({ uma: id, pieces: at === 1 ? 150 : 20, pieces_at, goal_kind: "unlock", goal: null })),
			}),
		}
	},
	ready: (page) => page.until(`document.querySelector('${to("timeline")}')`, "the page's tabs").then(() => page.wait(3000)),
	async act(page) {
		const turn = await page.run("__gate.turn")
		await page.run(`__gate.reset("back")`)
		await page.press(to("timeline"))
		await page.until(`location.pathname === "/app/timeline"`, "the Timeline")
		await page.wait(2500)
		await page.run(`localStorage.removeItem("uma-planner-pieces-cards"); __gate.reset(${JSON.stringify(turn)})`)
		await page.press(to("legend-races"))
	},
}
