/**
 * When the planner's rows move and what is left behind (motion/planner/rowsMove.ts):
 * an added banner flies to its row and no further than the window, and one cut off
 * leaves the page as React drew it.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { beforeMove, landRow } from "../motion/planner/rowsMove"

let runs: Array<{ element: Element; keyframes: Keyframe[]; cancelled: boolean; end: () => void }> = []
/** Where each thing is on the page, by its name. */
let tops: Record<string, number> = {}

beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let end = () => {}
		const run = { element: this, keyframes: keyframes as Keyframe[], cancelled: false, end: () => end() }
		runs.push(run)
		return { cancel: () => { run.cancelled = true }, finished: new Promise<void>((resolve) => { end = resolve }) } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const name = this.closest<HTMLElement>("[data-name]")?.dataset.name ?? ""
		return new DOMRect(0, tops[name] ?? 0, 1000, 60)
	}
})
afterEach(() => {
	landRow()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	document.body.innerHTML = ""
})

const row = (name: string) => `<div data-plan-key="${name}" data-name="${name}"><div data-plan-row></div></div>`
const STAGED = `<div data-staging data-name="staged"><div><div data-staged-id="7"><div data-plan-row></div></div></div></div>`
const draw = (rows: string[], staged: string) => {
	document.body.innerHTML = `<button class="add-banner-button" data-name="buttons"></button>${staged}<section><div data-name="sheet"><div data-plan-rows>${rows.map(row).join("")}</div></div></section>`
}
/** Adds the staged banner to a plan of A and B. The staged card is still there while it fades, as on the site. */
function add(places: Record<string, number>, order = ["A", "new", "B"]) {
	tops = { staged: 100, A: 300, B: 360, buttons: 40 }
	draw(["A", "B"], STAGED)
	const play = beforeMove(7)
	draw(order, STAGED)
	tops = { staged: 100, buttons: 40, ...places }
	play("new")
}
const el = (name: string) => document.querySelector<HTMLElement>(`[data-plan-key="${name}"]`)
const answered = () => new Promise((resolve) => setTimeout(resolve, 60))
const ofRow = (name: string) => runs.filter(({ element }) => element === el(name))

describe("a staged banner that is added", () => {
	it("only makes room in the frame that answers, then flies from its card to its row", async () => {
		add({ A: 200, new: 260, B: 320 })
		expect(runs).toEqual([])
		expect(el("new")?.dataset.flies).toBe("waits")
		await answered()
		expect(el("new")?.dataset.flies).toBe("off")
		expect(ofRow("new")[0].keyframes.map(({ translate }) => translate)).toEqual(["0px -160px", "0px -102px", "0px 3px", "0px 0px"])
		// The rows that were there glide to where they are now.
		expect(ofRow("A").some(({ keyframes }) => keyframes[0].transform === "translate(0px, 100px)")).toBe(true)
	})

	it("stops at the window's edge when its row is past it", async () => {
		add({ A: 200, B: 260, new: 5000 }, ["A", "B", "new"])
		await answered()
		const last = ofRow("new")[0].keyframes.at(-1)?.translate
		expect(last).toBe(`0px ${window.innerHeight - 56 - 5000}px`)
		expect(runs.find(({ element }) => element === el("new")?.firstElementChild)?.keyframes.at(-1)?.opacity).toBe(0)
	})

	it("leaves nothing behind when it lands, or when the next change cuts it off", async () => {
		add({ A: 200, new: 260, B: 320 })
		landRow()
		await answered()
		expect(ofRow("new")).toEqual([])
		expect(document.querySelector("[data-flies]")).toBeNull()

		add({ A: 200, new: 260, B: 320 })
		await answered()
		ofRow("new")[0].end()
		await answered()
		expect(document.querySelector("[data-flies]")).toBeNull()
		expect(document.querySelector<HTMLElement>("[data-staging]")?.style.position).toBe("")
	})
})

it("only the rows glide when nothing was added, and not on a page that scrolled itself", async () => {
	tops = { A: 300, B: 360 }
	draw(["A", "B"], "")
	const removed = beforeMove(null)
	tops = { B: 300 }
	draw(["B"], "")
	removed(null)
	await answered()
	expect(runs).toHaveLength(1)

	runs = []
	const scrolled = beforeMove(null)
	tops = { B: 200, buttons: -100 }
	scrolled(null)
	await answered()
	expect(runs).toEqual([])
})
