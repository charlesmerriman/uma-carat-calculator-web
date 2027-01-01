// The PvP pages. Nobody is signed in: a page that needs an account has one that
// exists only in this file, and the Team Trials board has a guest's lineup.
//
//   node scripts/motion-gate.mjs --action pvp --how ace
//
// ace       Make Ace on a race's page with three veterans
// overtake  Rankings, Team Trials: from one race's list to another's, each time as the session's first
// event     Next and Previous in turn, between two events with a course
// rank      back to the board after a race's page, where a higher target passed a Team Rank step
// log       CM Runs: who won a ticket's fifth race, all five won
// finals    CM Runs, the Finals: the player's placement tapped 1st (Max)
// laps      the course map from Schematic to Real shape and back, on a course of two laps
import { answerOf, standIn } from "./chrome.mjs"

/** One runner's two targets, either side of a Team Rank step with the others' as they are. */
const [LOW, HIGH, OTHERS] = [19_000, 30_000, 20_200]
const RACES = ["sprint", "mile", "medium", "long", "dirt"]

/** A guest's Goal of fifteen planned runners, each a character of her own. */
async function guestGoal(api) {
	const { umas } = await catalogue(api)
	const seen = new Set()
	const some = umas.filter(({ game_id }) => {
		const character = game_id && Math.floor(game_id / 100)
		return character && !seen.has(character) && seen.add(character)
	})
	const plans = RACES.flatMap((race, at) => [0, 1, 2].map((order) => ({
		key: `00000000-0000-4000-8000-0000000000${at}${order}`, race, uma: some[at * 3 + order].id, style: "pace", target_score: OTHERS, order, cards: [], parents: [],
	})))
	const goal = Object.fromEntries(RACES.map((race) => [race, plans.filter((plan) => plan.race === race).map(({ key, uma, style }) => ({ uma, style, trained_uma: null, target_score: null, retrain: false, planned_runner: key }))]))
	return { version: 1, savedAt: 0, current: Object.fromEntries(RACES.map((race) => [race, [null, null, null]])), goal, plans, declined: [] }
}

/** Every request of an account's: nothing is asked of the API and nothing is sent to it. `own(path, request)`: a page's part of it. */
function standInAccount(api, own) {
	const account = {
		username: "gate", display_name: "", show_supporter_badge: false, avatar_url: null, oshis: [], oshi_slots: 1, oshi_variants: false, ad_free: true,
		early_access: false, linked_providers: [], supporter: { linked: false, is_supporter: false, tier: null },
	}
	standIn.answer = (request) => {
		const { url, method } = request
		if (!url.startsWith(`${api}/`)) return undefined
		const path = url.slice(api.length).split("?")[0]
		const answer = own(path, request)
		if (answer !== undefined) return answer
		if (method !== "GET") return {}
		if (path === "/account") return account
		if (path === "/pvp-teams" || path === "/trained-umas") return []
		return undefined
	}
	return { authToken: "gate" }
}

const catalogue = async (api) => JSON.parse(Buffer.from((await answerOf(`${api}/pvp-catalogue`)).body, "base64"))

/** A ticket of four races, won by three umas of the player's, and the Finals one of them won. */
async function runsAccount(api) {
	const { umas } = await catalogue(api)
	const runners = umas.filter(({ game_id, portrait }) => game_id && portrait).slice(0, 3).map(({ id }, position) => ({ position, uma: id, style: ["front", "pace", "end"][position], trained_uma: null }))
	const runs = [{
		kind: "cm", event: 24, stage: "day", day: 1, ticket: 1, runners, races: [0, 1, 0, 2].map((winner, index) => ({ race: index + 1, winner })),
		finals_group: "", placement: null, note: "", skipped: false, updated_at: "",
	}]
	runs.push({ ...runs[0], stage: "final", day: 0, ticket: 0, races: [{ race: 1, winner: 1 }], finals_group: "A", placement: 2 })
	return standInAccount(api, (path, { method }) => (method === "GET" && path.startsWith("/pvp-runs") ? runs : undefined))
}

