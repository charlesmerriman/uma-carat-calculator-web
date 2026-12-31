// A skill's page, How It Works (motion/library/skillFires.ts).
//
//   node scripts/motion-gate.mjs --action skill --how open|press --settle 2800
//
// `open` goes from the white skill's page to its gold's, with the session's one
// play given back each time; the way back isn't measured. By Enter, as a click
// there opens the gold's popup. `press` is a press on the row. On Some that one
// does nothing at all, so what answers it on both sides is a mark the press makes.
//
// The light waits before its first step, and a browser draws no frame when nothing
// moves: those would count as missed. So a speck moves all the time, on both sides,
// and a frame that isn't drawn is one the page was late for.
const LINK = `.enc-ladder a[href="/app/skills/200331"]`
const press = process.argv[process.argv.indexOf("--how") + 1] === "press"

export default {
	path: press ? "/app/skills/200331" : "/app/skills/200332",
	watch: press ? "[data-gate]" : "main",
	storage: () => ({}),
	async ready(page) {
		await page.until(press ? `document.querySelector(".enc-how__slot")` : `document.querySelector(${JSON.stringify(LINK)})`, "the skill's page")
		await page.wait(3000)
		await page.run(`document.querySelector(".enc-ladder")?.scrollIntoView({ block: "end" })`)
		await page.run(`(() => {
			const speck = document.body.appendChild(document.createElement("i"))
			speck.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;background:gray"
			speck.animate([{ transform: "none" }, { transform: "translateX(40px)" }], { duration: 400, iterations: Infinity })
		})()`)
		if (press) {
			await page.run(`(() => {
				const mark = document.body.appendChild(document.createElement("i"))
				mark.dataset.gate = ""
				mark.style.cssText = "position:fixed;left:0;top:4px;width:2px;height:2px"
				addEventListener("click", () => { mark.style.background = mark.classList.toggle("pressed") ? "gray" : "white" })
				document.querySelector(".enc-how__slot").scrollIntoView({ block: "center" })
			})()`)
		}
	},
	async act(page) {
		if (press) return page.press(".enc-how__label")
		if (await page.run(`location.pathname.endsWith("/200331")`)) {
			await page.run("history.back()")
			await page.until(`document.querySelector(${JSON.stringify(LINK)})`, "the way back")
			await page.wait(900)
		}
		await page.run(`sessionStorage.removeItem("skill-fired")`)
		await page.run(`document.querySelector(${JSON.stringify(LINK)}).focus({ preventScroll: true })`)
		await page.key("Enter", { keyCode: 13, text: "\r" })
	},
}
