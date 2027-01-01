// The Collection's Support cards: a card added by hand, an import that brings
// cards the player didn't have, a filter, and a limit break set in a card's panel.
// Its Veterans, three hundred of them: a sort, a filter, an import that brings
// three more, one opened, and All Sparks on her parents. Its Pulls: a filter.
//
//   node scripts/motion-gate.mjs --action collection --how tap|import|filter|break|sort|favorites|veterans|open|sparks|pulls
//
// The Collection is for an account, so the page is told it has one: every
// account route is answered here, in the page, and nothing is ever sent.
import { answerOf } from "./chrome.mjs"

/** One card in three is owned to begin with; an import brings a third of the rest. */
const isOwned = (_, place) => place % 3 === 0
const isBrought = (_, place) => place % 3 !== 0 && place % 5 !== 0

const onGlobal = (all) => all.filter((one) => one.on_global !== false && !one.placeholder && one.game_id).map(({ id, game_id }) => ({ id, game_id }))
let everything = null
/** Every uma and card on Global: { umas, cards }, each { id, game_id }. */
export async function globalCatalogue(api) {
	everything ??= JSON.parse(Buffer.from((await answerOf(`${api}/pvp-catalogue`)).body, "base64"))
	return { umas: onGlobal(everything.umas), cards: onGlobal(everything.support_cards) }
}

const APTITUDES = ["turf", "dirt", "short", "mile", "medium", "long", "front", "pace", "late", "end"]
/** So many trained umas, each with stats of her own: the same ones every time. */
export const madeUpVeterans = (umas, count) => Array.from({ length: count }, (_, at) => {
	const stat = (step) => 600 + ((at * step) % 61) * 10
	return {
		id: at + 1, uma: umas[(at * 7) % umas.length].id, label: "", speed: stat(17), stamina: stat(23), power: stat(29), guts: stat(37), wit: stat(41),
		apt: Object.fromEntries(APTITUDES.map((key, place) => [key, 1 + ((at + place) % 8)])), skills: [], note: "", memo: "",
		rank_score: 9000 + ((at * 131) % 97) * 100, rank_grade: 12 + (at % 9), source: "import", import_key: at + 1, missing_from_import: false, is_locked: at % 3 === 0, favorite_icon: at % 4 === 0 ? 1 : null,
		spark_upgrades: 0, is_borrowed: false, running_style: 1 + (at % 4), trained_at: new Date(Date.UTC(2026, 11, 30) - at * 7_200_000).toISOString(), has_game_data: at === 0, created_at: "", updated_at: "",
	}
})

/** One veteran as the game's own file has her: enough for it to be read. */
const trainedBy = (card_id) => ({
	viewer_id: 1, owner_viewer_id: 0, trained_chara_id: 1, card_id, memo: "", speed: 1200, stamina: 800, power: 1000, guts: 400, wiz: 900, rank_score: 15210,
	proper_ground_turf: 8, proper_ground_dirt: 1, proper_distance_short: 3, proper_distance_mile: 7, proper_distance_middle: 7, proper_distance_long: 6,
	proper_running_style_nige: 2, proper_running_style_senko: 7, proper_running_style_sashi: 6, proper_running_style_oikomi: 4,
	skill_array: [], create_time: "2026-10-01 12:00:00", succession_chara_array: [],
})

