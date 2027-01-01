/** Another parent's affinity (motion/pvp/affinityStamp.ts): the number rolls for a pick alone, and only a better mark is stamped. */
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { AffinityLine } from "../components/parents/AffinityFigure"
import { setMotionMode, type MotionMode } from "../services/motionStore"

beforeEach(() => {
	Element.prototype.animate = () => ({ cancel() {}, finished: new Promise(() => {}) }) as unknown as Animation
	Element.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 20, 20)
})
afterEach(() => {
	cleanup()
	// `animate` stays: a roll's own frame can still be on its way when a test is over.
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
})

const CLASSES = { affinity: "line", mark: "mark", up: "up", down: "down" }
const line = (pair: string, total: number, band: number) => (
	<AffinityLine key="trainee" pair={pair} classes={CLASSES} affinity={{ total, complete: true, band, firm: true, parts: [] }} />
)
async function open(mode: MotionMode) {
	setMotionMode(mode)
	const { rerender } = render(line("a", 90, 2))
	await act(async () => { await import("../motion/pvp/affinityStamp") })
	return rerender
}
const rolls = () => document.querySelector("b[data-rolling]") !== null
const old = () => document.querySelector<HTMLElement>(".stamp-was")

describe("An affinity", () => {
	it("rolls for another parent, with a better mark stamped over the old one", async () => {
		const show = await open("normal")
		show(line("b", 160, 3))
		expect(rolls()).toBe(true)
		expect([old()?.textContent, old()?.dataset.band]).toEqual(["○", "2"])
		expect(document.querySelectorAll(".stamp-ring")).toHaveLength(1)
	})

	it("only rolls for a mark that is no better", async () => {
		const show = await open("normal")
		show(line("b", 40, 1))
		expect(rolls()).toBe(true)
		expect(old()).toBeNull()
	})

	it("lands for the next parent before it is down", async () => {
		const show = await open("normal")
		show(line("b", 160, 3))
		show(line("c", 170, 3))
		expect(old()).toBeNull()
		expect(document.querySelector(".stamp-now")).toBeNull()
	})

	it("says what it says when only its records came in, and on None", async () => {
		const show = await open("normal")
		show(line("a", 160, 3))
		expect([rolls(), old()]).toEqual([false, null])
		cleanup()
		const plain = await open("none")
		plain(line("b", 160, 3))
		expect([rolls(), old()]).toEqual([false, null])
	})
})
