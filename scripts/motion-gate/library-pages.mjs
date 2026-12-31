// The Encyclopedia's pages opened from its lists, and back (motion/library/tileFlight.ts).
//
//   node scripts/motion-gate.mjs --action library-pages --how open|home|card --settle 900
//
// `open` and `card` press a tile, `home` the list's name over an uma's page. The way back
// between two presses is never measured.
const UMA = "/app/umas/101901"
const PRESSES = {
	open: { path: "/app/umas", press: `.enc-tile[href="${UMA}"]` },
	card: { path: "/app/cards", press: ".enc-grid li:nth-child(6) a.enc-tile" },
	home: { path: UMA, press: '.enc-crumbs a[href="/app/umas"]' },
}
const how = process.argv[process.argv.indexOf("--how") + 1]
const { path, press } = PRESSES[how] ?? PRESSES.open
const drawn = (css) => `document.querySelector(${JSON.stringify(css)})`

export default {
	path,
	watch: "main",
	async ready(page) {
		await page.until(drawn(press), "what is pressed")
		await page.wait(3500)
		if (how === "home") {
			// To the list and back in by her tile, so home is a list that has been open.
			await page.press(press)
			await page.until(drawn(`.enc-tile[href="${UMA}"]`), "the list")
			await page.wait(900)
			await page.press(`.enc-tile[href="${UMA}"]`)
			await page.until(drawn(press), "her page")
			await page.wait(900)
		} else {
			await page.run(`${drawn(press)}.scrollIntoView({ block: "center" })`)
		}
	},
	async act(page) {
		if (await page.run(`!${drawn(press)}`)) {
			await page.run("history.back()")
			await page.until(drawn(press), "the way back")
			await page.wait(900)
		}
		await page.press(press)
	},
}
