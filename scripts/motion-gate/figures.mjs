// What answers with numbers outside the pulls field, on the planner gate's own plan of 30 banners.
//
//   node scripts/motion-gate.mjs --action figures --how income|odds|sim|selectors
//
//   income     the Daily Carat Pack's switch, with the five tiles in view
//   odds       one copy more or fewer of a support row's card
//   sim        the last pull of a simulated run, watched the simple way
//   selectors  a ticket ticked on the Selectors page
import planner from "./planner.mjs"

const how = process.argv[process.argv.indexOf("--how") + 1]
const visible = (css) => `[...document.querySelectorAll(${JSON.stringify(css)})].find((one) => one.getClientRects().length > 0)`
/** The plan's second row, a support banner's. */
const ROW = `${visible("[data-planner-index='1'] [data-plan-row]")}`
const named = (name) => `[...document.querySelectorAll("button")].find((one) => one.getClientRects().length > 0 && one.textContent.trim().startsWith("${name}"))`

const WAYS = {
	income: {
		path: "/app",
		// The tiles' own digits used to turn where the page can't be watched, so the rows say when it answered.
		watch: "[data-planner-index]",
		async ready(page) {
			await planner.ready(page)
			await page.run(`if (!${visible("[data-income]")}) ${named("Income")}.click()`)
			await page.wait(800)
			await page.run(`document.querySelector('input[aria-label="Daily Carat Pack"]').parentElement.setAttribute("data-gate", "")`)
			await page.run(`document.querySelector("[data-gate]").scrollIntoView({ block: "center" })`)
			await page.wait(1200)
		},
		act: (page) => page.press("[data-gate]"),
	},
	odds: {
		path: "/app",
		// A rewritten chance is the row's own text on both sides; `data-odds` is newer than develop.
		watch: "[data-planner-index='1']",
		async ready(page) {
			await planner.ready(page)
			await page.run(`[...(${ROW}).querySelectorAll("button")].find((one) => one.textContent.trim() === "Show odds")?.click()`)
			await page.wait(600)
			await page.run(`[...(${ROW}).querySelectorAll("button")].find((one) => /^(Pick which card|Set how many)/.test(one.title) && one.getClientRects().length > 0).click()`)
			await page.wait(600)
			await page.run(`(${ROW}).scrollIntoView({ block: "center" })`)
			await page.wait(1200)
		},
		act: (page, turn) => page.press(`button[aria-label^="One ${turn % 2 ? "fewer" : "more"} copy"]`),
	},
	sim: {
		path: "/app",
		watch: "dialog",
		storage: { "uma-simulator-view": "simple" },
		async ready(page) {
			await planner.ready(page)
			await page.run(`[...(${ROW}).querySelectorAll("button")].find((one) => one.title === "Row options and note" || one.ariaLabel === "Row options and note").click()`)
			await page.wait(900)
			await page.run(`[...document.querySelectorAll("button:not([title])")].filter((one) => one.getClientRects().length > 0 && one.textContent.trim() === "Simulate").at(-1).click()`)
			await page.until(`document.querySelector("dialog[open] .btn-main:not(:disabled)")`, "the simulator")
			await page.wait(1500)
		},
		async act(page) {
			// The run before is cleared first, by a press that isn't counted.
			await page.run(`[...document.querySelectorAll("dialog button")].find((one) => one.textContent.trim() === "Start over").click()`)
			await page.wait(400)
			await page.press("dialog footer .btn:nth-child(2), dialog .btn-main + .btn")
		},
	},
	selectors: {
		path: "/app/selectors",
		watch: ".sel-totals",
		async ready(page) {
			await page.until(`document.querySelector(".sel-totals")`, "the Selectors page")
			await page.wait(1500)
			await page.run(`if (!document.querySelector('.sel-ticket input[type="checkbox"]')) document.querySelector('button[aria-label^="Open "]').click()`)
			await page.wait(600)
			await page.run(`document.querySelector('.sel-ticket input[type="checkbox"]').parentElement.setAttribute("data-gate", "")`)
			await page.run(`document.querySelector("[data-gate]").scrollIntoView({ block: "end" })`)
			await page.wait(1200)
		},
		act: (page) => page.press("[data-gate]"),
	},
}

const way = WAYS[how] ?? WAYS.income
export default { ...way, storage: async (asked) => ({ ...(await planner.storage(asked)), ...way.storage }) }
