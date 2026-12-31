// The loader leaving (motion/oguriLeaves.ts): from the home page into the
// planner with 30 rows, every press with a fresh session's flag. The data is
// held back long enough for her to be seen, and "painted" is from it being let go
// to the planner on the screen. Use --settle 2500.
import planner from "./planner.mjs"

const HELD_MS = 600

export default {
	path: "/",
	watch: "main",
	storage: planner.storage,
	async ready(page) {
		await page.until(`document.querySelector("a.hero-cta")`, "the home page")
		await page.wait(1500)
		// The press that counts is the data being let go: the click before it is answered by the loader.
		await page.run(`(() => {
			const read = Response.prototype.json
			Response.prototype.json = async function () {
				const data = await read.call(this)
				if (!this.url.includes("/calculator-data")) return data
				await new Promise((resolve) => setTimeout(resolve, ${HELD_MS}))
				window.__gate.reset(window.__turn)
				window.__gate.input = performance.now()
				window.__turn = null
				return data
			}
		})()`)
	},
	async act(page) {
		await page.run(`sessionStorage.removeItem("oguri-left")`)
		if (await page.run(`location.pathname !== "/"`)) {
			await page.run(`history.back()`)
			await page.until(`document.querySelector("a.hero-cta")`, "the home page")
			await page.wait(500)
		}
		await page.run(`(window.__turn = __gate.turn, __gate.reset("loader"))`)
		await page.press("a.hero-cta")
		await page.until("window.__turn === null", "the data")
	},
}
