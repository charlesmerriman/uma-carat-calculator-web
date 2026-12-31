// The loader leaving (motion/oguriLeaves.ts), every press with a fresh session's
// flag for the place. The data is held back long enough for her to be seen, and
// "painted" is from it being let go to the page on the screen. Use --settle 2500.
//
//   node scripts/motion-gate.mjs --action oguri --how planner|guides
//
//   planner   from the home page into the planner with 30 rows
//   guides    from Rankings' Players tab to its Guides tab
import planner from "./planner.mjs"

/** Over the least she must have been seen for (SEEN_MS), or she wouldn't hop at all. */
const HELD_MS = 600

/** Rankings' tabs, in order: Players is the fourth, Guides the fifth. */
const tab = (number) => `main [role="tab"]:nth-of-type(${number})`

const PLACES = {
	planner: {
		path: "/",
		ready: `document.querySelector("a.hero-cta")`,
		/** The place's name in the session's storage: useOguriLeaves' first argument. */
		place: "app/",
		data: "/calculator-data",
		press: "a.hero-cta",
		async back(page) {
			if (await page.run(`location.pathname !== "/"`)) await page.run("history.back()")
			await page.until(`document.querySelector("a.hero-cta")`, "the home page")
		},
	},
	guides: {
		path: "/app/rankings?view=players",
		ready: `document.querySelector('${tab(5)}') && !document.querySelector("[data-oguri-page]")`,
		place: "rankings/guides",
		data: "/rankings/guides",
		press: tab(5),
		async back(page) {
			if (!(await page.run(`location.search.includes("view=players")`))) await page.press(tab(4))
			await page.until(`location.search.includes("view=players") && !document.querySelector("[data-oguri-page]")`, "the Players tab")
		},
	},
}
const how = process.argv[process.argv.indexOf("--how") + 1]
const { path, ready, place, data, press, back } = PLACES[how] ?? PLACES.planner

export default {
	path,
	watch: "main",
	storage: planner.storage,
	async ready(page) {
		await page.until(ready, "the page before it")
		await page.wait(1500)
	},
	async act(page) {
		// Neither the way back nor the click that brings the loader is the press that counts: that
		// one is the data being let go.
		await page.run(`(window.__turn = __gate.turn, __gate.reset("loader"))`)
		await back(page)
		await page.wait(500)
		await page.run(`(() => {
			sessionStorage.removeItem(${JSON.stringify(`oguri-left:${place}`)})
			if (window.__held) return
			window.__held = true
			const read = Response.prototype.json
			Response.prototype.json = async function () {
				const answer = await read.call(this)
				// Only the first: the Guides tab asks for the same address again as soon as it is up.
				if (!this.url.includes(${JSON.stringify(data)}) || window.__turn === null) return answer
				await new Promise((resolve) => setTimeout(resolve, ${HELD_MS}))
				window.__gate.reset(window.__turn)
				window.__gate.begin(performance.now())
				window.__turn = null
				return answer
			}
		})()`)
		await page.press(press)
		await page.until("window.__turn === null", "the data")
	},
}
