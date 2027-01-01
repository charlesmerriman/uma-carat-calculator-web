// The Pull Plan Library: another order, another filter, and a plan's banner added to your own plan.
//
//   node scripts/motion-gate.mjs --action planLibrary --how order|filter|add
//
// On a phone the filters are a sheet over the list, so there `filter` counts from the press that closes it.
import { answerOf } from "./chrome.mjs"
import { pressOn, shown, uncounted } from "./plannerLands.mjs"

const options = process.argv.join(" ")
const how = /--how (\S+)/.exec(options)?.[1]
const api = /--api (\S+)/.exec(options)?.[1] ?? "https://umacaratcalculator.com/api"
const isPhone = Number(/--size (\d+)/.exec(options)?.[1] ?? 1440) < 1024
const named = (word) => shown("button", `one.textContent.trim() === ${JSON.stringify(word)}`)
const chip = shown("label.chip", `one.textContent.trim() === "Front"`)
const LIST = 'ul[aria-label="Plans"]'

const list = {
	path: "/app/plans",
	watch: LIST,
	async ready(page) {
		await page.until(`document.querySelectorAll('${LIST} > li').length >= 5`, "the plans")
		await page.wait(2500)
	},
}

const WAYS = {
	order: {
		...list,
		// Both orders asked for once, so a press waits for no server.
		async ready(page) {
			await list.ready(page)
			for (const word of ["This month", "This week"]) {
				await page.run(`${named(word)}.click()`)
				await page.wait(1500)
			}
		},
		act: (page, turn) => pressOn(page, named(turn % 2 ? "This week" : "This month")),
	},
	filter: {
		...list,
		watch: isPhone ? "body" : LIST,
		async act(page) {
			if (!isPhone) return pressOn(page, chip)
			await uncounted(page, async () => {
				await page.run(`${shown("button", `one.textContent.trim().startsWith("Filters")`)}.click()`)
				await page.until(chip, "the filters")
				await page.wait(500)
				await page.run(`${chip}.click()`)
				await page.wait(900)
			})
			await pressOn(page, shown('dialog[open] button[aria-label="Close"]'))
		},
	},
}

async function add() {
	const { results } = JSON.parse(Buffer.from((await answerOf(`${api}/plan-gallery?sort=top&window=all`)).body, "base64"))
	return {
		path: `/app/plans/${results[0].public_id}`,
		// The row's own button turns into words.
		watch: "li[data-gate-row]",
		async ready(page) {
			await page.until(named("Add to my plan"), "the post")
			await page.wait(2500)
		},
		async act(page) {
			await page.run(`(() => {
				document.querySelectorAll("[data-gate-row]").forEach((one) => one.removeAttribute("data-gate-row"))
				const button = ${named("Add to my plan")}
				button.closest("li").setAttribute("data-gate-row", "")
			})()`)
			await pressOn(page, named("Add to my plan"))
		},
	}
}

export default how === "add" ? await add() : WAYS[how] ?? WAYS.order
