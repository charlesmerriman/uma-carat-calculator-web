/** "All sparks" over a lineage: what was there slides to its new place, and the white sparks come out of their count (motion/max/allSparks.ts). */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { AllSparksSwitch, LineageCard } from "../components/collection/LineageCard"
import { setMotionMode } from "../services/motionStore"
import { resetLineageSparksForTests } from "../services/lineageSparksStore"
import type { Spark } from "../utils/veteranGameData"

let runs: Array<{ element: Element; from: Keyframe; duration: number; delay: number }> = []
let cancelled = 0

const spark = (id: number, name: string, kind: Spark["kind"]): Spark => ({ id, name, kind, stars: 2 })
const WHITES = Array.from({ length: 10 }, (_, at) => spark(10 + at, `White ${at + 1}`, "skill"))

/** The test page lays nothing out: a card is 100 tall shut and 300 open, and what is in its lower half goes down with it. */
beforeEach(() => {
	runs = []
	cancelled = 0
	Element.prototype.animate = function (keyframes, options) {
		const { duration, delay } = options as { duration: number; delay: number }
		runs.push({ element: this, from: (keyframes as Keyframe[])[0], duration, delay })
		return { cancel: () => { cancelled += 1 }, finished: Promise.resolve() } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const isOpen = document.querySelector("[data-white-count]") === null
		const isLow = this.closest("[data-kin]") !== null || this.querySelector("[data-kin]:first-child:last-child") !== null || this.id === "under"
		return new DOMRect(0, isLow && !this.matches("[data-lineage]") ? (isOpen ? 260 : 60) : 0, 100, 20)
	}
	Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 100 })
	resetLineageSparksForTests()
	setMotionMode("max")
})
afterEach(() => {
	for (const key of ["animate", "getBoundingClientRect"]) Reflect.deleteProperty(Element.prototype, key)
	Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth")
	localStorage.clear()
	act(() => setMotionMode("none"))
})

function Page() {
	return (
		<main>
			<AllSparksSwitch />
			<LineageCard uma={undefined} line="Parent" sparks={[spark(1, "Speed", "stat"), ...WHITES]} byGameId={{ umas: new Map() }} oshiIds={new Set()}
				grandparents={[{ position: 11, cardId: null, grade: null, saddles: null, sparks: [spark(2, "Power", "stat"), spark(3, "Focus", "skill")] }]} />
			<p id="under">Under it</p>
		</main>
	)
}
const press = () => fireEvent.click(screen.getByRole("button", { name: "All sparks" }))

describe("All sparks", () => {
	it("brings eight white sparks out one after another and the rest with the last", async () => {
		render(<Page />)
		await act(async () => { await import("../motion/max/allSparks") })
		press()
		// Not one of them is seen before its turn.
		const card = document.querySelector<HTMLElement>("[data-lineage]")!
		expect(card.dataset.unfolds).toBe("")
		const whites = () => runs.flatMap(({ element }) => (element.textContent?.startsWith("White") ? [element.textContent] : []))
		await waitFor(() => expect(whites()).toHaveLength(1))
		await waitFor(() => expect(whites()).toHaveLength(10), { timeout: 3000 })
		expect(whites().map((name) => parseInt(name.slice(6)))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
		expect(card.dataset.unfolds).toBeUndefined()
		// What was there stays: nothing plays on her own blue spark.
		expect(runs.some(({ element }) => element.textContent?.startsWith("Speed"))).toBe(false)
		// What is below the card makes room for it, once: a row in a box that moves goes along with the box.
		expect(runs.filter(({ from }) => from.transform === "translateY(-200px)").map(({ element }) => element.id || element.className)).toEqual(["border-t border-edge pt-2", "under"])
	})

	it("shuts in half the time, and a second press takes the first one's off", async () => {
		render(<Page />)
		await act(async () => { await import("../motion/max/allSparks") })
		press()
		await waitFor(() => expect(runs.length).toBeGreaterThan(0))
		const opened = runs.length
		runs = []
		cancelled = 0
		press()
		expect(cancelled).toBe(opened)
		await waitFor(() => expect(runs.length).toBeGreaterThan(0))
		expect(new Set(runs.map(({ duration }) => duration))).toEqual(new Set([120]))
		expect(screen.getByText("+ 10 white sparks")).toBeTruthy()
	})

	it.each(["none", "normal"] as const)("plays nothing on %s", async (mode) => {
		setMotionMode(mode)
		render(<Page />)
		press()
		expect(screen.getByText("White 10")).toBeTruthy()
		expect(runs).toEqual([])
	})
})
