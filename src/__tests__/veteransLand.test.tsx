/**
 * When the Collection's veterans and counts move (motion/library/): for an import and a
 * deleted one, once the import's panel is gone, and never for somebody typing.
 */
import { act, render, waitFor } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCounts } from "../motion/library/countsLand"
import { LandingVeterans } from "../motion/library/LandingVeterans"
import { setMotionMode } from "../services/motionStore"

let runs: Array<{ element: Element; keyframes: Keyframe[]; delay: number }> = []
/** How far down the import's panel pushes the list. */
let panel = 0

/** The test page lays nothing out: every tile is 100 tall, one under another, under the panel. */
beforeEach(() => {
	runs = []
	panel = 0
	Element.prototype.animate = function (keyframes, options) {
		runs.push({ element: this, keyframes: keyframes as Keyframe[], delay: (options as KeyframeAnimationOptions).delay ?? 0 })
		return { cancel: () => {}, finished: Promise.resolve() } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const at = this.tagName === "LI" ? [...(this.parentElement?.children ?? [])].indexOf(this) * 100 : 0
		return new DOMRect(0, panel + at, 100, 100)
	}
	Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 100 })
	setMotionMode("normal")
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth")
	localStorage.clear()
	act(() => setMotionMode("none"))
})

function List({ ids, isImporting = false, wasEmpty = false }: { ids: string[]; isImporting?: boolean; wasEmpty?: boolean }) {
	const ref = useRef<HTMLUListElement>(null)
	const wasEmptyRef = useRef(wasEmpty)
	return (
		<LandingVeterans veterans={ids.join()} list={ref} isImporting={isImporting} wasEmptyRef={wasEmptyRef}>
			<ul ref={ref}>{ids.map((id) => <li key={id}><button id={id}>{id}</button></li>)}</ul>
		</LandingVeterans>
	)
}
const moved = () => runs.map(({ element, keyframes, delay }) => `${element.textContent} ${keyframes[0].transform}${delay ? ` after ${delay}` : ""}`)

async function open(list = <List ids={["A", "B", "C"]} />) {
	const page = render(list)
	await act(async () => { await import("../motion/library/veteransLand") })
	return page
}

describe("the veterans' list", () => {
	it("closes the gap of one deleted", async () => {
		const { rerender } = await open()
		rerender(<List ids={["A", "C"]} />)
		expect(moved()).toEqual(["C translate(0px, 100px)"])
	})

	it("waits for the import's panel to close, then makes room for the new ones", async () => {
		const { rerender } = await open(<List ids={["A", "B"]} isImporting />)
		panel = 500
		rerender(<List ids={["New", "Newer", "A", "B"]} isImporting />)
		expect(runs).toEqual([])
		// The panel goes, and the page moves up with it.
		panel = 0
		rerender(<List ids={["New", "Newer", "A", "B"]} />)
		expect(moved()).toEqual(["New translateY(6px)", "Newer translateY(6px) after 40", "A translate(0px, -200px)", "B translate(0px, -200px)"])
	})

	it("brings eight of a first import in, and the rest are there", async () => {
		await open()
		runs = []
		const ids = ["A", "B", "C", "D", "E", "F", "G"]
		const { rerender } = render(<List ids={ids} isImporting wasEmpty />)
		expect(runs).toEqual([])
		rerender(<List ids={ids} wasEmpty />)
		// As many as the window holds.
		expect(runs.length).toBe(ids.length)
		rerender(<List ids={ids} isImporting wasEmpty />)
		rerender(<List ids={ids} wasEmpty />)
		expect(runs.length).toBe(ids.length)
	})

	it("plays nothing on None", async () => {
		setMotionMode("none")
		const { rerender } = await open()
		rerender(<List ids={["A", "C"]} />)
		expect(runs).toEqual([])
	})
})

describe("the counts over the tabs", () => {
	it("roll one after another, and one out of sight behind the panel once it is gone", async () => {
		const root = document.createElement("div")
		root.innerHTML = "<span data-figure>7</span><span data-figure>40</span><span data-figure>90</span>"
		document.body.append(root)
		const figures = [...root.querySelectorAll<HTMLElement>("[data-figure]")]
		const rolling = () => figures.map((figure) => "rolling" in figure.dataset)
		const counts = createCounts(root)
		counts.follow(false)
		expect(rolling()).toEqual([false, false, false])
		panel = -400
		for (const figure of figures.slice(0, 2)) if (figure.firstChild) figure.firstChild.nodeValue = "50"
		counts.follow(true)
		expect(rolling()).toEqual([false, false, false])
		panel = 0
		counts.follow(false)
		expect(rolling()).toEqual([true, true, false])
		await waitFor(() => expect(runs.length).toBeGreaterThan(0))
		counts.stop()
		expect(rolling()).toEqual([false, false, false])
		root.remove()
	})
})