const SPARKS = [
	["Speed", "stat"], ["Stamina", "stat"], ["Power", "stat"], ["Guts", "stat"], ["Turf", "aptitude"], ["Mile", "aptitude"], ["Medium", "aptitude"], ["Pace Chaser", "aptitude"],
	...["Red Shift", "Shooting Star", "Triumphant Pulse", "Certain Victory"].map((name) => [name, "unique"]),
	...["Right-Handed", "Left-Handed", "Corner Adept", "Straightaway Adept", "Corner Recovery", "Ramp Up", "Firm Conditions", "Wet Conditions", "Focus", "Tail Held High", "Standard Distance", "Lay Low", "Sunny Days", "Pace Strategy", "Up-Tempo", "Hydrate"].map((name) => [name, "skill"]),
].map(([name, kind], at) => ({ name, kind, stars: 1 + (at % 3) }))
/** Her own game data: two parents with a dozen white sparks each, and their parents with eight. */
const withLineage = (veteran, umas) => {
	const sparks = (at, whites) => [at % 4, 4 + (at % 4), 8 + (at % 4), ...Array.from({ length: whites }, (_, place) => 12 + ((at * 3 + place) % 16))].map((factor_id) => ({ factor_id }))
	return {
		...veteran, sparks: Object.fromEntries(SPARKS.map((spark, id) => [id, spark])),
		game_data: {
			factor_info_array: sparks(0, 10),
			succession_chara_array: [10, 11, 12, 20, 21, 22].map((position_id, at) => ({ position_id, card_id: umas[at * 5].game_id, rank: 15, factor_info_array: sparks(at + 1, position_id % 10 ? 8 : 12) })),
		},
	}
}

const row = ({ id }, source) => ({ support_card: id, limit_break: id % 5, spare_copies: 0, source, obtained_at: null })

let everyCard = null
/** Runs before the page's own code: the account's routes, answered from memory. */
export const signedIn = (all, { umas = [], veterans = [] } = {}) => `(() => {
	const umas = ${JSON.stringify(umas.filter(isOwned).map(({ id }) => ({ uma: id, stars: 3 + (id % 3), talent_level: 1 + (id % 5), source: "import", obtained_at: null })))}
	const veterans = ${JSON.stringify(veterans)}
	const first = ${JSON.stringify(veterans.length ? withLineage(veterans[0], umas) : null)}
	// An import brings three trained since: the next one is without them again.
	const since = veterans.slice(0, 3).map((one, at) => ({ ...one, id: 90001 + at, import_key: 90001 + at, trained_at: new Date(Date.UTC(2026, 11, 31, at)).toISOString() }))
	let trained = veterans
	const few = ${JSON.stringify(all.filter(isOwned).map((card) => row(card, "import")))}
	const many = ${JSON.stringify(all.filter((card, place) => isOwned(card, place) || isBrought(card, place)).map((card) => row(card, "import")))}
	const roster = (support_cards) => ({ umas, support_cards })
	// Whichever the page doesn't have, so an import always changes something.
	let next = many
	window.__importFew = () => { next = few }
	window.__veteransFew = () => { trained = [...since, ...veterans] }
	window.__veterans = JSON.stringify([${JSON.stringify(umas.slice(0, 1).map(({ game_id }) => trainedBy(game_id)))}].flat())
	window.__file = ${JSON.stringify(JSON.stringify(all.slice(0, 1).map(({ game_id }) => ({ support_card_id: game_id, limit_break_count: 0, stock: 0 }))))}
	const answers = {
		"GET /account": () => ({ username: "runner", display_name: "", email: null, early_access: false, oshis: [], oshi_slots: 1, oshi_uma_ids: [], linked_accounts: [], supporter: { is_supporter: false }, unread_notifications: 0 }),
		"GET /roster": () => roster(few),
		"PATCH /roster": () => ({}),
		"POST /roster/import": () => {
			const support_cards = next
			next = many
			return { support_cards: { added: support_cards.length, updated: 0, removed: 0 }, roster: roster(support_cards) }
		},
		"POST /trained-umas/import": () => {
			trained = trained.length > veterans.length ? veterans : [...since, ...veterans]
			return { created: 3, updated: 0, removed: 0, kept: 0, veterans: trained }
		},
		"GET /plans": () => [],
		"GET /pull-records": () => ({ records: [] }),
		"GET /trained-umas": () => veterans,
		"GET /trained-umas/1": () => first,
		"GET /trained-umas/sparks": () => ({ sparks: {}, veterans: {} }),
	}
	const real = window.fetch
	window.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input), location.href)
		const at = url.pathname.replace(/^\\/api/, "")
		const method = init?.method ?? "GET"
		const answer = answers[method + " " + at] ?? (/^\\/(trained-umas|pvp-runs|pvp-teams|pull-records|team-trials|notifications|legend)/.test(at) || method !== "GET" ? () => [] : null)
		if (!answer) return real(input instanceof Request ? input : String(input), { signal: init?.signal })
		return new Response(JSON.stringify(answer()), { status: 200, headers: { "Content-Type": "application/json" } })
	}
})()`

