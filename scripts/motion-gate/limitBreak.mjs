// A support card's limit break, on its own page and on one of three in Compare, and what
// rolls the same way: an uma's star level, and Compare's facility level. `columns`: a card
// copied in Compare, and the copy taken away again.
//
//   node scripts/motion-gate.mjs --action limitBreak --how card|compare|stars|training|columns
//
// From none to all four and back, so every number that can change does.
// A phone's Compare has a menu there and no switch: desktop sizes only.

const PLACES = {
	card: { path: "/app/cards/30028", numbers: ".enc-fx" },
	compare: { path: "/app/compare?cards=30028:4,30010:4,30016:4", numbers: ".cmp-panel" },
	stars: { path: "/app/umas/100601", numbers: ".enc-stats", control: '[aria-label="Star level"]', figure: "*" },
	training: { path: "/app/compare?cards=30028:4,30010:4,30016:4", numbers: ".cmp-training", control: 'select[aria-label="Facility level"]' },
	columns: { path: "/app/compare?cards=30028:4,30010:4,30016:4", numbers: ".cmp-panel", control: '.cmp-heads' },
}
// Which page to open depends on it, and the gate asks for that before it says.
const how = process.argv[process.argv.indexOf("--how") + 1]
const { path, numbers, control = '.switch-tray[aria-label^="Limit break"]', figure = "[data-figure]" } = PLACES[how] ?? PLACES.card
const TRAY = `document.querySelector(${JSON.stringify(control)})`

export default {
	path,
	watch: how === "columns" ? ".cmp-heads" : `${numbers} ${figure}`,
	async ready(page) {
		await page.until(`${TRAY} && document.querySelectorAll("${numbers} ${figure}").length > 5`, "the numbers")
		await page.run(`${TRAY}.scrollIntoView({ block: "center" })`)
		// An uma's page opens on her lowest star, a card's at all four breaks: the first press is the other end.
		await page.run(`(() => { const { children } = ${TRAY}; const first = ${how === "stars" ? 1 : 0}; children[0].dataset.gate = first; children[children.length - 1].dataset.gate = 1 - first })()`)
		if (how === "training") await page.run(`${TRAY}.focus()`)
		// The pictures on screen, and the animation's own code.
		await page.wait(3000)
	},
	// A menu is changed by its arrow keys: what a press on it opens belongs to the system.
	act: (page, turn) => how === "columns" ? page.press(turn % 2 ? '.cmp-head:nth-child(3) button[aria-label^="Remove"]' : '.cmp-head:nth-child(2) button[aria-label^="Copy"]') : (how === "training" ? page.key(turn % 2 ? "ArrowUp" : "ArrowDown", { keyCode: turn % 2 ? 38 : 40 }) : page.press(`[data-gate="${turn % 2}"]`)),
}
