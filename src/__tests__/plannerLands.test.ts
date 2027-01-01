/**
 * What the planner's newer pieces do to the page: a copied plan dealt onto the sheet, the Library's
 * list in another order, a pick that lands in its slot, and the line a simulated run leaves. Each ends
 * with nothing of itself left, whatever cuts it off.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { landPicks, liftPick } from "../motion/landPick"
import { beforeFilter, beforeOrder } from "../motion/planner/libraryRows"
import { dealPlan } from "../motion/planner/planSwitch"
import { landRow } from "../motion/planner/rowsMove"
import { settle } from "../motion/planner/runLines"

let runs: Array<{ element: Element; keyframes: Keyframe[]; cancelled: boolean; end: () => void }> = []
let boxes: Record<string, number> = {}

beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let end = () => {}
		const run = { element: this, keyframes: keyframes as Keyframe[], cancelled: false, end: () => end() }
		runs.push(run)
		return { cancel: () => { run.cancelled = true; end() }, finished: new Promise<void>((resolve) => { end = resolve }) } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const name = this.closest<HTMLElement>("[data-name]")?.dataset.name ?? ""
		return new DOMRect(0, boxes[name] ?? 0, 100, 60)
	}
	Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 80 })
})
afterEach(() => {
	landRow()
	landPicks()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth")
	document.body.innerHTML = ""
})

const answered = () => new Promise((resolve) => setTimeout(resolve, 60))
const pathOf = (element: Element | null) => runs.find((run) => run.element === element)?.keyframes.map(({ transform }) => transform)
const el = (name: string) => document.querySelector<HTMLElement>(`[data-name="${name}"]`)

describe("a copied plan is dealt onto the sheet", () => {
	const SHEET = `<nav aria-label="Plans"><button aria-current="true" data-name="tab"></button></nav>
		<div data-plan-rows>${["a", "b"].map((name) => `<div data-name="${name}"><input class="pull-input pull-input--${name === "b" ? "over" : "ok"}"></div>`).join("")}</div>`
	const over = () => document.querySelectorAll(".pull-input--over")

	it("brings every row from the right and its tab up, then says what can't be paid for", async () => {
		boxes = { a: 100, b: 160 }
		document.body.innerHTML = SHEET
		dealPlan()
		expect(document.querySelectorAll("[data-behind]")).toHaveLength(3)
		expect(over()).toHaveLength(0)
		await answered()
		expect(document.querySelector("[data-behind]")).toBeNull()
		expect(pathOf(el("a"))).toEqual(["translateX(60px)", "none"])
		expect(pathOf(el("b"))).toEqual(["translateX(60px)", "none"])
		expect(pathOf(el("tab"))).toEqual(["translateY(10px)", "none"])
		await new Promise((resolve) => setTimeout(resolve, 400))
		expect(over()).toHaveLength(1)
	})

	it("is all there at a press, before or after it set off", async () => {
		document.body.innerHTML = SHEET
		dealPlan()()
		await answered()
		expect(runs).toHaveLength(0)
		expect(document.querySelector("[data-behind]")).toBeNull()
		expect(over()).toHaveLength(1)
		dealPlan()
		await answered()
		document.dispatchEvent(new Event("pointerdown"))
		expect(over()).toHaveLength(1)
		expect(runs.filter(({ element }) => element === el("a")).every(({ cancelled }) => cancelled)).toBe(true)
	})
})

describe("the Library's list", () => {
	const row = (id: string) => `<li data-plan-row="${id}" data-name="${id}"></li>`
	const list = () => document.querySelector<HTMLElement>("ul:not(.put-back)") as HTMLElement
	const draw = (...ids: string[]) => {
		const old = new Map([...list().children].map((one) => [(one as HTMLElement).dataset.planRow, one]))
		const made = document.createElement("ul")
		made.innerHTML = ids.map(row).join("")
		list().replaceChildren(...[...made.children].map((one) => old.get((one as HTMLElement).dataset.planRow) ?? one))
	}
	beforeEach(() => {
		boxes = { a: 100, b: 160, c: 220 }
		document.body.innerHTML = `<div><ul aria-label="Plans">${row("a") + row("b") + row("c")}</ul></div>`
	})

	it("in another order: one climbs over the others, one leaves to the left and one comes from the right", async () => {
		const [a, c] = [el("a"), el("c")]
		const play = beforeOrder(list())
		draw("c", "new", "b")
		boxes = { ...boxes, c: 100, new: 160, b: 220 }
		play()
		expect(a?.closest(".put-back")).not.toBeNull()
		expect(a?.style.top).toBe("100px")
		expect(runs).toHaveLength(0)
		await answered()
		expect(pathOf(a)).toEqual(["none", "translateX(-60px)"])
		expect(pathOf(el("new"))).toEqual(["translateX(60px)", "none"])
		expect(pathOf(c)).toEqual(["translate(0px, 120px)", "none"])
		expect(c?.style.zIndex).toBe("2")
		expect(el("b")?.style.zIndex).toBe("")
		for (const run of runs) run.end()
		await answered()
		expect(document.querySelector(".put-back, .feed-pass, [data-behind]")).toBeNull()
		expect(c?.style.zIndex).toBe("")
	})

	it("ends what was on its way when it changes again", async () => {
		const play = beforeOrder(list())
		draw("c", "new", "b")
		play()
		const again = beforeOrder(list())
		draw("a", "b", "c")
		again()
		expect(document.querySelectorAll(".put-back")).toHaveLength(1)
		await answered()
		for (const run of runs) run.end()
		await answered()
		expect(document.querySelector(".put-back, .feed-pass, [data-behind]")).toBeNull()
	})

	it("with another filter: the ones that stay travel, and a new one comes up under them", async () => {
		const play = beforeFilter(list())
		draw("new", "c")
		boxes = { ...boxes, new: 100, c: 160 }
		play()
		await answered()
		expect(pathOf(el("c"))).toEqual(["translate(0px, 60px)", "none"])
		expect(pathOf(el("new"))).toEqual(["translateY(6px)", "none"])
		expect(document.querySelector(".put-back")).toBeNull()
	})
})

/** A pick made in a window, and the picture in its slot. */
function pick() {
	boxes = { tile: 300, slot: 100 }
	document.body.innerHTML = `<button data-name="tile"><span class="uma-frame"></span></button><div data-name="slot"></div>`
	const land = liftPick(el("tile") as HTMLElement)
	el("tile")?.remove()
	;(el("slot") as HTMLElement).innerHTML = `<span class="uma-frame"></span>`
	land(el("slot"))
	return el("slot")?.querySelector<HTMLElement>(".uma-frame")
}

