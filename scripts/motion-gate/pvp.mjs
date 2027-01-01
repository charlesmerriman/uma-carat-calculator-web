// The PvP pages. Nobody is signed in: a page that needs an account has one that
// exists only in this file, and the Team Trials board has a guest's lineup.
//
//   node scripts/motion-gate.mjs --action pvp --how ace
//
// ace       Make Ace on a race's page with three veterans
// overtake  Rankings, Team Trials: from one race's list to another's, each time as the session's first
// races     Rankings, Team Trials: the same once every list has done its overtaking, so the rows slide
// event     Next and Previous in turn, between two events with a course
// rank      back to the board after a race's page, where a higher target passed a Team Rank step
// log       CM Runs: who won a ticket's fifth race, all five won
// finals    CM Runs, the Finals: the player's placement tapped 1st (Max)
// team      My Team: the first uma moved down a place, a guest's team of three full decks
// pays      CM Runs: a day's last race, and its carats going up into the total (--runs 2 --settle 3200)
// drop      My Team: a card let go over the one beside it, with the mouse
// deck      My Team: a guide's deck put on an uma who has some of its cards (on the first guide with one)
// gallery   the Gallery from Top to New and back
// vote      the Gallery's first team voted up and the vote taken back in turn
// parent    My Team: another second parent picked for the first uma, two in turn
// post      a team of the Gallery opened on a phone, and closed again for nothing (--size 402x874)
// pick      My Team: a card of Guide Picks added with its button (a drawer on a phone)
// skills    My Team: Recommended Skills opened in its drawer with a card's skills new in it (pick at --size 1680x900 has them beside the team)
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

/** Four days, each one race short of finished: three tickets raced, and four of the fourth's five. */
async function daysAccount(api) {
	const { umas } = await catalogue(api)
	const runners = umas.filter(({ game_id, portrait }) => game_id && portrait).slice(0, 3).map(({ id }, position) => ({ position, uma: id, style: ["front", "pace", "end"][position], trained_uma: null }))
	const run = (day, ticket, wins, more) => ({
		kind: "cm", event: 24, stage: "day", day, ticket, runners, races: wins.map((winner, index) => ({ race: index + 1, winner })), finals_group: "", placement: null, note: "", skipped: false, updated_at: "", ...more,
	})
	const runs = [1, 2, 3, 4].flatMap((day) => [1, 2, 3, 4].map((ticket) => run(day, ticket, [0, 1, null, 2, 0].slice(0, ticket === 4 ? 4 : 5))))
	runs.push(run(0, 0, [], { stage: "final", finals_league: "graded", round_two_group: "A" }))
	return standInAccount(api, (path, { method }) => (method === "GET" && path.startsWith("/pvp-runs") ? runs : undefined))
}

/** The Gallery for somebody who can vote. */
async function voter(api) {
	const feed = JSON.parse(Buffer.from((await answerOf(`${api}/pvp-gallery/cm/24?sort=top&limit=12`)).body, "base64"))
	const results = feed.results.map((row) => ({ ...row, my_vote: "none", is_mine: false }))
	return standInAccount(api, (path, { method, postData }) => {
		if (path === "/pvp-gallery/cm/24") return { ...feed, results }
		if (!path.endsWith("/vote")) return undefined
		const choice = method === "PUT" ? JSON.parse(postData).value : "none"
		const { score } = results.find(({ public_id }) => path.includes(public_id)).stats
		return { my_vote: choice, score: score + (choice === "up" ? 1 : 0) }
	})
}