const GRID = ".grid:has(> li [data-tile])"
const button = (word, from = "document") => `[...${from}.querySelectorAll("button")].find((one) => one.textContent.trim().startsWith("${word}"))`
const PANEL = `document.querySelector('[aria-label="Import from the Game"]')`

/** The file is chosen and read: Save is all that is left. */
export async function readyToImport(page, file = { text: "__file", name: "support_card_data.json" }) {
	await page.run(`${button("Import")}.click()`)
	await page.until(`${PANEL}?.querySelector("input[type=file]")`, "the import panel")
	await page.run(`(() => {
		const files = new DataTransfer()
		files.items.add(new File([${file.text}], "${file.name}", { type: "application/json" }))
		const input = ${PANEL}.querySelector("input[type=file]")
		input.files = files.files
		input.dispatchEvent(new Event("change", { bubbles: true }))
	})()`)
	const save = `[...${PANEL}.querySelectorAll(".btn-main")].at(-1)`
	await page.until(`${save} && !${save}.disabled`, "the file read")
	// Under the window's edge on a phone, where a real press would land on nothing.
	await page.run(`{ const save = ${save}; save.dataset.gate = "save"; save.scrollIntoView({ block: "center" }) }`)
}

const VETERANS = '[aria-label="Your veterans"] ul.grid'
const VETERANS_FILE = { text: "__veterans", name: "trained_chara_data.json" }
// Which tab to open depends on it, and the gate asks for that before it says.
const asked = process.argv[process.argv.indexOf("--how") + 1]
const TABS = {
	sort: ["veterans", VETERANS], favorites: ["veterans", VETERANS], veterans: ["veterans", VETERANS], open: ["veterans", "main article"], sparks: ["veterans", "main article"],
	pulls: ["pulls", '[aria-label="Your pulls"] [data-view]'],
}
const [tab, watch] = TABS[asked] ?? ["cards", GRID]

/** Save pressed on the import panel, and the press is the one that counts. */
async function importOne(page, file) {
	await readyToImport(page, file)
	await page.wait(300)
	return page.press('[data-gate="save"]')
}

