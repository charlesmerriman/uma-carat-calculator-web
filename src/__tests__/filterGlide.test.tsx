/**
 * When the Encyclopedia's and the Collection's tiles slide (motion/library/):
 * for a filter or a sort, on Full, and never for a letter typed.
 */
import { act, render, screen, waitFor } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { GlidingList } from "../motion/library/GlidingList"
import { setMotionMode } from "../services/motionStore"

let runs: Array<{ element: Element; keyframes: Keyframe[] }> = []
let measured = 0

/** The test page lays nothing out: every tile is 100 tall, one under another, in the order it is drawn. */
beforeEach(() => {
	runs = []
	measured = 0
	Element.prototype.animate = function (keyframes) {
		runs.push({ element: this, keyframes: keyframes as Keyframe[] })
		return { cancel: () => {}, finished: Promise.resolve() } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		measured += 1
		return new DOMRect(0, [...(this.parentElement?.children ?? [])].indexOf(this) * 100, 100, 100)
	}
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	localStorage.clear()
	act(() => setMotionMode("some"))
})

function List({ on, tiles }: { on: string; tiles: string[] }) {
	const ref = useRef<HTMLUListElement>(null)
	return (
		<GlidingList on={on} list={ref}>
			<ul ref={ref}>
				{tiles.map((tile) => (tile.length > 1 ? <li key={tile} role="presentation">{tile}</li> : <li key={tile}>{tile}</li>))}
			</ul>
		</GlidingList>
	)
}
const moved = () => runs.map(({ element, keyframes }) => `${element.textContent} ${keyframes[0].transform}`)
/** How a tile looks before it sets off. */
const waits = () => screen.getAllByRole("listitem").map(({ textContent, style }) => `${textContent} ${style.translate || "in place"}`)
const nextFrame = () => act(() => new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()) }))

async function open(mode: "none" | "some" | "full", tiles = ["A", "B", "C"]) {
	setMotionMode(mode)
	const page = render(<List on="all" tiles={tiles} />)
	await act(async () => { await import("../motion/library/filterGlide") })
	return page
}

describe("a list's tiles", () => {
	it("slide from where they were for a filter, and a new one comes up in its place", async () => {
		const { rerender } = await open("full")
		expect(runs).toEqual([])
		rerender(<List on="dirt" tiles={["heading", "C", "A", "D"]} />)
		// B is gone, D is new, and the new heading is in place at once.
		await waitFor(() => expect(moved()).toEqual(["D scale(0.85)", "C translate(0px, 100px)", "A translate(0px, -200px)"]))
	})

	it("wait where they were in the frame that answers, and set off in the next", async () => {
		const { rerender } = await open("full")
		rerender(<List on="dirt" tiles={["C", "A", "D"]} />)
		await nextFrame()
		expect(waits()).toEqual(["C 0px 200px", "A 0px -100px", "D in place"])
		// Only the new one is on its way at once.
		expect(moved()).toEqual(["D scale(0.85)"])
		await waitFor(() => expect(runs).toHaveLength(3))
		expect(waits()).toEqual(["C in place", "A in place", "D in place"])
	})

	it("are laid out at once for a filter, and inside the frame for a sort", async () => {
		const { rerender } = await open("full")
		measured = 0
		rerender(<List on="name" tiles={["C", "B", "A"]} />)
		const before = measured
		await nextFrame()
		expect(measured).toBeGreaterThan(before)
		await waitFor(() => expect(runs).toHaveLength(2))
		rerender(<List on="dirt" tiles={["A", "C"]} />)
		expect(waits()).toEqual(["A 0px 200px", "C 0px -100px"])
	})

	it("set off from where the first of two changes showed them, when no frame was drawn between", async () => {
		const { rerender } = await open("full")
		rerender(<List on="dirt" tiles={["C", "A"]} />)
		rerender(<List on="turf" tiles={["A", "C"]} />)
		await waitFor(() => expect(runs.length).toBeGreaterThan(0))
		await nextFrame()
		// The test page has no `translate`: it says where the first change put them.
		expect(moved().slice(-2)).toEqual(["A translate(0px, 100px)", "C translate(0px, -100px)"])
		expect(waits()).toEqual(["A in place", "C in place"])
	})

	it("are measured only near the window, and one that leaves it for far down the list doesn't travel", async () => {
		const many = Array.from({ length: 400 }, (_, place) => String.fromCodePoint(0x4e00 + place))
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(100)
		const { rerender } = await open("full", many)
		measured = 0
		rerender(<List on="dirt" tiles={[...many].reverse()} />)
		await waitFor(() => expect(runs.length).toBeGreaterThan(0))
		expect(measured).toBeLessThan(100)
		const inTheWindow = Math.ceil(window.innerHeight / 100)
		expect(moved()).toEqual([...many].reverse().slice(0, inTheWindow).map((tile) => `${tile} translate(0px, 25px)`))
		vi.restoreAllMocks()
	})

	it("stay put for a letter typed", async () => {
		const { rerender } = await open("full")
		rerender(<List on="all" tiles={["C"]} />)
		expect(runs).toEqual([])
	})

	it.each(["none", "some"] as const)("never slide on %s", async (mode) => {
		const { rerender } = await open(mode)
		rerender(<List on="dirt" tiles={["C", "A"]} />)
		expect(runs).toEqual([])
	})
})
