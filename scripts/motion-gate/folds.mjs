// A foldout opened and shut in turn: a guest's planner of 30 banners, so the
// most there is on the site has to make room.
//
//   node scripts/motion-gate.mjs --action folds --how income|settings|forecast|row
//
// Two builds (--bases), or Normal and None on one.
import planner from "./planner.mjs"

/** Each one's button, by what it says or where it is. */
const BUTTONS = {
	income: `[...document.querySelectorAll("button[aria-expanded]")].find((one) => one.textContent.startsWith("Income"))`,
	settings: `[...document.querySelectorAll("button[aria-expanded]")].find((one) => one.textContent.includes("Projection Settings"))`,
	forecast: `document.getElementById("carat-forecast-heading").closest("button")`,
	row: `[...document.querySelectorAll('[data-planner-index="1"] button[aria-expanded]')].find((one) => one.getClientRects().length > 0 && !/odds on every/.test(one.title))`,
}

export default {
	...planner,
	/** The arrow, or the button of a row's options, answers the press. */
	watch: "button[aria-expanded]",
	/** The forecast goes on to draw its own line. */
	lasts: 240,
	storage: async (options) => ({ ...(await planner.storage(options)), "uma-planner-forecast-position": "top" }),
	async ready(page) {
		await planner.ready(page)
		await page.run(`document.activeElement.blur()`)
	},
	async act(page, turn, { how = "income" }) {
		if (turn === 0) {
			// On a phone the form is shut, and its settings with it.
			await page.run(`(() => { const income = ${BUTTONS.income}; if (${JSON.stringify(how)} === "settings" && income.ariaExpanded === "false") income.click() })()`)
			await page.wait(800)
			await page.run(`(() => { const button = ${BUTTONS[how]}; button.dataset.gate = ""; button.scrollIntoView({ block: "center" }) })()`)
			await page.wait(800)
		}
		return page.press("[data-gate]")
	},
}
