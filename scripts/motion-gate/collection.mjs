// The Collection's Support cards: a card added by hand, an import that brings
// cards the player didn't have, and a filter.
//
//   node scripts/motion-gate.mjs --action collection --how tap|import|filter
//
// The Collection is for an account, so the page is told it has one: every
// account route is answered here, in the page, and nothing is ever sent.
import { answerOf } from "./chrome.mjs"

/** One card in three is owned to begin with; an import brings a third of the rest. */
const isOwned = (_, place) => place % 3 === 0
const isBrought = (_, place) => place % 3 !== 0 && place % 5 !== 0

let cards = null
async function globalCards(api) {
	const catalogue = JSON.parse(Buffer.from((await answerOf(`${api}/pvp-catalogue`)).body, "base64"))
	return catalogue.support_cards.filter((card) => card.on_global !== false && !card.placeholder && card.game_id).map(({ id, game_id }) => ({ id, game_id }))
}

const row = ({ id }, source) => ({ support_card: id, limit_break: id % 5, spare_copies: 0, source, obtained_at: null })

/** Runs before the page's own code: the account's routes, answered from memory. */
export const signedIn = (all) => `(() => {
	const few = ${JSON.stringify(all.filter(isOwned).map((card) => row(card, "import")))}
	const many = ${JSON.stringify(all.filter((card, place) => isOwned(card, place) || isBrought(card, place)).map((card) => row(card, "import")))}
	const roster = (support_cards) => ({ umas: [], support_cards })
	// Whichever the page doesn't have, so an import always changes something.
	let next = many
	window.__importFew = () => { next = few }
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
		"GET /plans": () => [],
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
export async function readyToImport(page) {
	await page.run(`${button("Import")}.click()`)
	await page.until(`${PANEL}?.querySelector("input[type=file]")`, "the import panel")
	await page.run(`(() => {
		const files = new DataTransfer()
		files.items.add(new File([__file], "support_card_data.json", { type: "application/json" }))
		const input = ${PANEL}.querySelector("input[type=file]")
		input.files = files.files
		input.dispatchEvent(new Event("change", { bubbles: true }))
	})()`)
	const save = `[...${PANEL}.querySelectorAll(".btn-main")].at(-1)`
	await page.until(`${save} && !${save}.disabled`, "the file read")
	// Under the window's edge on a phone, where a real press would land on nothing.
	await page.run(`{ const save = ${save}; save.dataset.gate = "save"; save.scrollIntoView({ block: "center" }) }`)
}

export default {
	path: "/app/collection?tab=cards",
	watch: GRID,
	storage: async ({ api }) => {
		cards ??= await globalCards(api)
		return { authToken: "no-account" }
	},
	async ready(page) {
		// It has been opened without them once: nothing was asked for but what anyone can read.
		await page.send("Page.addScriptToEvaluateOnNewDocument", { source: signedIn(cards) })
		await page.send("Page.reload")
		await page.until(`document.querySelectorAll("[data-tile]").length > 50`, "the grid")
		await page.wait(3000)
		await page.run(`{ const speed = ${button("Speed")}; if (speed) speed.dataset.gate = "speed" }`)
	},
	async act(page, turn, { how = "tap" }) {
		if (how === "filter") {
			// Under the window's edge on a phone; from its middle the first rows of the list show as well.
			await page.run(`{ const speed = document.querySelector('[data-gate="speed"]'); if (speed.getBoundingClientRect().bottom > innerHeight) speed.scrollIntoView({ block: "center" }) }`)
			await page.wait(300)
			return page.press('[data-gate="speed"]')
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
		await readyToImport(page)
		await page.wait(300)
		return page.press('[data-gate="save"]')
	},
}