/** The guest's team, its first uma with both parents. `parents` are the names to pick from in turn. */
const parents = []
async function guestFamily(api) {
	const made = JSON.parse((await guestTeam(api))["guestPvpTeams.v1"])
	const { umas } = await catalogue(api)
	const mine = new Set(made.teams[0].members.map(({ uma }) => umas.find(({ id }) => id === uma).character_id))
	const others = umas.filter(({ game_id, portrait_layers, on_global, character_id }) => game_id && portrait_layers && on_global && !mine.has(character_id))
		.filter(({ character_id }, at, all) => all.findIndex((one) => one.character_id === character_id) === at)
	parents.splice(0, parents.length, others[1].name, others[2].name)
	made.teams[0].members[0].parents = [0, 1].map((at) => ({ position: at + 1, uma: others[at].id, trained_uma: null, sparks: [] }))
	return { "guestPvpTeams.v1": JSON.stringify(made) }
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

/** A guest's team of three, each with six cards: the guide's own for the first, so its deck has some to keep. */
async function guestTeam(api) {
	const { umas, support_cards: cards } = await catalogue(api)
	const some = umas.filter(({ game_id, portrait_layers, on_global }) => game_id && portrait_layers && on_global)
		.filter(({ character_id }, at, all) => all.findIndex((one) => one.character_id === character_id) === at).slice(0, 3)
	const taken = new Set(some.map(({ character_id }) => character_id))
	const deck = cards.filter(({ rarity, on_global, image_borderless, character_id, placeholder }) => rarity === 3 && on_global && image_borderless && !placeholder && !taken.has(character_id))
		.filter(({ character_id }, at, all) => all.findIndex((one) => one.character_id === character_id) === at)
	const members = some.map(({ id }, position) => ({ position, uma: id, style: ["front", "pace", "late"][position], cards: deck.slice(position * 6, position * 6 + 6).map((card, at) => ({ slot: at + 1, support_card: card.id })) }))
	return { "guestPvpTeams.v1": JSON.stringify({ version: 1, savedAt: 0, teams: [{ kind: "cm", event: 24, name: "", focus: true, notes: [], members, updatedAt: 1 }] }) }
}

const PLACES = '[role="radiogroup"][aria-label="Your placement"]'

const raceButton = (race) => `[...document.querySelectorAll('[aria-label="Race"] button')].find((one) => one.textContent.trim() === "${race}")`

const stepButton = (word) => `[data-popup-top-bar] button:has(.lucide-chevron-${word === "Next" ? "right" : "left"})`

const GALLERY = "/app/pvp?event=cm-24&view=gallery"
const sortButton = (word) => `[...document.querySelectorAll(".switch-tray button")].find((one) => one.getClientRects().length && one.textContent.trim() === "${word}")`
const OPEN_TEAM = `document.querySelector('a[id^="gallery-row-"]').click()`
const CLOSE_TEAM = `[...document.querySelectorAll("button")].find((one) => one.getClientRects().length && one.textContent.trim() === "All teams")`

/** Guide Picks' cards, in the panel or the drawer, whichever shows, and the one that is added. */
const PICKS = `[...document.querySelectorAll('section[aria-labelledby="guide-picks-cards"]')].find((one) => one.getClientRects().length)`
let picked = ""
const PICKS_BUTTON = `[...document.querySelectorAll("button[aria-expanded]")].find((one) => one.getClientRects().length && one.textContent.trim() === "Guide Picks")`
const SKILLS = PICKS_BUTTON.replace("Guide Picks", "Skills")
const removePicked = async (page) => {
	await page.run(`{ const name = ${JSON.stringify(picked)}.split(": ")[0]; document.querySelector(\`.pvp-member [aria-label="Remove \${name}"]\`)?.click() }`)
	await page.wait(300)
}
const addPicked = async (page) => {
	await page.run(`[...${PICKS}.querySelectorAll("li button[title]")].find((one) => one.title === ${JSON.stringify(picked)}).click()`)
	await page.wait(300)
	await page.run(`[...${PICKS}.querySelectorAll("li.col-span-4 button")].find((one) => one.textContent.trim() === "Add" && !one.disabled)?.click()`)
	await page.wait(300)
}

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
	races: {
		path: "/app/rankings?view=team-trials",
		watch: ".rk-panel",
		async ready(page) {
			await page.until(`document.querySelector('[aria-label="Race"] button')`, "the races")
			await page.wait(2500)
			// On a phone the list is under the fold, and it overtakes only when seen.
			await page.run(`{ const races = ${raceButton("Mile")}; races.style.scrollMarginTop = innerWidth < 640 ? "190px" : "120px"; races.scrollIntoView({ block: "start", behavior: "instant" }) }`)
			for (const race of ["Mile", "Sprint"]) { await page.run(`${raceButton(race)}.click()`); await page.wait(3000) }
		},
		async act(page, turn) {
			await page.run(`for (const one of document.querySelectorAll("[data-gate]")) delete one.dataset.gate; ${raceButton(turn % 2 === 0 ? "Mile" : "Sprint")}.dataset.gate = ""`)
			await page.press("[data-gate]")
		},
	},
	gallery: {
		path: GALLERY,
		watch: ".pvp-gcard, ol",
		async ready(page) {
			await page.until(`document.querySelectorAll(".pvp-gcard").length >= 3`, "the teams")
			// Both orders once, so no press waits for the server or a picture.
			for (const word of ["New", "Top"]) { await page.run(`${sortButton(word)}.click()`); await page.wait(3000) }
			await page.run(`{ const sorts = ${sortButton("New")}; sorts.style.scrollMarginTop = innerWidth < 640 ? "190px" : "150px"; sorts.scrollIntoView({ block: "start", behavior: "instant" }) }`)
			await page.wait(500)
		},
		async act(page, turn) {
			await page.run(`for (const one of document.querySelectorAll("[data-gate]")) delete one.dataset.gate; ${sortButton(turn % 2 === 0 ? "New" : "Top")}.dataset.gate = ""`)
			await page.press("[data-gate]")
		},
	},
	vote: {
		path: GALLERY,
		watch: ".pvp-gcard",
		storage: ({ api }) => voter(api),
		async ready(page) {
			await page.until(`document.querySelector('.pvp-gcard button[aria-label^="Upvote"]')`, "the teams")
			await page.run(`document.querySelector(".pvp-gcard").scrollIntoView({ block: "center", behavior: "instant" })`)
			await page.wait(3000)
		},
		act: (page) => page.press('.pvp-gcard button[aria-label*="pvote"]'),
	},
	parent: {
		path: "/app/pvp?event=cm-24&view=team",
		watch: ".pvp-member__parents",
		storage: ({ api }) => guestFamily(api),
		async ready(page) {
			await page.until(`document.querySelector(".pvp-kin-aff b")`, "the affinity")
			await page.run(`document.querySelector(".pvp-kin-row").click()`)
			await page.run(`document.querySelector(".pvp-kin-row").scrollIntoView({ block: "center", behavior: "instant" })`)
			await page.wait(3000)
		},
		async act(page, turn) {
			// The window opened and the uma found, for nothing: the press that counts picks her.
			const count = await page.run("__gate.turn")
			const now = parents[turn % 2], next = parents[(turn + 1) % 2]
			await page.run(`__gate.reset("open"); document.querySelector('.pvp-kin-open button[aria-label^="Change ${now}"]').click()`)
			await page.until(`document.querySelector(":is([role=dialog], dialog) input:not([type=checkbox])")`, "the window")
			await page.wait(600)
			await page.run(`[...document.querySelectorAll(":is([role=dialog], dialog) button")].find((one) => one.textContent.trim().startsWith("Any Uma"))?.click()`)
			await page.run(`{ const field = document.querySelector(":is([role=dialog], dialog) input:not([type=checkbox])")
				Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, "${next}")
				field.dispatchEvent(new Event("input", { bubbles: true })) }`)
			await page.wait(900)
			await page.run(`{ for (const one of document.querySelectorAll("[data-gate]")) delete one.dataset.gate;
				[...document.querySelectorAll(":is([role=dialog], dialog) *")].find((one) => one.children.length === 0 && one.textContent.trim() === "${next}").closest("button, li, [role=option]").dataset.gate = "" }`)
			await page.run(`__gate.reset(${JSON.stringify(count)})`)
			await page.press("[data-gate]")
		},
	},
	post: {
		path: GALLERY,
		watch: "main, [data-app-scroller], #root",
		async ready(page) {
			await page.until(`document.querySelectorAll(".pvp-gcard").length >= 3`, "the teams")
			await page.run(`document.querySelector(".pvp-gcard").scrollIntoView({ block: "center", behavior: "instant" })`)
			await page.wait(1000)
			await page.run(OPEN_TEAM)
			await page.until(CLOSE_TEAM, "the team")
			await page.wait(3000)
			// Back puts the list where it was.
			await page.run(`${CLOSE_TEAM}.click()`)
			await page.wait(1500)
		},
		async act(page) {
			if (await page.run(`!!${CLOSE_TEAM}`)) {
				const count = await page.run("__gate.turn")
				await page.run(`__gate.reset("back"); ${CLOSE_TEAM}.click()`)
				await page.until(`!${CLOSE_TEAM}`, "the list", 10_000)
				await page.wait(1200)
				await page.run(`__gate.reset(${JSON.stringify(count)})`)
			}
			await page.press('a[id^="gallery-row-"]')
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
	// A finished day's total, scrolled to after the press. Each day plays once, so --runs 2, and --settle 3200 for the wait and the payment.
	pays: {
		path: "/app/pvp?event=cm-24&view=runs",
		watch: "[data-run]",
		storage: ({ api }) => daysAccount(api),
		async ready(page) {
			await page.until(`document.querySelectorAll("[data-run]").length === 4`, "the day")
			await page.wait(3000)
			// Something that always moves, or the wait before the scroll would count as frames that never came.
			await page.run(`{ const speck = document.body.appendChild(document.createElement("i"))
				speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
				speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity }) }`)
		},
		async act(page, turn) {
			await page.run(`[...document.querySelectorAll('[role="tab"]')].filter((one) => one.offsetWidth && /^Day /.test(one.textContent.trim()))[${turn}].click()`)
			const last = `[data-run="${turn + 1}-4"] [data-race="5"] button`
			await page.until(`document.querySelector('${last}')`, "the day's last race")
			await page.run(`document.querySelector('${last}').scrollIntoView({ block: "center", behavior: "instant" })`)
			await page.wait(900)
			await page.run(`addEventListener("pointerdown", () => setTimeout(() => document.querySelector("section > header h2").scrollIntoView({ block: "center", behavior: "instant" }), 900), { once: true })`)
			await page.press(last)
		},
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
	team: {
		path: "/app/pvp?event=cm-24&view=team",
		watch: ".pvp-team",
		storage: ({ api }) => guestTeam(api),
		async ready(page) {
			await page.until(`document.querySelectorAll(".pvp-member").length === 3`, "the team")
			await page.run(`{ const team = document.querySelector(".pvp-team"); team.style.scrollMarginTop = "150px"; team.scrollIntoView({ block: "start", behavior: "instant" }) }`)
			await page.wait(4000)
		},
		act: (page) => page.press('[aria-label^="Move"][aria-label$="down"]'),
	},
	drop: {
		path: "/app/pvp?event=cm-24&view=team",
		watch: ".pvp-team",
		storage: ({ api }) => guestTeam(api),
		ready: (page) => PAGES.team.ready(page),
		async act(page) {
			const middle = (slot) => page.run(`{ const { x, y, width, height } = document.querySelector('[data-slot="${slot}"], .pvp-member__cards > :nth-child(${slot})').getBoundingClientRect(); ({ x: x + width / 2, y: y + height / 2 }) }`)
			const mouse = (type, { x, y }) => page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 })
			const [from, to] = [await middle(1), await middle(2)]
			// The press that picks it up isn't the one that counts.
			await page.run(`__gate.input = __gate.answered = -1`)
			await mouse("mousePressed", from)
			for (const share of [0.2, 0.5, 0.8]) { await mouse("mouseMoved", { x: from.x + (to.x - from.x) * share, y: from.y }); await page.wait(60) }
			await page.wait(300)
			await page.run(`__gate.input = __gate.answered = 0; addEventListener("pointerup", ({ timeStamp }) => __gate.begin(timeStamp), { capture: true, once: true }); addEventListener("mouseup", ({ timeStamp }) => __gate.begin(timeStamp), { capture: true, once: true })`)
			await mouse("mouseReleased", { x: from.x + (to.x - from.x) * 0.8, y: from.y })
		},
	},
	pick: {
		path: "/app/pvp?event=cm-24&view=team",
		watch: ".pvp-team, aside, [role=dialog]",
		storage: ({ api }) => guestTeam(api),
		async ready(page) {
			await PAGES.team.ready(page)
			// Room for one. On a phone the picks are a drawer.
			await page.run(`document.querySelector('.pvp-member [aria-label^="Remove "]:not([aria-label$="from the team"])').click()`)
			await page.run(`if (innerWidth < 1280) ${PICKS_BUTTON}.click()`)
			await page.until(`${PICKS}`, "the guide's picks")
			await page.wait(1500)
			picked = await page.run(`{ const tile = [...${PICKS}.querySelectorAll("li button[title]")].find((one) => !one.querySelector('[title="On your team"]')); tile.scrollIntoView({ block: "center", behavior: "instant" }); tile.title }`)
		},
		async act(page) {
			// Off the team again and its row opened, for nothing: the press that counts is Add.
			const count = await page.run("__gate.turn")
			await page.run(`__gate.reset("open"); { const name = ${JSON.stringify(picked)}.split(": ")[0]; document.querySelector(\`.pvp-member [aria-label="Remove \${name}"]\`)?.click() }`)
			await page.wait(400)
			await page.run(`[...${PICKS}.querySelectorAll("li button[title]")].find((one) => one.title === ${JSON.stringify(picked)}).click()`)
			await page.wait(900)
			await page.run(`for (const one of document.querySelectorAll("[data-gate]")) delete one.dataset.gate; [...${PICKS}.querySelectorAll("li.col-span-4 button")].find((one) => one.textContent.trim() === "Add" && !one.disabled).dataset.gate = ""; document.querySelector("[data-gate]").scrollIntoView({ block: "center", behavior: "instant" })`)
			await page.wait(300)
			await page.run(`__gate.reset(${JSON.stringify(count)})`)
			await page.press("[data-gate]")
		},
	},
	skills: {
		path: "/app/pvp?event=cm-24&view=team",
		// The drawer hangs in the page's own body.
		watch: "body",
		storage: ({ api }) => guestTeam(api),
		async ready(page) {
			await PAGES.pick.ready(page)
			// A card that brings a skill of the first ten, which a drawer shows when it opens: by the docked panel, which is there out of sight.
			const ticks = () => page.run(`[...document.querySelector('aside [title="Skills your team can already get"]').closest("section").querySelectorAll("li")].slice(0, 10).filter((one) => one.querySelector('[title="Your team can get this"]')).length`)
			const names = await page.run(`[...${PICKS}.querySelectorAll("li button[title]")].filter((one) => !one.querySelector('[title="On your team"]')).map((one) => one.title)`)
			for (const name of names) {
				picked = name
				const was = await ticks()
				await addPicked(page)
				if (await ticks() > was) break
				await removePicked(page)
			}
			await page.run(`document.querySelector('[aria-label="Close guide picks"]')?.click()`)
		},
		async act(page) {
			// Off the team and the skills looked at without it, then on again, for nothing: the press that counts opens them.
			const count = await page.run("__gate.turn")
			await page.run(`__gate.reset("open"); document.querySelector('[aria-label="Close recommended skills"]')?.click()`)
			await page.wait(300)
			await removePicked(page)
			await page.run(`${SKILLS}.click()`)
			await page.wait(900)
			await page.run(`document.querySelector('[aria-label="Close recommended skills"]').click()`)
			await page.wait(300)
			await page.run(`if (innerWidth < 1280) ${PICKS_BUTTON}.click()`)
			await page.wait(500)
			await addPicked(page)
			await page.run(`document.querySelector('[aria-label="Close guide picks"]')?.click()`)
			await page.wait(900)
			await page.run(`for (const one of document.querySelectorAll("[data-gate]")) delete one.dataset.gate; ${SKILLS}.dataset.gate = ""; __gate.reset(${JSON.stringify(count)})`)
			await page.press("[data-gate]")
		},
	},
	deck: {
		path: "/app/pvp?event=cm-24",
		watch: ".pvp-team",
		storage: ({ api }) => guestTeam(api),
		async ready(page) {
			await page.until(`[...document.querySelectorAll("button")].some((one) => one.textContent.trim() === "Use this deck")`, "the guide's deck")
			await page.wait(3000)
		},
		async act(page) {
			const click = (words, root = "document") => page.run(`[...${root}.querySelectorAll("button, a")].find((one) => one.getClientRects().length && one.textContent.trim().startsWith("${words}"))?.click()`)
			// The team as it was, then the deck handed over again.
			await click("Undo")
			await page.wait(300)
			if (!(await page.run(`[...document.querySelectorAll("button")].some((one) => one.textContent.trim() === "Use this deck")`))) await page.run(`[...document.querySelectorAll('[role="tab"]')].find((one) => one.getClientRects().length && /^(Recommendations|Guide)/.test(one.textContent.trim())).click()`)
			await page.until(`[...document.querySelectorAll("button")].some((one) => one.textContent.trim() === "Use this deck")`, "the guide's deck again")
			await click("Use this deck")
			const question = `document.querySelector('section[aria-label="Use a guide deck"]')`
			await page.until(question, "the question")
			await click("Spot 1", question)
			await page.until(`${question}.querySelector(".btn-main")`, "Replace")
			await page.run(`{ const asks = ${question}; asks.style.scrollMarginTop = "150px"; asks.scrollIntoView({ block: "start", behavior: "instant" }) }`)
			await page.wait(900)
			await page.press('section[aria-label="Use a guide deck"] .btn-main')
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