export default {
	path: `/app/collection?tab=${tab}`,
	watch,
	storage: async ({ api }) => {
		everyCard ??= await globalCatalogue(api)
		return { authToken: "no-account" }
	},
	async ready(page) {
		const { umas, cards } = everyCard
		// It has been opened without them once: nothing was asked for but what anyone can read.
		await page.send("Page.addScriptToEvaluateOnNewDocument", { source: signedIn(cards, tab === "veterans" ? { umas, veterans: madeUpVeterans(umas, 300) } : {}) })
		await page.send("Page.reload")
		await page.until(`document.querySelectorAll("${tab === "cards" ? "[data-tile]" : tab === "pulls" ? "[id^=pull-]" : "[id^=veteran-]"}").length > 50`, "the list")
		await page.wait(3000)
		await page.run(`{ const speed = ${button("Speed")}; if (speed) speed.dataset.gate = "speed" }`)
		await page.run(`{
			const bar = document.querySelector('[aria-label="Your veterans"]')
			if (bar) {
				${button("Favorites", "bar")}.dataset.gate = "favorites"
				bar.querySelector("[title='Turn the order round']").dataset.gate = "sort"
			}
			const pulls = document.querySelector('[aria-label="Your pulls"] [role=group]')
			if (pulls) { ${button("All", "pulls")}.dataset.gate = "pulls-1"; ${button("Umas", "pulls")}.dataset.gate = "pulls-0" }
		}`)
	},
	async act(page, turn, { how = "tap" }) {
		if (how === "sort" || how === "favorites") return page.press(`[data-gate="${how}"]`)
		if (how === "pulls") {
			// From all of them each time: there and back are two different amounts of work.
			await page.run(`document.querySelector('[data-gate="pulls-1"]').click()`)
			await page.wait(900)
			return page.press('[data-gate="pulls-0"]')
		}
		if (how === "open") {
			// A grade is stamped once a session, and on a phone her card stands where the list was.
			await page.run(`{ for (const key of Object.keys(sessionStorage)) if (key.startsWith("veteran-stamp/")) sessionStorage.removeItem(key); ${button("All veterans")}?.click() }`)
			await page.wait(500)
			const tile = `#veteran-${3 + (Math.abs(turn) % 2)}`
			await page.run(`document.querySelector("${tile}").scrollIntoView({ block: "center" })`)
			await page.wait(300)
			return page.press(tile)
		}
		if (how === "sparks") {
			if (turn === 0) {
				await page.run(`document.querySelector("#veteran-1").click()`)
				await page.wait(1200)
				await page.run(`[...document.querySelectorAll('article [role="tab"]')].find((one) => one.textContent.startsWith("Sparks")).click()`)
				await page.until(`${button("All sparks")}`, "her lineage")
				await page.run(`{ const all = ${button("All sparks")}; all.dataset.gate = "sparks"; all.scrollIntoView({ block: "center" }) }`)
				await page.wait(600)
			}
			return page.press('[data-gate="sparks"]')
		}
		if (how === "veterans") {
			// Without the three again, and nothing of that measured.
			await page.run("__veteransFew()")
			await readyToImport(page, VETERANS_FILE)
			await page.run(`document.querySelector('[data-gate="save"]').click()`)
			await page.until(`!${PANEL}`, "the import saved")
			await page.wait(1500)
			return importOne(page, VETERANS_FILE)
		}
		if (how === "filter") {
			// Under the window's edge on a phone; from its middle the first rows of the list show as well.
			await page.run(`{ const speed = document.querySelector('[data-gate="speed"]'); if (speed.getBoundingClientRect().bottom > innerHeight) speed.scrollIntoView({ block: "center" }) }`)
			await page.wait(300)
			return page.press('[data-gate="speed"]')
		}
		if (how === "break") {
			if (turn === 0) {
				await page.run(`{ const tile = document.querySelector('[data-tile][aria-label$=", owned"]'); tile.scrollIntoView({ block: "center" }); tile.click() }`)
				await page.wait(600)
				// From no breaks, whatever the card came with: the first press has to change something.
				await page.run(`{ const buttons = [...document.querySelectorAll('[aria-label="Limit break"] button')].filter((one) => one.offsetWidth); buttons[0].dataset.gate = "none"; buttons.at(-1).dataset.gate = "all"; buttons[0].scrollIntoView({ block: "center" }); buttons[0].click() }`)
				await page.wait(900)
			}
			return page.press(`[data-gate="${turn % 2 ? "none" : "all"}"]`)
		}
		if (how === "tap") {
			const tile = '[data-tile]:not([aria-label$=", owned"])'
			// Under the filters on a phone.
			await page.run(`document.querySelector(${JSON.stringify(tile)}).scrollIntoView({ block: "center" })`)
			await page.wait(300)
			return page.press(tile)
		}
		// Back to the few first, with nothing measured: a real press is what starts the clock.
		await page.run("__importFew()")
		await readyToImport(page)
		await page.run(`document.querySelector('[data-gate="save"]').click()`)
		await page.until(`!${PANEL}`, "the import saved")
		await page.wait(1500)
		return importOne(page)
	},
}
