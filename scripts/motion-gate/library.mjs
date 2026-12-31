// The Encyclopedia's lists: a filter picked and dropped again, and a sort
// turned round and back.
//
//   node scripts/motion-gate.mjs --action library --how filter|sort|cards|skills
//
// It watches the tiles and not the chip: the chip answers at once, and they
// follow it a moment later.

const chip = (group, word) => `[...document.querySelectorAll('[role="group"][aria-label="${group}"] button')].find((one) => (one.ariaLabel ?? one.textContent.trim()).startsWith("${word}"))`
const PRESSES = {
	filter: { path: "/app/umas", button: chip("Surface", "Dirt") },
	sort: { path: "/app/umas", button: `document.querySelector('button[title="Turn the order round"]')` },
	cards: { path: "/app/cards", button: chip("Type", "Speed") },
	skills: { path: "/app/skills", button: chip("Color", "Gold") },
}
// Which page to open depends on it, and the gate asks for that before it says.
const how = process.argv[process.argv.indexOf("--how") + 1]
const { path, button } = PRESSES[how] ?? PRESSES.filter

export default {
	path,
	watch: ".enc-grid, .enc-skills",
	async ready(page) {
		await page.until(`document.querySelectorAll(".enc-tile, .enc-skill").length >= 40`, "the list")
		// The skills' filters are folded until asked for.
		await page.run(`void (${button} ?? document.querySelector(".enc-finder button[aria-expanded=false]")?.click())`)
		await page.until(button, "the button to press")
		await page.run(`${button}.dataset.gate = ""`)
		// The pictures on screen, and the animation's own code.
		await page.wait(3000)
	},
	/** There and back in turn, so every press changes the list. */
	act: (page) => page.press("[data-gate]"),
}
