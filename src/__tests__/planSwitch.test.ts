/**
 * Another plan opening (motion/planner/planSwitch.ts, planTab.ts): a banner both
 * plans have goes from its old place to its new one, the rest leave and arrive,
 * and nothing of it is left on the page.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { beforeSwitch } from "../motion/planner/planSwitch"
import { beforeOpen } from "../motion/planner/planTab"
import { landRow } from "../motion/planner/rowsMove"

let runs: Array<{ element: Element; keyframes: Keyframe[]; cancelled: boolean; end: () => void }> = []
let boxes: Record<string, number> = {}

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
		return name.startsWith("tab") ? new DOMRect(boxes[name], 0, 80, 40) : new DOMRect(0, boxes[name] ?? 0, 1000, 60)
	}
	Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 80 })
})
afterEach(() => {
	landRow()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth")
	document.body.innerHTML = ""
})

const row = (plan: number, banner: string) => `<div data-plan-key="${banner}" data-name="${plan}${banner}"><div data-plan-row></div></div>`
const draw = (rows: string) => {
	document.body.innerHTML = `<button class="add-banner-button" data-name="buttons"></button><section><div data-name="sheet"><div data-plan-rows data-name="list">${rows}</div></div></section>`
}
const el = (name: string) => document.querySelector<HTMLElement>(`[data-name="${name}"]`)
const list = () => document.querySelector<HTMLElement>("[data-plan-rows]")
const answered = () => new Promise((resolve) => setTimeout(resolve, 60))
const pathOf = (element: Element | null) => runs.find((run) => run.element === element)?.keyframes.map(({ transform }) => transform)

/** Plan 1 has A and B, plan 2 has new and A. */
function open() {
	boxes = { list: 100, "1A": 100, "1B": 160, buttons: 40 }
	draw(row(1, "A") + row(1, "B"))
	const play = beforeSwitch()
	const now = list() as HTMLElement
	now.innerHTML = row(2, "new") + row(2, "A")
	boxes = { ...boxes, "2new": 100, "2A": 160 }
	play()
}

describe("another plan opens", () => {
	it("lets the old rows stand where they were until the new ones take over", async () => {
		open()
		expect(list()?.querySelector("[data-behind]")).not.toBeNull()
		expect(el("1A")?.style.top).toBe("0px")
		expect(el("1B")?.style.top).toBe("60px")
		// Nothing moves in the frame that answers.
		expect(pathOf(el("1B"))).toBeUndefined()

		await answered()
		expect(pathOf(el("1B"))).toEqual(["none", "translateX(-60px)"])
		expect(list()?.querySelector("[data-behind]")).toBeNull()
		expect(el("1A")).toBeNull()
		expect(pathOf(el("2A"))).toEqual(["translateY(-60px)", "none"])
		expect(pathOf(el("2new"))).toEqual(["translateX(60px)", "none"])
	})

	it("is over at the next press or the next change", async () => {
		open()
		landRow()
		await answered()
		expect(pathOf(el("2A"))).toBeUndefined()
		expect(document.querySelector("[data-behind], .plan-left")).toBeNull()

		open()
		await answered()
		document.dispatchEvent(new Event("pointerdown"))
		expect(runs.filter(({ element }) => list()?.contains(element)).every(({ cancelled }) => cancelled)).toBe(true)
		expect(document.querySelector(".plan-left")).toBeNull()
	})
})

it("slides the line over the open plan's tab, and takes it away", async () => {
	const tabs = (opened: number) => [1, 2].map((plan) => `<button data-name="tab${plan}" ${plan === opened ? `aria-current="true"` : ""}></button>`).join("")
	boxes = { tab1: 100, tab2: 200 }
	document.body.innerHTML = `<nav>${tabs(1)}</nav>`
	const nav = document.querySelector("nav") as HTMLElement
	const play = beforeOpen(nav)
	nav.innerHTML = tabs(2)
	play()
	const line = nav.querySelector<HTMLElement>("span")
	expect(line?.style.transform).toBe("translateX(-100px) scaleX(1)")
	await answered()
	runs.at(-1)?.end()
	await answered()
	expect(nav.querySelector("span")).toBeNull()
})
