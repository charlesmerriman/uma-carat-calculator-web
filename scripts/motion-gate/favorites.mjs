// The Account page's favorites: another uma picked in the picker, whose frame then turns
// rainbow, and one made the picture, who goes to the front.
//
//   node scripts/motion-gate.mjs --action favorites --how pick|front
//
// The account is made up: its routes are answered here, in the page, and nothing is ever sent.
import { answerOf } from "./chrome.mjs"

let everyUma = null
const body = async (url) => JSON.parse(Buffer.from((await answerOf(url)).body, "base64"))

/** Runs before the page's own code: an account with four favorites and a fifth place to fill. */
export const withFavorites = (umas) => `(() => {
	const umas = ${JSON.stringify(umas)}
	let ids = umas.slice(0, 4).map(({ id }) => id)
	const account = () => ({
		username: "runner", display_name: "", email: null, early_access: false, oshi_slots: 5, oshi_variants: true, linked_providers: [], supporter: { is_supporter: false },
		unread_notifications: 0, avatar_url: umas.find(({ id }) => id === ids[0]).image,
		oshis: ids.map((id, position) => { const { name, image, portrait_layers, portrait_layers_small } = umas.find((one) => one.id === id); return { position, id, name, image, layers: portrait_layers, layers_small: portrait_layers_small } }),
		oshi_uma_ids: ids,
	})
	const real = window.fetch
	window.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input), location.href)
		const at = url.pathname.replace(/^\\/api/, "")
		const method = init?.method ?? "GET"
		const say = (answer) => new Response(JSON.stringify(answer), { status: 200, headers: { "Content-Type": "application/json" } })
		if (at === "/account") {
			if (method === "PATCH") ids = JSON.parse(init.body).oshis ?? ids
			return say(account())
		}
		if (at === "/umas") return say(umas)
		if (method !== "GET" || /^\\/(trained-umas|roster|plans|notifications|pvp-|gallery)/.test(at)) return say([])
		return real(String(url), { signal: init?.signal })
	}
})()`

const TILES = '[aria-labelledby="oshis"] li'
const button = (words) => `[...document.querySelectorAll('${TILES} button')].filter((one) => one.getAttribute("aria-label")?.startsWith("${words}"))`

/** The picker opened on the first place, and somebody who isn't a favorite yet found in it. */
export async function readyToPick(page) {
	await page.run(`${button("Change")}[0].click()`)
	await page.until(`document.querySelectorAll('[role="dialog"] .overflow-y-auto button img').length > 20`, "the picker")
	await page.wait(600)
	await page.run(`{
		const mine = [...document.querySelectorAll('${TILES} img')].map((one) => one.src)
		const her = [...document.querySelectorAll('[role="dialog"] .overflow-y-auto button')].filter((one) => !one.disabled && ![...one.querySelectorAll("img")].some(({ src }) => mine.includes(src)))
		her[3].dataset.gate = "her"
		her[3].scrollIntoView({ block: "center" })
	}`)
}

export default {
	path: "/account",
	watch: '[aria-labelledby="oshis"]',
	// The message that says it is saved goes on for longer.
	lasts: process.argv.includes("front") ? 400 : 1300,
	storage: async ({ api }) => {
		everyUma ??= (await body(`${api}/umas`)).filter(({ portrait_layers }) => portrait_layers).slice(0, 60)
		return { authToken: "no-account" }
	},
	async ready(page) {
		await page.send("Page.addScriptToEvaluateOnNewDocument", { source: withFavorites(everyUma) })
		await page.send("Page.reload")
		await page.until(`document.querySelectorAll('${TILES}').length > 3`, "the favorites")
		await page.run(`document.querySelector('${TILES}').scrollIntoView({ block: "center" })`)
		await page.wait(2500)
	},
	async act(page, turn, { how = "pick" }) {
		if (how === "pick") {
			await readyToPick(page)
			return page.press('[data-gate="her"]')
		}
		// The last one each time: all the others make room.
		await page.run(`{ const last = ${button("Make")}.at(-1); for (const one of document.querySelectorAll('[data-gate]')) delete one.dataset.gate; last.dataset.gate = "front"; last.scrollIntoView({ block: "center" }) }`)
		// On a phone it can be under the message from the turn before.
		await page.wait(300)
		return page.press('[data-gate="front"]')
	},
}
