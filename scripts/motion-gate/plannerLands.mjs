// What lands in the planner: a run's line, a step-up's steps and a plan copied from the Library.
//
//   node scripts/motion-gate.mjs --action plannerLands --how run|steps|copied
//
//   run     a simulated plan run again, with the lines of the runs before under it
//   steps   one step more or less on a step-up's row
//   copied  a Library plan copied to the device: counted from the press to the plan's rows
import { answerOf, standIn } from "./chrome.mjs"
import planner, { guestPlan } from "./planner.mjs"

const options = process.argv.join(" ")
const how = /--how (\S+)/.exec(options)?.[1]
const api = /--api (\S+)/.exec(options)?.[1] ?? "https://umacaratcalculator.com/api"
const read = async (path) => JSON.parse(Buffer.from((await answerOf(`${api}${path}`)).body, "base64"))

/** The first of them that is drawn, as words to run in the page. */
export const shown = (css, test = "true") => `[...document.querySelectorAll(${JSON.stringify(css)})].find((one) => one.getClientRects().length > 0 && ${test})`
const button = (words) => shown("button", `${JSON.stringify(words)}.includes(one.textContent.trim())`)
/** Marks a button and presses it, for a press the page has no selector for. */
export const pressOn = async (page, what) => {
	await page.run(`(() => {
		document.querySelectorAll("[data-gate]").forEach((one) => one.removeAttribute("data-gate"))
		const found = ${what}
		found.setAttribute("data-gate", "")
		const { top, bottom } = found.getBoundingClientRect()
		if (top < 120 || bottom > innerHeight - 90) found.scrollIntoView({ block: "center" })
	})()`)
	await page.wait(200)
	await page.press("[data-gate]")
}
/** Runs `before` without counting its presses. */
export const uncounted = async (page, before) => {
	const turn = await page.run("__gate.turn")
	await page.run(`__gate.reset("before")`)
	await before()
	await page.run(`__gate.reset(${JSON.stringify(turn)})`)
}

const STEPS = 'input[aria-label="Number of steps"]'

const WAYS = {
	run: {
		...planner,
		watch: "dialog",
		async ready(page) {
			await page.until(button(["Simulate"]), "the planner")
			await page.wait(1500)
			await page.run(`${button(["Simulate"])}.click()`)
			await page.until(button(["Skip", "Run again"]), "the run")
			await page.wait(2500)
		},
		async act(page) {
			await uncounted(page, async () => {
				await page.run(`${button(["Skip"])}?.click()`)
				await page.until(button(["Run again"]), "the run's end")
				await page.wait(700)
			})
			await pressOn(page, button(["Run again"]))
		},
	},
	steps: {
		...planner,
		async storage(asked) {
			const plan = JSON.parse((await planner.storage(asked))["guestPlan.v1"])
			const { banner_step_up_data: paid } = await read("/calculator-data")
			const stepUp = paid.find((one) => (one.kind ?? "step_up") === "step_up" && Date.parse(one.banner_timeline.end_date) > Date.now())
			plan.stats.current_paid_carat = 21_000
			plan.banners.splice(1, 0, { ...plan.banners[0], banner_uma: null, banner_support: null, banner_step_up: stepUp.id, number_of_pulls: 0 })
			return { "guestPlan.v1": JSON.stringify(plan) }
		},
		async ready(page) {
			await page.until(shown(STEPS), "the step-up's row")
			await page.wait(1500)
			await page.run(`(() => {
				const field = ${shown(STEPS)}
				field.scrollIntoView({ block: "center" })
				field.focus({ preventScroll: true })
			})()`)
			await page.wait(1200)
		},
		act: (page, turn) => page.key(turn % 2 ? "ArrowDown" : "ArrowUp", { keyCode: turn % 2 ? 40 : 38 }),
	},
}

/** The most upvoted plan of them all: a long one, and on the page for good. */
async function copied() {
	const [{ public_id: id }] = (await read("/plan-gallery?sort=top&window=all")).results
	// Nothing is sent: the copy is answered here, with the gate's own rows.
	const { banners } = await guestPlan(api)
	standIn.answer = ({ method, url }) => (method === "POST" && url.endsWith("/copy") ? { user_stats_data: null, user_planned_banner_data: banners } : undefined)
	return {
		path: `/app/plans/${id}`,
		// Not the button's own answer: the planner with the plan's rows in it.
		watch: "body:has([data-planner-index])",
		// A plan is on the device already, so every copy asks first and the press that counts is always the same one.
		storage: planner.storage,
		async ready(page) {
			await page.until(button(["Copy to my plans"]), "the post")
			// A speck that moves all the time, on both sides: a page that has come to rest counts no frames missed.
			await page.run(`(() => {
				const speck = document.body.appendChild(document.createElement("i"))
				speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
				speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity })
			})()`)
			await page.wait(2500)
		},
		async act(page) {
			await uncounted(page, async () => {
				if (await page.run("Boolean(document.querySelector('[data-planner-index]'))")) {
					// Shut, and it stays shut: open, it fills the window and the rows are all under it, where nothing plays.
					await page.run(`[...document.querySelectorAll('button[aria-expanded="true"]')].find((one) => one.textContent.startsWith("Income"))?.click()`)
					await page.wait(700)
					await page.run("history.back()")
				}
				await page.until(button(["Copy to my plans"]), "the post")
				await page.wait(800)
				for (const step of ["Copy to my plans", "Copy to this device"]) {
					await page.until(button([step]), step)
					await page.run(`${button([step])}.click()`)
					await page.wait(300)
				}
			})
			await pressOn(page, button(["Replace it"]))
		},
	}
}

export default how === "copied" ? await copied() : WAYS[how] ?? WAYS.run
