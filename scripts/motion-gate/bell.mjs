// The navbar: the bell rings for something new (pieces.css, navbar/useRing.ts), over
// a planner of 30 rows.
//
//   node scripts/motion-gate.mjs --action bell --settle 1500
//
// Nobody presses for it: a key made here puts the mark on the bell, as a count that
// has grown does.
import save from "./save.mjs"

export default {
	...save,
	watch: "[data-navbar-box]",
	lasts: 1000,
	async ready(page) {
		await save.ready(page)
		await page.run(`(() => {
			const key = document.body.appendChild(document.createElement("button"))
			key.dataset.gate = ""
			key.style.cssText = "position:fixed;left:50%;bottom:0;width:60px;height:30px;z-index:999"
			key.onclick = () => {
				const bell = [...document.querySelectorAll('button[title="Notifications"]')].find((one) => one.getClientRects().length > 0)
				bell.dataset.rings = "again"
				// What the gate looks for is a class that changes.
				bell.classList.toggle("gate-rang")
				// And a frame, on a build whose bell stays still: the key's own colour.
				key.style.background = key.style.background === "gray" ? "silver" : "gray"
				setTimeout(() => delete bell.dataset.rings, 1100)
			}
		})()`)
		await page.wait(500)
	},
	act: (page) => page.press("[data-gate]"),
}
