// The planner: a guest's plan of 30 upcoming banners, and one change to the
// pulls on its first row, which moves the figures of every row below it.
//
//   node scripts/motion-gate.mjs --action planner --how arrow|type|pad
import { answerOf } from "./chrome.mjs"

const ROWS = 30
const PULLS = 100
/** Enough for about seven rows, so a change lands on pity and tips rows further down over the budget. */
const CARATS = 90_000
/** On a banner's pulls field, wherever the row is drawn: the table or a card. */
const FIELD = '[data-planner-index="0"] input[aria-label="Number of pulls"]'
const DAY_MS = 86_400_000

/** A guest's plan of 30 upcoming banners, as the browser stores it. */
export async function guestPlan(api) {
	const data = JSON.parse(Buffer.from((await answerOf(`${api}/calculator-data`)).body, "base64"))
	const upcoming = (list, key) => list
		.filter(({ banner_timeline: { end_date } }) => end_date && Date.parse(end_date) > Date.now() + 14 * DAY_MS)
		.map((banner) => ({ key, id: banner.id, at: banner.banner_timeline.end_date }))
	const banners = [...upcoming(data.banner_uma_data, "banner_uma"), ...upcoming(data.banner_support_data, "banner_support")]
		.sort((one, other) => one.at.localeCompare(other.at))
		.slice(0, ROWS)
	if (banners.length < ROWS) throw new Error(`Only ${banners.length} upcoming banners`)
	return {
		version: 1, savedAt: 0, stats: { current_carat: CARATS }, purchases: [], stepUpSelections: [], campaignNotes: [],
		banners: banners.map(({ key, id }) => ({ number_of_pulls: PULLS, reserved_copies: 0, banner_uma: null, banner_support: null, banner_step_up: null, [key]: id })),
	}
}

let plan = null

export default {
	path: "/app",
	/** What the action changes: a press counts as answered once one of these does. */
	watch: "[data-planner-index]",
	storage: async ({ api }) => ({ "guestPlan.v1": JSON.stringify(plan ??= await guestPlan(api)) }),
	async ready(page) {
		await page.until(`document.querySelectorAll("[data-planner-index]").length === ${ROWS}`, `${ROWS} rows`)
		await page.wait(1500)
		// The first row at the top of the window, so as many rows as can be are under it.
		await page.run(`(() => {
			const field = [...document.querySelectorAll('${FIELD}')].find((one) => one.getClientRects().length > 0)
			field.closest("[data-planner-index]").scrollIntoView({ block: "start" })
			field.focus({ preventScroll: true })
		})()`)
		await page.wait(1200)
		// Focus selects the count, and a digit typed over all of it is another change every time.
		await page.run("document.activeElement.setSelectionRange(9, 9)")
	},
	/** `turn` counts from 0: up, then down, so every press changes the figures. */
	async act(page, turn, { how = "arrow" }) {
		const up = turn % 2 === 0
		if (how === "type") return page.key(up ? "0" : "Backspace", up ? { code: "Digit0", keyCode: 48, text: "0" } : { keyCode: 8 })
		if (how === "pad") return page.press(`[data-count-pad] button:nth-of-type(${up ? 4 : 1})`)
		return page.key(up ? "ArrowUp" : "ArrowDown", { keyCode: up ? 38 : 40, modifiers: 2 })
	},
}
