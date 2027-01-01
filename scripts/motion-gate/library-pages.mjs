// The Encyclopedia's pages opened from its lists, and an uma's own page (motion/library/pages.ts).
//
//   node scripts/motion-gate.mjs --action library-pages --how open|home|back|card|rise|duck --settle 1600
//
// `open` and `card` press a tile, `home` the list's name over an uma's page. `back` is
// the browser's own Back, which on a phone is what has her tile on screen: the list's
// name opens the list at its top.
// `rise` opens an uma from a skill's page, where there is no tile to fly from, with
// her one play a session given back each time. The way back is never measured.
// `duck` presses her picture. On None that does nothing at all, so what answers it
// on both sides is a mark the press makes.
//
// Home, she waits where she is until the list is drawn, and a browser draws no frame
// when nothing moves: those would count as missed. So a speck moves all the time, on
// both sides, as in skill.mjs.
const UMA = "/app/umas/101901"
const HER_PAGE = ".enc-page > .enc-hero"
const RISES = "/app/umas/100101"
const PRESSES = {
	open: { path: "/app/umas", press: `.enc-tile[href="${UMA}"]` },
	card: { path: "/app/cards", press: ".enc-grid li:nth-child(6) a.enc-tile" },
	home: { path: UMA, press: '.enc-crumbs a[href="/app/umas"]' },
	back: { path: "/app/umas", press: `.enc-tile[href="${UMA}"]` },
	rise: { path: "/app/skills/100011", press: "a.enc-owner" },
	duck: { path: RISES, press: ".enc-hero__artbox > .uma-frame" },
}
const how = process.argv[process.argv.indexOf("--how") + 1]
const { path, press } = PRESSES[how] ?? PRESSES.open
const drawn = (css) => `document.querySelector(${JSON.stringify(css)})`

export default {
	path,
	watch: how === "duck" ? "[data-gate]" : "main",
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
		}
		await page.run(`(() => {
			const speck = document.body.appendChild(document.createElement("i"))
			speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
			speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity })
		})()`)
		if (how === "duck") {
			await page.run(`(() => {
				const mark = document.body.appendChild(document.createElement("i"))
				mark.dataset.gate = ""
				mark.style.cssText = "position:fixed;left:0;top:4px;width:2px;height:2px"
				addEventListener("click", () => { mark.style.background = mark.classList.toggle("pressed") ? "gray" : "white" })
			})()`)
		} else if (how !== "home") {
			await page.run(`${drawn(press)}.scrollIntoView({ block: "center" })`)
		}
		if (how === "back") {
			await page.wait(400)
			await page.press(press)
			await page.until(drawn(HER_PAGE), "her page")
			await page.wait(900)
			await page.run("history.back()")
			await page.until(drawn(press), "the list")
			await page.wait(900)
		}
	},
	async act(page) {
		if (how === "duck") return page.press(press)
		if (how === "back") {
			// In by her tile once, then forward and back: neither is a press, so the count starts by hand.
			await page.run("history.forward()")
			await page.until(drawn(HER_PAGE), "her page")
			await page.wait(900)
			return page.run("__gate.begin(performance.now()); history.back()")
		}
		if (await page.run(`!${drawn(press)}`)) {
			await page.run("history.back()")
			await page.until(drawn(press), "the way back")
			await page.wait(900)
		}
		await page.run(`sessionStorage.removeItem("uma-rose:${RISES}")`)
		await page.press(press)
	},
}
