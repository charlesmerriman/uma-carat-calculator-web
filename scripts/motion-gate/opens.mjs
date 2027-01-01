// What opens out of a button, opened and shut in turn.
//
//   node scripts/motion-gate.mjs --action opens --how window|menu|side   (a guest's planner of 30 banners)
//   node scripts/motion-gate.mjs --action opens --how card|filter                      (the Timeline)
//
// Two builds (--bases), or Normal and None on one. Only the opening is counted:
// what shuts at once has nothing to measure, and is put away between two turns.
import planner from "./planner.mjs"

const shown = (css) => `[...document.querySelectorAll(${JSON.stringify(css)})].find((one) => one.getClientRects().length > 0)`
const named = (name) => `[...document.querySelectorAll("button")].find((one) => one.textContent.trim() === "${name}" && one.getClientRects().length > 0)`

/** What is pressed, what shuts it again, and what it is drawn in where the page may be busy with something else. */
const WAYS = {
	window: { open: named("Simulate"), shut: `document.querySelector('dialog[open] button[aria-label^="Close"]').click()` },
	menu: { open: shown('button[aria-label="Menu"]'), shut: `${shown('button[aria-label="Menu"]')}.click()` },
	side: { open: shown('button[title*="PvP"], button[aria-label*="PvP"]'), shut: `document.querySelector('button[aria-label="Close your PvP team"]').click()` },
	card: { open: `[...document.querySelectorAll("[data-hover-card]")].find((one) => { const box = one.getBoundingClientRect(); return box.top > 150 && box.bottom < innerHeight - 60 && box.width > 20 })`, shut: `document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`, watch: "[data-floating-ui-portal]", at: "/app/timeline" },
	filter: { open: named("Filter"), shut: `${named("Filter")}.click()`, at: "/app/timeline" },
}
const how = process.argv[process.argv.indexOf("--how") + 1]
const way = WAYS[how] ?? WAYS.window

export default {
	...planner,
	path: way.at ?? planner.path,
	/** It can be put anywhere on the page. */
	watch: way.watch ?? "body",
	lasts: how === "window" || how === "side" ? 240 : 130,
	async ready(page) {
		if (way.at) await page.until(`${way.open} !== undefined`, "the page")
		else await planner.ready(page)
		await page.wait(2500)
	},
	async act(page, turn) {
		// What is shut by a key, or only now, is not this turn's press and not its answer.
		const counted = await page.run("__gate.turn")
		await page.run(`__gate.reset("shutting")`)
		if (turn > 0) await page.run(way.shut)
		await page.wait(700)
		await page.run(`(() => { const button = ${way.open}; button.dataset.gate = ""; const { top } = button.getBoundingClientRect(); if (top < 160 || top > innerHeight - 40) button.scrollIntoView({ block: "center", behavior: "instant" }) })()`)
		await page.wait(200)
		await page.run(`__gate.reset("${counted}")`)
		return page.press("[data-gate]")
	},
}
