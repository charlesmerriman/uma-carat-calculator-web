/** When a finished day pays out (motion/pvp/dayPays.ts): once, when its total is in view, and only for the day just finished. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PvpRun } from "../types/pvpRun"

let dayDrawn: typeof import("../motion/pvp/dayPays").dayDrawn
/** Whether the day's total is on the screen. */
let isInView = false
const FIRST_MS = 700
const PAID_MS = 2000

const ticket = (day: number, number = 4) => ({ kind: "cm", event: 24, stage: "day", day, ticket: number }) as unknown as PvpRun

const page = document.createElement("div")
function draw({ day = 1, paid }: { day?: number; paid: number[] | null }) {
	page.innerHTML = `<section data-day="${day}"><header>${paid ? `<div data-day-pay=""><span data-figure="">${paid.reduce((sum, one) => sum + one, 0)} carats</span></div>` : ""}</header>
		${(paid ?? [10]).map((one) => `<span data-pay="${one}">${one} carats</span>`).join("")}</section>`
}
const total = () => page.querySelector<HTMLElement>("[data-day-pay]")!
const chips = () => [...page.querySelectorAll(".day-chip")].map((chip) => chip.textContent)

beforeEach(async () => {
	vi.resetModules()
	;({ dayDrawn } = await import("../motion/pvp/dayPays"))
	isInView = false
	document.body.append(page)
	vi.useFakeTimers()
	Element.prototype.animate = (() => ({ cancel: () => {}, finished: Promise.resolve() })) as unknown as Element["animate"]
	Element.prototype.getBoundingClientRect = () => new DOMRect(10, 200, 90, 20)
	Range.prototype.getBoundingClientRect = () => new DOMRect(10, 300, 90, 20)
	document.elementFromPoint = () => (isInView ? total() : document.body)
})
afterEach(() => {
	document.body.replaceChildren()
	vi.useRealTimers()
	for (const key of ["animate", "getBoundingClientRect"]) Reflect.deleteProperty(Element.prototype, key)
	Reflect.deleteProperty(Range.prototype, "getBoundingClientRect")
	Reflect.deleteProperty(document, "elementFromPoint")
})

function finish(day = 1) {
	draw({ day, paid: null })
	dayDrawn(page)
	draw({ day, paid: [50, 40, 30, 10] })
	dayDrawn(page, ticket(day))
}

describe("A finished day", () => {
	it("waits for its total to be in view, then sends every ticket's carats up into it", async () => {
		finish()
		expect(total().style.opacity).toBe("0")
		await vi.advanceTimersByTimeAsync(FIRST_MS)
		expect(chips()).toEqual([])
		isInView = true
		dispatchEvent(new Event("scroll"))
		vi.advanceTimersByTime(20)
		expect(chips()).toEqual(["50 carats", "40 carats", "30 carats", "10 carats"])
		await vi.advanceTimersByTimeAsync(PAID_MS)
		expect(chips()).toEqual([])
		expect(total().style.opacity).toBe("")
		expect(page.querySelector(".day-sum")).toBeNull()
	})

	it("shows its total at once at any press, waiting or on its way", async () => {
		finish()
		dispatchEvent(new MouseEvent("click"))
		expect(total().style.opacity).toBe("")
		finish(2)
		isInView = true
		vi.advanceTimersByTime(FIRST_MS)
		expect(chips()).toHaveLength(4)
		dispatchEvent(new MouseEvent("click"))
		expect([chips().length, total().style.opacity]).toEqual([0, ""])
	})

	it("pays once: not for a race put right, a day opened later, or several tickets at a time", () => {
		finish()
		dispatchEvent(new MouseEvent("click"))
		finish()
		expect(total().style.opacity).toBe("")
		draw({ day: 3, paid: [10, 10, 10, 10] })
		dayDrawn(page)
		expect(total().style.opacity).toBe("")
		draw({ day: 4, paid: null })
		dayDrawn(page)
		draw({ day: 4, paid: [10, 10, 10, 10] })
		dayDrawn(page, null)
		expect(total().style.opacity).toBe("")
	})

	it("ends at another day's tab", () => {
		finish()
		const held = total()
		draw({ day: 2, paid: null })
		dayDrawn(page)
		expect(held.style.opacity).toBe("")
		isInView = true
		expect(() => vi.advanceTimersByTime(FIRST_MS)).not.toThrow()
		expect(chips()).toEqual([])
	})
})