/** Three veterans in Mile, each with skills of her own: what a race's page draws the most for. */
async function veteransAccount(api) {
	const { umas, skills } = await catalogue(api)
	const some = umas.filter(({ game_id, portrait }) => game_id && portrait).filter(({ game_id }, at, all) => all.findIndex((one) => Math.floor(one.game_id / 100) === Math.floor(game_id / 100)) === at).slice(0, 3)
	const apt = Object.fromEntries(["turf", "dirt", "short", "mile", "medium", "long", "front", "pace", "late", "end"].map((key) => [key, 7]))
	const veterans = some.map(({ id }, at) => ({
		id: at + 1, uma: id, label: "", speed: 1100, stamina: 600, power: 900, guts: 400, wit: 700, apt, skills: skills.slice(at * 8, at * 8 + 8).map((skill) => ({ skill: skill.id, level: 1 })),
		rank_score: 14_000 + 500 * at, rank_grade: null, source: "manual", import_key: null, missing_from_import: false, memo: "", is_borrowed: false, trained_at: null, has_game_data: false, created_at: "", updated_at: "",
	}))
	const place = ({ id, uma }) => ({ uma, style: "pace", trained_uma: id, target_score: null, retrain: false, planned_runner: null })
	const races = Object.fromEntries(RACES.map((race) => [race, race === "mile" ? veterans.map(place) : [null, null, null]]))
	return standInAccount(api, (path, { method, postData }) => {
		if (path === "/trained-umas") return veterans
		if (path === "/trained-umas/sparks") return { sparks: {}, veterans: {} }
		if (path === "/trained-umas/details") return []
		if (path === "/team-trials/weeks") return { this_week: "2026-12-28", weeks: [] }
		if (path === "/team-trials/matches") return { matches: [] }
		if (path === "/team-trials/lineups") return { current: { kind: "current", updated_at: "", races }, goal: null, planned_runners: [] }
		if (method === "PUT" && path.startsWith("/team-trials/lineups/")) return { kind: path.split("/").pop(), updated_at: "", races: JSON.parse(postData).races }
		return undefined
	})
}

const PLACES = '[role="radiogroup"][aria-label="Your placement"]'

const raceButton = (race) => `[...document.querySelectorAll('[aria-label="Race"] button')].find((one) => one.textContent.trim() === "${race}")`

const stepButton = (word) => `[data-popup-top-bar] button:has(.lucide-chevron-${word === "Next" ? "right" : "left"})`