it("a pick waits unseen in its slot until the one in the air is there", async () => {
	const held = pick()
	expect(held?.style.opacity).toBe("0")
	expect(document.querySelectorAll("body > .uma-frame")).toHaveLength(1)
	runs[0].end()
	await answered()
	expect(held?.style.opacity).toBe("")
	expect(document.querySelectorAll("body > .uma-frame")).toHaveLength(0)
})

it("a scroll puts a pick in its slot at once", async () => {
	const held = pick()
	window.dispatchEvent(new Event("scroll"))
	await answered()
	expect(held?.style.opacity).toBe("")
	expect(document.querySelectorAll("body > .uma-frame")).toHaveLength(0)
})

it("a run that ended turns grey, and the chart glides from its scale to the new one", async () => {
	document.body.innerHTML = `<div data-name="chart"><svg data-run-past class="text-gray-400"><g><path/><path/></g></svg></div>`
	const chart = el("chart") as HTMLElement
	const stop = settle(chart, { shift: 12, grow: 1.5 })
	expect(chart.style.transform).toBe("translateY(12px) scaleY(1.5)")
	expect(chart.querySelectorAll("svg")).toHaveLength(2)
	await answered()
	expect(pathOf(chart)).toEqual(["translateY(12px) scaleY(1.5)", "none"])
	stop()
	expect(chart.style.transform).toBe("")
	expect(chart.querySelectorAll("svg")).toHaveLength(1)
})
