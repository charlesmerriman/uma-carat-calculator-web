// The planner's "Share picture" panel, opened over a guest's plan: what the
// paper that is printed in it costs the press, and the picture being made.
//
//   node scripts/motion-gate.mjs --action share --settle 1500
import planner, { guestPlan } from "./planner.mjs"

const BUTTON = 'button[title="Share picture"]'
/** Eight banners: a common plan, and a picture that is made in a second or two. */
const BANNERS = 8

let plan = null

export default {
	...planner,
	// The panel is put on the page itself, which a new child of <body> changes.
	watch: "body",
	// The paper coming out, and the picture being made. How long that takes in all is the machine's business.
	lasts: 1400,
	storage: async ({ api }) => {
		plan ??= await guestPlan(api)
		return { "guestPlan.v1": JSON.stringify({ ...plan, banners: plan.banners.slice(0, BANNERS) }) }
	},
	async ready(page) {
		await page.until(`document.querySelectorAll("[data-planner-index]").length === ${BANNERS}`, `${BANNERS} rows`)
		await page.wait(1500)
		await page.run(`document.querySelector('${BUTTON}').scrollIntoView({ block: "center" })`)
		await page.wait(1500)
	},
	async act(page) {
		// Closed again first, once the last picture is made, with nothing measured: a real press is what starts the clock.
		await page.until(`![...document.querySelectorAll(".popup .btn")].some((one) => one.disabled)`, "the picture")
		await page.run(`{ const button = document.querySelector('${BUTTON}'); if (button.ariaExpanded === "true") button.click() }`)
		await page.wait(400)
		return page.press(BUTTON)
	},
}
