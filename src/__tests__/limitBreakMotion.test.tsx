/**
 * When a support card's numbers roll (motion/library/limitBreak.ts): for a limit
 * break or a step pressed, and never under the slider.
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { MemoryRouter } from "react-router-dom"
import { CardEffects } from "../components/encyclopedia/CardEffects"
import { setMotionMode, type MotionMode } from "../services/motionStore"
import type { CardEffect } from "../types/encyclopedia"

let runs: Array<{ element: Element; keyframes: Keyframe[]; end: () => void }> = []

beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let end = () => {}
		const finished = new Promise<void>((resolve) => { end = resolve })
		runs.push({ element: this, keyframes: keyframes as Keyframe[], end })
		return { cancel: () => {}, finished, effect: { getComputedTiming: () => ({ progress: 0.5 }) } } as unknown as Animation
	}
	// Everything is on screen, at a place of its own.
	Element.prototype.getBoundingClientRect = function () {
		return new DOMRect([...(this.parentElement?.children ?? [])].indexOf(this) * 40, 0, 40, 20)
	}
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	localStorage.clear()
	act(() => setMotionMode("none"))
})

const CAPS = [30, 35, 40, 45, 50]
const upTo50 = (value: (level: number) => number | null) => Array.from({ length: 50 }, (_, index) => value(index + 1))
const EFFECTS = [
	{ type: 1, name: "Friendship Bonus", help: "", format: "percent", unlock: 1, values: upTo50((level) => Math.floor(level / 2)) },
	{ type: 2, name: "Hint Levels", help: "", format: "number", unlock: 35, values: upTo50((level) => (level < 35 ? null : 1)) },
	{ type: 3, name: "Race Bonus", help: "", format: "percent", unlock: 1, values: upTo50(() => 5) },
] as unknown as CardEffect[]

async function open(mode: MotionMode, limitBreak = 0) {
	setMotionMode(mode)
	const page = (owned: number) => <MemoryRouter><CardEffects effects={EFFECTS} caps={CAPS} unique={null} limitBreak={owned} /></MemoryRouter>
	const { rerender } = render(page(limitBreak))
	await act(async () => { await import("../motion/library/limitBreak") })
	return { own: (owned: number) => rerender(page(owned)) }
}
/** Everything sets off in the frame after the one that answers. */
const answered = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
const pick = (word: string) => fireEvent.click(screen.getByRole("button", { name: word }))
const played = (className: string) => runs.filter(({ element }) => element.className === className)
const rolled = () => [...document.querySelectorAll("[data-rolling]")].map((figure) => figure.firstChild?.nodeValue)

describe("a limit break picked", () => {
	it("rolls the numbers that changed, slides the pick and the knob, and bounces what unlocked", async () => {
		await open("normal")
		expect(runs).toEqual([])
		pick("1")
		// The frame that answers: the old ones stand still over the new.
		expect(runs).toEqual([])
		expect(rolled()).toEqual(["35", "17%"])
		// The switch's own mark is there as soon as it hears of the change (motion/marks.ts).
		await act(async () => {})
		expect(document.querySelectorAll(".mark, .level-slide, [data-unlocks]")).toHaveLength(3)
		await answered()
		expect(document.querySelector("[data-unlocks]")).toBeNull()
		expect(played("mark")[0].keyframes.map(({ transform }) => transform)).toEqual(["translateX(-40px) scaleX(1)", "none"])
		expect(played("level-slide__knob")).toHaveLength(1)
		expect(runs.filter(({ keyframes }) => keyframes[0]?.transform === "scale(0.4)").map(({ element }) => element.textContent)).toEqual(["1"])

		await act(async () => runs.forEach(({ end }) => end()))
		expect(document.querySelector(".mark, .level-slide")).toBeNull()
		// The same one again changes nothing, and leaves nothing to play for the slider after it.
		runs = []
		pick("1")
		fireEvent.change(screen.getByRole("slider"), { target: { value: "50" } })
		await answered()
		expect(runs).toEqual([])
	})

	it("sets off from where the pick is showing when it is cut off", async () => {
		await open("normal")
		pick("MLB")
		await answered()
		pick("0")
		await answered()
		expect(played("mark")[1].keyframes.map(({ transform }) => transform)).toEqual(["translateX(80px) scaleX(1)", "none"])
		expect(document.querySelectorAll(".mark")).toHaveLength(1)
	})

	it("rolls for a step, and lands at once when the slider is dragged", async () => {
		await open("normal")
		fireEvent.click(screen.getByRole("button", { name: "5 levels up" }))
		expect(rolled()).toHaveLength(2)
		runs = []
		fireEvent.change(screen.getByRole("slider"), { target: { value: "44" } })
		expect(rolled()).toEqual([])
		expect(document.querySelector(".level-slide")).toBeNull()
		await answered()
		expect(runs).toEqual([])
	})

	it("plays nothing when the level follows the Collection as it loads", async () => {
		const { own } = await open("normal")
		own(4)
		expect(screen.getByRole("slider")).toHaveValue("50")
		await answered()
		expect(runs).toEqual([])
	})

	it("is there at once on None", async () => {
		await open("none")
		pick("MLB")
		await answered()
		expect(runs).toEqual([])
	})
})
