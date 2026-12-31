// The planner: another plan opened. Two plans of 30 upcoming banners, with two in
// every three of them in both.
//
//   node scripts/motion-gate.mjs --action plans --settle 1200
//
// Plans are for an account, so the page is told it has one: every account route is
// answered here, in the page, and nothing is ever sent.
//
// A speck moves all the time, on both sides, so a page that has come to rest
// doesn't count as frames missed (as in add.mjs).
import { answerOf } from "./chrome.mjs"
import planner from "./planner.mjs"
import { DEFAULT_GUEST_STATS } from "../../src/services/guestMigration.ts"

const DAY_MS = 86_400_000
const ROWS = 30
export const ACCOUNT = { username: "runner", display_name: "", email: null, early_access: false, oshis: [], oshi_slots: 1, oshi_uma_ids: [], linked_accounts: [], supporter: { is_supporter: false }, unread_notifications: 0 }

/** Every third banner is in the first plan alone or in the second alone, turn about. */
const isIn = (plan, place) => place % 3 !== 1 || (place % 2 === 0) === (plan === 1)

/** Runs before the page's own code: `plans` is a list of { name, rows }, `rows` made by plannedRows(). */
export const signedIn = (plans, stats) => `(() => {
	const plans = ${JSON.stringify(plans.map(({ name }, index) => ({ id: index + 1, name, is_active: index === 0, updated_at: "2026-12-01T00:00:00Z" })))}
	const rows = ${JSON.stringify(plans.map(({ rows }) => rows))}
	const stats = ${JSON.stringify(stats)}
	const answer = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } })
	const real = window.fetch
	window.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input), location.href)
		const at = url.pathname.replace(/^\\/api/, "")
		const method = init?.method ?? "GET"
		const plan = Number(/^\\/plans\\/(\\d+)$/.exec(at)?.[1])
		if (plan && method === "GET") return answer({ plan: plans[plan - 1], user_stats_data: stats, user_planned_banner_data: rows[plan - 1], user_planned_purchase_data: [], user_campaign_note_data: [] })
		if (plan) return answer({ ...plans[plan - 1], is_active: true })
		if (at === "/account") return answer(${JSON.stringify(ACCOUNT)})
		if (method !== "GET") return answer({ message: "ok" })
		if (/^\\/(plans|roster|trained-umas|pvp-runs|pvp-teams|pull-records|team-trials|notifications|legend)/.test(at)) return answer([])
		// Asked for as a guest, so an account that isn't there is never sent along.
		const response = await real(input instanceof Request ? input.url : String(input), { signal: init?.signal })
		if (at !== "/calculator-data") return response
		return answer({ ...await response.json(), user_plans: plans, active_plan_id: 1, user_stats_data: stats, user_planned_banner_data: rows[0] })
	}
})()`

/** The upcoming banners `picks` lets through, by their place in the list, as an account's rows. */
export async function plannedRows(api, picks) {
	const data = JSON.parse(Buffer.from((await answerOf(`${api}/calculator-data?timeline=refs`)).body, "base64"))
	const upcoming = (list, key) => list
		.filter(({ banner_timeline: { end_date } }) => end_date && Date.parse(end_date) > Date.now() + 14 * DAY_MS)
		.map((banner) => ({ key, banner, at: banner.banner_timeline.end_date }))
	return [...upcoming(data.banner_uma_data, "banner_uma"), ...upcoming(data.banner_support_data, "banner_support")]
		.sort((one, other) => one.at.localeCompare(other.at))
		.filter((_, place) => picks(place))
		.map(({ key, banner }, place) => ({ id: place + 1, number_of_pulls: 100, reserved_copies: 0, banner_uma: null, banner_support: null, banner_step_up: null, [key]: banner }))
}

/** Enough for about seven rows, as in planner.mjs. */
export const STATS = { ...DEFAULT_GUEST_STATS, current_carat: 90_000 }

let plans = null

export default {
	...planner,
	// Answered when the list holds a row of the other plan, and not when the last switch's
	// figures are tidied away under the press: act() marks the rows that are there before it.
	watch: "[data-plan-rows]:has(> :not([data-before]))",
	storage: async ({ api }) => {
		// Two plans a third apart, and not the same pulls: every figure is another one.
		plans ??= await Promise.all([1, 2].map(async (plan) => ({
			name: plan === 1 ? "Main Plan" : "Second Plan",
			rows: (await plannedRows(api, (place) => isIn(plan, place))).slice(0, ROWS).map((row) => ({ ...row, id: plan * 1000 + row.id, number_of_pulls: plan * 60 })),
		})))
		return { authToken: "no-account" }
	},
	async ready(page) {
		// It has been opened without them once: nothing was asked for but what anyone can read.
		await page.send("Page.addScriptToEvaluateOnNewDocument", { source: signedIn(plans, STATS) })
		await page.send("Page.reload")
		await page.until(`document.querySelectorAll("[data-planner-index]").length === ${ROWS}`, `${ROWS} rows`)
		await page.wait(1500)
		// The plans' tabs near the top of the window, and the rows under them.
		await page.run(`(() => {
			const list = document.querySelector("[data-plan-rows]")
			list.style.scrollMarginTop = "260px"
			list.scrollIntoView({ block: "start" })
		})()`)
		await page.run(`(() => {
			const speck = document.body.appendChild(document.createElement("i"))
			speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
			speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity })
		})()`)
		await page.wait(1200)
	},
	async act(page) {
		await page.run(`document.querySelectorAll("[data-plan-rows] > *").forEach((row) => row.setAttribute("data-before", ""))`)
		const tab = 'nav[aria-label="Plans"] button:not([aria-current]):not([aria-haspopup])'
		if (await page.run(`[...document.querySelectorAll(${JSON.stringify(tab)})].some((one) => one.offsetWidth > 0)`)) return page.press(tab)
		// On a phone the plans are a list, opened first: the clock starts at the press on one.
		const turn = await page.run("__gate.turn")
		await page.run(`__gate.reset("list")`)
		await page.press('button[aria-label*="Open the plan menu"]')
		await page.until(`document.querySelector('[role="menu"][aria-label="Plans"]')`, "the list")
		await page.wait(500)
		await page.run(`__gate.reset("${turn}")`)
		return page.press('[role="menu"][aria-label="Plans"] button:not([aria-checked=true]):not([aria-current])')
	},
}
