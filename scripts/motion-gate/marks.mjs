// The mark of the open tab sliding to the one pressed (motion/marks.ts), there and back.
//
//   node scripts/motion-gate.mjs --action marks --how tray|styles|screen|page
//
// tray: a card's limit breaks. styles: a guide's running styles, whose press builds a
// whole guide: at a sixth of the speed one build differs from ITSELF by 26 ms there
// (40 presses), so run it with the same site twice beside it. screen: a list's own
// tabs, in the bar under the navbar (the Rankings'). page: PvP's View tabs.

const ROWS = {
	tray: { path: "/app/cards/30028", tabs: ".switch-tray[aria-label^='Limit break'] > button", at: [0, 2] },
	styles: { path: "/app/pvp", tabs: ".switch-tray[role=tablist] > button", at: [1, 2] },
	screen: { path: "/app/rankings", tabs: ".enc-tabs > .enc-tab", at: [0, 3] },
	page: { path: "/app/pvp", tabs: ".page-tabs > .page-tab", at: [1, 3] },
}
// Which page to open depends on it, and the gate asks for that before it says.
const how = process.argv[process.argv.indexOf("--how") + 1]
const { path, tabs, at } = ROWS[how] ?? ROWS.tray
const DRAWN = `[...document.querySelectorAll("${tabs}")].filter((one) => one.getClientRects().length > 0)`

export default {
	path,
	// Whatever the press changes first: the tabs themselves change nothing the gate looks at.
	watch: "#root",
	lasts: 400,
	async ready(page) {
		await page.until(`${DRAWN}.length > ${at[1]}`, "the tabs")
		// The pictures on screen, and the animation's own code.
		await page.wait(4000)
		await page.run(`${DRAWN}[${at[0]}].scrollIntoView({ block: "center", behavior: "instant" })`)
	},
	async act(page, turn) {
		// Marked anew: a page may have drawn its row again.
		await page.run(`(() => { document.querySelector("[data-gate]")?.removeAttribute("data-gate"); ${DRAWN}[${at[0]} + ${at[1] - at[0]} * ${(turn + 1) % 2}].dataset.gate = "" })()`)
		await page.press("[data-gate]")
	},
}
