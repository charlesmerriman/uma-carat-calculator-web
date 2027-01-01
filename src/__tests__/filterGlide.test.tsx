/**
 * When the Encyclopedia's and the Collection's tiles slide (motion/library/):
 * for a filter or a sort, and never for a letter typed.
 */
import { act, render, screen, waitFor } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { GlidingList } from "../motion/library/GlidingList"
import { setMotionMode, type MotionMode } from "../services/motionStore"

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
	act(() => setMotionMode("none"))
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

async function open(mode: MotionMode, tiles = ["A", "B", "C"]) {
	setMotionMode(mode)
	const page = render(<List on="all" tiles={tiles} />)
	await act(async () => { await import("../motion/library/filterGlide") })
	return page
}

describe("a list's tiles", () => {
	it("slide from where they were for a filter, and a new one comes up in its place", async () => {
		const { rerender } = await open("normal")
		expect(runs).toEqual([])
		rerender(<List on="dirt" tiles={["heading", "C", "A", "D"]} />)
		// B is gone, D is new, and the new heading is in place at once.
		await waitFor(() => expect(moved()).toEqual(["C translate(0px, 100px)", "A translate(0px, -200px)", "D scale(0.85)"]))
	})

	it("wait where they were in the frame that answers a sort, and set off in the next", async () => {
		const { rerender } = await open("normal")
		rerender(<List on="name" tiles={["C", "A", "B"]} />)
		await nextFrame()
		expect(waits()).toEqual(["C 0px 200px", "A 0px -100px", "B 0px -100px"])
		expect(runs).toEqual([])
		await waitFor(() => expect(runs).toHaveLength(3))
		expect(waits()).toEqual(["C in place", "A in place", "B in place"])
	})

	it("set off at once for a filter", async () => {
		const { rerender } = await open("normal")
		rerender(<List on="dirt" tiles={["C", "A", "D"]} />)
		expect(moved()).toEqual(["C translate(0px, 200px)", "A translate(0px, -100px)", "D scale(0.85)"])
	})

	it("as rows across the page have a colour behind them on the way, and a new one comes from a little lower", async () => {
		setMotionMode("normal")
		const Rows = ({ on, rows }: { on: string; rows: string[] }) => {
			const ref = useRef<HTMLUListElement>(null)
			return <GlidingList on={on} list={ref} of="rows"><ul ref={ref}>{rows.map((row) => <li key={row}>{row}</li>)}</ul></GlidingList>
		}
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(100)
		const { rerender } = render(<Rows on="all" rows={["A", "B", "C"]} />)
		await act(async () => { await import("../motion/library/filterGlide") })
		rerender(<Rows on="dirt" rows={["C", "A", "D"]} />)
		await waitFor(() => expect(runs).toHaveLength(3))
		expect(moved()).toEqual(["C translate(0px, 200px)", "A translate(0px, -100px)", "D translateY(25px)"])
		await waitFor(() => expect(document.querySelector("[data-passes]")).toBeNull())
		vi.restoreAllMocks()
	})

	it("set off from where the first of two sorts showed them, when no frame was drawn between", async () => {
		const { rerender } = await open("normal")
		rerender(<List on="name" tiles={["C", "A", "B"]} />)
		rerender(<List on="newest" tiles={["A", "C", "B"]} />)
		// The first sort's three are called off in the frame they would have started in.
		await waitFor(() => expect(runs).toHaveLength(5))
		// The test page has no `translate`: it says where the first change put them.
		expect(moved().slice(-2)).toEqual(["A translate(0px, 100px)", "C translate(0px, -100px)"])
		expect(waits()).toEqual(["A in place", "C in place", "B in place"])
	})

	it("are measured only near the window, and one that leaves it for far down the list doesn't travel", async () => {
		const many = Array.from({ length: 400 }, (_, place) => String.fromCodePoint(0x4e00 + place))
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(100)
		const { rerender } = await open("normal", many)
		measured = 0
		rerender(<List on="dirt" tiles={[...many].reverse()} />)
		await waitFor(() => expect(runs.length).toBeGreaterThan(0))
		expect(measured).toBeLessThan(100)
		const inTheWindow = Math.ceil(window.innerHeight / 100)
		expect(moved()).toEqual([...many].reverse().slice(0, inTheWindow).map((tile) => `${tile} translate(0px, 25px)`))
		vi.restoreAllMocks()
	})

	it("stay put for a letter typed", async () => {
		const { rerender } = await open("normal")
		rerender(<List on="all" tiles={["C"]} />)
		expect(runs).toEqual([])
	})

	it("never slide on None", async () => {
		const { rerender } = await open("none")
		rerender(<List on="dirt" tiles={["C", "A"]} />)
		expect(runs).toEqual([])
	})
})
