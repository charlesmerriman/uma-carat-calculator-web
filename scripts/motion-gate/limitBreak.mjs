// A support card's limit break: on its own page, and on one of three in Compare.
//
//   node scripts/motion-gate.mjs --action limitBreak --how card|compare
//
// From none to all four and back, so every number that can change does.
// A phone's Compare has a menu there and no switch: desktop sizes only.

const PLACES = {
	card: { path: "/app/cards/30028", numbers: ".enc-fx" },
	compare: { path: "/app/compare?cards=30028:4,30010:4,30016:4", numbers: ".cmp-panel" },
}
// Which page to open depends on it, and the gate asks for that before it says.
const how = process.argv[process.argv.indexOf("--how") + 1]
const { path, numbers } = PLACES[how] ?? PLACES.card
const TRAY = `document.querySelector('.switch-tray[aria-label^="Limit break"]')`

export default {
	path,
	watch: `${numbers} [data-figure]`,
	async ready(page) {
		await page.until(`${TRAY} && document.querySelectorAll("${numbers} [data-figure]").length > 5`, "the numbers")
		await page.run(`${TRAY}.scrollIntoView({ block: "center" })`)
		await page.run(`(() => { const { children } = ${TRAY}; children[0].dataset.gate = 0; children[children.length - 1].dataset.gate = 1 })()`)
		// The pictures on screen, and the animation's own code.
		await page.wait(3000)
	},
	act: (page, turn) => page.press(`[data-gate="${turn % 2}"]`),
}
