// Where a link or a jump lands, and the line drawn round it (motion/landing.ts).
//
//   node scripts/motion-gate.mjs --action landing --how card|row|jump --settle 1800
//
// card: a link to a Timeline card. row: to a compact one. jump: a word of the
// Encyclopedia's bar, there and back. The links are made here, in the page: a press
// on one goes where a shared link would, without loading the site again.
const how = process.argv[process.argv.indexOf("--how") + 1]
const isJump = how === "jump"
const AWAY = "/app/legend-races"
const go = (to) => `(history.pushState({}, "", ${JSON.stringify(to)}), dispatchEvent(new PopStateEvent("popstate", { state: {} })))`

export default {
	path: isJump ? "/app/umas/100101" : AWAY,
	watch: "#root",
	lasts: isJump ? 1100 : 950,
	storage: () => ({ "uma-planner-timeline-compact": how === "row" ? "on" : "off" }),
	async ready(page) {
		await page.until(isJump ? `document.querySelectorAll(".enc-jump button").length > 2` : `document.querySelector("nav a")`, "the page")
		await page.wait(4000)
		await page.run(`(() => {
			// Moves all the time on both sides: the page rests a few frames before the line sets off, and those aren't late.
			const speck = document.body.appendChild(document.createElement("i"))
			speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
			speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity })
			if (${isJump}) return
			const key = document.body.appendChild(document.createElement("button"))
			key.dataset.gate = ""
			key.style.cssText = "position:fixed;left:50%;bottom:0;width:60px;height:30px;z-index:999"
			key.onclick = () => ${go("/app/timeline?focus=banner-79")}
		})()`)
		await page.wait(500)
	},
	async act(page, turn) {
		if (isJump) return page.press(`.enc-jump button:nth-of-type(${turn % 2 ? 1 : 3})`)
		await page.run(`__gate.reset("away")`)
		await page.run(go(AWAY))
		await page.wait(1200)
		await page.run(`__gate.reset("${turn - 2}")`)
		return page.press("[data-gate]")
	},
}
