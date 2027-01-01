// The Encyclopedia's letters down the side: one pressed, and the mark of where you are goes to it.
//
//   node scripts/motion-gate.mjs --action rail
//
// A wide window only (82rem): a narrower one has no letters.
const LETTERS = ".enc-index button"

export default {
	path: "/app/umas?sort=name",
	watch: ".enc-index",
	async ready(page) {
		await page.until(`document.querySelectorAll("${LETTERS}").length > 10`, "the letters")
		await page.run(`{ const letters = [...document.querySelectorAll("${LETTERS}")]; letters[1].dataset.gate = 0; letters[3].dataset.gate = 1 }`)
		// The pictures it scrolls past.
		for (let y = 0; y < 3000; y += 500) { await page.run(`scrollTo(0, ${y})`); await page.wait(400) }
		await page.run("scrollTo(0, 0)")
		// A press only scrolls the page, which the gate can't see: the press itself is marked, on either side alike.
		await page.run(`document.addEventListener("click", () => document.querySelector(".enc-index").classList.toggle("is-pressed"))`)
		await page.wait(1500)
	},
	async act(page, turn) {
		const letter = `[data-gate="${Math.abs(turn) % 2}"]`
		// A hand is there before it presses, and the letters under it have swollen by then.
		const at = await page.run(`(() => { const box = document.querySelector('${letter}').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 } })()`)
		await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at })
		await page.wait(800)
		return page.press(letter)
	},
}
