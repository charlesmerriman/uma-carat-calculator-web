/**
 * When the Encyclopedia's and the Collection's tiles slide (motion/library/):
 * for a filter or a sort, on Full, and never for a letter typed.
 */
import { act, render, waitFor } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { GlidingList } from "../motion/library/GlidingList"
import { setMotionMode } from "../services/motionStore"

let runs: Array<{ element: Element; keyframes: Keyframe[] }> = []

/** The test page lays nothing out: every tile is 100 tall, one under another, in the order it is drawn. */
beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		runs.push({ element: this, keyframes: keyframes as Keyframe[] })
		return { cancel: () => {}, finished: Promise.resolve() } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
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

async function open(mode: "none" | "some" | "full") {
	setMotionMode(mode)
	const page = render(<List on="all" tiles={["A", "B", "C"]} />)
	await act(async () => { await import("../motion/library/filterGlide") })
	return page
}

describe("a list's tiles", () => {
	it("slide from where they were for a filter, and a new one comes up in its place", async () => {
		const { rerender } = await open("full")
		expect(runs).toEqual([])
		rerender(<List on="dirt" tiles={["heading", "C", "A", "D"]} />)
		// B is gone, D is new, and the new heading is in place at once.
		await waitFor(() => expect(moved()).toEqual(["C translate(0px, 100px)", "A translate(0px, -200px)", "D scale(0.85)"]))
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