const PAGES = {
	ace: {
		path: "/app/team-trials?race=mile",
		watch: ".g-lanes",
		storage: ({ api }) => veteransAccount(api),
		async ready(page) {
			await page.until(`document.querySelectorAll(".g-lane .g-who").length === 3`, "the three runners")
			// Far enough down for the Ace Bonus line to be on screen with the runners.
			await page.run(`scrollTo({ top: innerWidth < 640 ? 0 : 200, behavior: "instant" })`)
			await page.wait(3000)
		},
		// The second runner in turn with the first: every press swaps the same two. A phone shows one runner at a time.
		async act(page) {
			await page.run(`[...document.querySelectorAll(".g-race__tabs button")].filter((one) => one.offsetWidth)[1]?.click()`)
			await page.press(".g-lane:nth-child(2) .g-lane__acts .g-btn:has(.lucide-crown)")
		},
	},
	overtake: {
		path: "/app/rankings?view=team-trials",
		watch: ".rk-panel",
		async ready(page) {
			await page.until(`document.querySelector('[role="group"][aria-label="Race"] button, [aria-label="Race"] button')`, "the races")
			await page.wait(2500)
			// Every race once, so no press waits for a picture.
			for (const race of ["Mile", "Sprint"]) { await page.run(`${raceButton(race)}.click()`); await page.wait(1500) }
			// On a phone the list is under the fold, and it waits to be seen.
			await page.run(`if (innerWidth < 640) { const races = ${raceButton("Mile")}; races.style.scrollMarginTop = "190px"; races.scrollIntoView({ block: "start", behavior: "instant" }) }`)
			await page.wait(500)
		},
		async act(page, turn) {
			const race = turn % 2 === 0 ? "Mile" : "Sprint"
			await page.run(`sessionStorage.clear(); for (const one of document.querySelectorAll("[data-gate]")) delete one.dataset.gate; ${raceButton(race)}.dataset.gate = ""`)
			await page.press("[data-gate]")
		},
	},
	event: {
		path: "/app/pvp?event=cm-24",
		watch: ".pvp-event",
		async ready(page) {
			await page.until(`document.querySelector(".pvp-hero__art img")?.complete`, "the event")
			await page.wait(2500)
			// Both events once, so no press waits for a picture or a guide.
			for (const word of ["Next", "Previous"]) { await page.press(stepButton(word)); await page.wait(3500) }
		},
		act: (page, turn) => page.press(stepButton(turn % 2 === 0 ? "Next" : "Previous")),
	},
	rank: {
		path: "/app/team-trials",
		watch: ".g-page",
		storage: async ({ api }) => ({ "guestTeamTrials.v1": JSON.stringify(await guestGoal(api)) }),
		async ready(page) {
			await page.until(`document.querySelectorAll(".g-board .g-slot").length === 15 && document.querySelector(".g-emblem__icon")?.complete`, "the board")
			await page.wait(3000)
		},
		async act(page) {
			// Down and back, for nothing, then up: the press that counts is Back.
			for (const target of [LOW, HIGH]) {
				await page.run(`document.querySelector(".g-board .g-slot").click()`)
				await page.until(`document.querySelector('[aria-label="Target evaluation"]')`, "the race's page")
				await page.run(`{ const field = document.querySelector('[aria-label="Target evaluation"]')
					Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, "${target}")
					field.dispatchEvent(new Event("input", { bubbles: true })) }`)
				await page.wait(700)
				if (target === LOW) {
					await page.run(`document.querySelector(".g-strip__back").click()`)
					await page.until(`document.querySelector(".g-board")`, "the board")
					await page.wait(1200)
				}
			}
			await page.press(".g-strip__back")
		},
	},
	log: {
		path: "/app/pvp?event=cm-24&view=runs",
		watch: "[data-run]",
		storage: ({ api }) => runsAccount(api),
		async ready(page) {
			await page.until(`document.querySelector('[data-race="5"] button')`, "the open ticket")
			// Her face flies from the cell to the race's square, so both have to be on screen.
			await page.run(`{ const ticket = document.querySelector("[data-run]"), phone = innerWidth < 640
				ticket.style.scrollMarginTop = "190px"; ticket.scrollIntoView({ block: phone ? "center" : "start", behavior: "instant" }) }`)
			await page.wait(3000)
		},
		// Another of the three each time: every press is a win, and the fifth of five.
		act: (page, turn) => page.press(`[data-race="5"] button:nth-of-type(${(turn % 2) + 1})`),
	},
	finals: {
		path: "/app/pvp?event=cm-24&view=runs",
		watch: "main",
		storage: ({ api }) => runsAccount(api),
		async ready(page) {
			const tab = `[...document.querySelectorAll('[role="tab"]')].find((one) => one.textContent.startsWith("Finals"))`
			await page.until(tab, "the Finals' tab")
			await page.run(`${tab}.click()`)
			await page.until(`document.querySelector('${PLACES}')`, "the placement")
			await page.run(`document.querySelector('${PLACES}').scrollIntoView({ block: "center", behavior: "instant" })`)
			await page.wait(3000)
		},
		async act(page) {
			// The last card sent away by a scroll, which isn't a press; 2nd again by script, and the card forgotten: every press is a win, and the first one.
			await page.run(`window.dispatchEvent(new WheelEvent("wheel")); document.querySelector('${PLACES} button:nth-of-type(2)[aria-checked="false"]')?.click(); localStorage.removeItem("uma-planner-finals-cards")`)
			await page.wait(900)
			await page.press(`${PLACES} button:nth-of-type(1)`)
		},
	},
	laps: {
		path: "/app/pvp?event=cm-24",
		watch: "#course-map",
		async ready(page) {
			// A phone's map starts folded, and an event's page opens it with a press.
			const show = `[...document.querySelectorAll("button")].find((one) => one.textContent.trim() === "Show the map")`
			await page.until(`${show} || document.querySelector("#course-map")`, "the map's place")
			await page.run(`${show}?.click()`)
			await page.until(`document.querySelector("#course-map [data-chip]")`, "the course map")
			// Its first drawing traces itself for a second and a half once it is on screen.
			await page.run(`{ const map = document.querySelector("#course-map"); map.style.scrollMarginTop = innerWidth < 640 ? "0px" : "150px"; map.scrollIntoView({ block: "start", behavior: "instant" }) }`)
			await page.wait(4000)
		},
		async act(page, turn) {
			await page.run(`for (const one of document.querySelectorAll("[data-gate]")) delete one.dataset.gate
				{ const visible = [...document.querySelectorAll('#course-map [aria-label="Track shape"] button')].filter((one) => one.offsetWidth)
				visible.find((one) => one.textContent.trim() === "${turn % 2 === 0 ? "Real shape" : "Schematic"}").dataset.gate = "" }`)
			await page.press("[data-gate]")
		},
	},
}

const how = process.argv[process.argv.indexOf("--how") + 1]
export default PAGES[how] ?? PAGES.ace
