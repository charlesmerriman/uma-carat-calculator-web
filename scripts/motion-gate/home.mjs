// The home page opened from the FAQ, as on the first time in a session: its steps
// draw themselves, and on Max the headline's carat falls (src/home.css).
//
//   node scripts/motion-gate.mjs --action home --settle 2200
//   node scripts/motion-gate.mjs --action home --modes max,max --bases <develop>,<yours> --settle 2200
const faq = `(history.pushState({}, "", "/faq"), dispatchEvent(new PopStateEvent("popstate", { state: {} })))`

export default {
	path: "/",
	watch: "#root",
	lasts: 1500,
	async ready(page) {
		await page.until(`document.querySelector("ol > li h3")`, "the steps")
		await page.wait(3000)
		await page.run(`(() => {
			const speck = document.body.appendChild(document.createElement("i"))
			speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
			speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity })
		})()`)
	},
	async act(page, turn) {
		await page.run(`__gate.reset("faq")`)
		await page.run(faq)
		await page.until(`document.querySelector('nav[aria-label="FAQ sections"]')`, "the FAQ")
		await page.wait(900)
		// What index.html would say on a first visit that began on the FAQ.
		await page.run(`document.documentElement.dataset.unplayed = document.documentElement.dataset.motion === "max" ? "steps carat-waits" : "steps"`)
		await page.run(`__gate.reset("${turn - 2}")`)
		return page.press('a[href="/"]')
	},
}
