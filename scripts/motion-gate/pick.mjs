// A card chosen for an SSR ticket on the Selectors page: the window closes and the ticket has it.
//
//   node scripts/motion-gate.mjs --action pick
import { pressOn, shown, uncounted } from "./plannerLands.mjs"
import planner from "./planner.mjs"

const ART = shown('.sel-ticket button[aria-haspopup="dialog"]')
const TILES = `[...document.querySelectorAll('[role="dialog"] li button, [role="dialog"] .grid button')].filter((one) => one.querySelector(".card-frame, .uma-frame, img"))`

export default {
	path: "/app/selectors",
	watch: ".sel-ticket",
	storage: planner.storage,
	async ready(page) {
		await page.until(`document.querySelector(".sel-totals")`, "the Selectors page")
		await page.wait(1500)
		await page.run(`if (!document.querySelector('.sel-ticket input[type="checkbox"]')) document.querySelector('button[aria-label^="Open "]').click()`)
		await page.wait(600)
		await page.run(`document.querySelector('.sel-ticket input[type="checkbox"]').click()`)
		await page.until(ART, "the ticket")
		await page.run(`${ART}.scrollIntoView({ block: "center" })`)
		await page.wait(1200)
	},
	async act(page, turn) {
		await uncounted(page, async () => {
			await page.run(`${ART}.click()`)
			await page.until(`${TILES}.length > 3`, "the cards")
			await page.wait(900)
		})
		await pressOn(page, `${TILES}[${turn % 2}]`)
	},
}
