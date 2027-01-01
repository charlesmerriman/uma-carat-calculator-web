/**
 * Foldouts (components/Fold.tsx, motion/fold.ts). The test DOM has no layout, so
 * each box's place is made up by how the page stands: the body 100 tall, what is
 * below it 100 lower while the body is in the page's flow.
 */
import { useState } from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Fold } from "../components/Fold"
import { loadFold } from "../components/foldCode"
import { fetchMotionCode } from "../motion/play"
import { setMotionMode } from "../services/motionStore"

interface Run { element: HTMLElement; keyframes: Keyframe[]; timing: KeyframeAnimationOptions; end: () => void }
let runs: Run[] = []
let frames = new Map<number, FrameRequestCallback>()
let asked = 0
const passFrames = (count = 3) => {
	for (let frame = 0; frame < count; frame++) {
		const due = [...frames.values()]
		frames.clear()
		for (const draw of due) draw(0)
	}
}

const box = (top: number, height: number) => ({ top, height, bottom: top + height, left: 0, right: 300, width: 300, x: 0, y: top }) as DOMRect
const isRoomMade = () => {
	const body = document.querySelector<HTMLElement>("#body")
	return body !== null && body.style.position !== "fixed" && !body.classList.contains("fold-shut")
}

beforeEach(async () => {
	runs = []
	frames = new Map()
	setMotionMode("normal")
	await fetchMotionCode(loadFold)
	vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => { frames.set(++asked, draw); return asked })
	vi.stubGlobal("cancelAnimationFrame", (id: number) => { frames.delete(id) })
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
		const extra = isRoomMade() ? 100 : 0
		if (this.id === "body") return box(50, 100)
		if (this.id === "below") return box(50 + extra, 40)
		return box(0, 90 + extra)
	})
	Element.prototype.animate = function (keyframes, timing) {
		let settle = { resolve: () => {}, reject: () => {} }
		const finished = new Promise<void>((resolve, reject) => { settle = { resolve, reject: () => reject(new Error("cancelled")) } })
		finished.catch(() => {})
		const run = { element: this as HTMLElement, keyframes: keyframes as Keyframe[], timing: timing as KeyframeAnimationOptions, progress: 0.5, end: () => { run.progress = 1; settle.resolve() } }
		runs.push(run)
		return { finished, cancel: settle.reject, effect: { getComputedTiming: () => ({ progress: run.progress }) } } as unknown as Animation
	}
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	localStorage.clear()
})

function Page({ isKept = false, hasMap = false }) {
	const [isOpen, setOpen] = useState(false)
	return (
		<div>
			<button onClick={() => setOpen(!isOpen)}>Comments</button>
			<Fold isOpen={isOpen} isKept={isKept} id="body"><p>First</p></Fold>
			<div id="below">{hasMap && <div id="course-map" />}</div>
		</div>
	)
}
const press = () => fireEvent.click(screen.getByText("Comments"))
const moved = (id: string) => runs.filter(({ element }) => element.id === id)
const finish = () => act(async () => { for (const run of runs) run.end() })

describe("a foldout", () => {
	it("is on the page at once, uncovered while what is below it slides down", async () => {
		render(<Page />)
		press()
		expect(screen.getByText("First")).toBeInTheDocument()
		// Held where the page was until the press has been answered.
		const below = document.querySelector<HTMLElement>("#below")!
		expect(below.style.translate).toBe("0 -100px")
		passFrames()
		expect(below.style.translate).toBe("")
		expect(moved("below")[0].keyframes[0].transform).toBe("translateY(-100px)")
		expect(moved("below")[0].timing.duration).toBe(240)
		// The body clears behind it, only once the worst of it is out of the way.
		expect(moved("body")[0].keyframes.map(({ opacity }) => opacity)).toEqual([0, 0, 1])
		await finish()
		passFrames(5)
		expect(document.querySelector<HTMLElement>("#body")!.getAttribute("style") ?? "").not.toMatch(/opacity|position|width/)
	})

	it("uncovers the body from under its head on Max alone", async () => {
		const { uncoverWith } = await import("../motion/fold")
		uncoverWith((await import("../motion/max/uncover")).uncover)
		render(<Page />)
		press(); passFrames()
		expect(moved("body")[0].keyframes[0].clipPath).toBeUndefined()
		press(); act(() => passFrames()); await finish()
		runs = []
		setMotionMode("max")
		press(); passFrames()
		expect(String(moved("body")[0].keyframes[0].clipPath)).toContain("100px")
	})

	it("is gone in the frame that answers the press, and what was below slides up in half the time", async () => {
		render(<Page />)
		press(); passFrames(); await finish()
		runs = []
		press()
		expect(screen.queryByText("First")).toBeNull()
		expect(moved("below")[0].keyframes.map(({ transform }) => transform)).toEqual(["translateY(100px)", "translateY(0px)"])
		expect(moved("below")[0].timing.duration).toBe(120)
		await finish()
		passFrames(5)
		expect(document.querySelector<HTMLElement>("#below")!.style.translate).toBe("")
	})

	it("stays until it has shut in a card with something below it, which would hang out of the card", async () => {
		render(<div style={{ backgroundColor: "white" }}><Page /></div>)
		press(); passFrames(); await finish()
		runs = []
		press()
		expect(screen.getByText("First")).toBeInTheDocument()
		expect(moved("below")[0].keyframes.map(({ transform }) => transform)).toEqual(["translateY(0px)", "translateY(-100px)"])
		await finish()
		expect(screen.queryByText("First")).toBeNull()
	})

	it("pressed again halfway, goes back from where it is", async () => {
		render(<Page />)
		press(); passFrames()
		runs = []
		press()
		expect(moved("below")[0].keyframes.map(({ transform }) => transform)).toEqual(["translateY(50px)", "translateY(0px)"])
		runs[0].end = () => {}
		runs = []
		press(); passFrames()
		expect(moved("below")[0].keyframes.map(({ transform }) => transform)).toEqual(["translateY(-75px)", "translateY(0px)"])
	})

	it("kept on the page when shut, is out of reach there", async () => {
		render(<Page isKept />)
		expect(document.querySelector("#body")).toHaveClass("fold-shut")
		expect(document.querySelector("#body")).toHaveAttribute("aria-hidden", "true")
		press()
		expect(document.querySelector("#body")).not.toHaveClass("fold-shut")
	})

	it("moves nothing that holds the course map", () => {
		render(<Page hasMap />)
		press(); passFrames()
		expect(runs).toEqual([])
		expect(document.querySelector<HTMLElement>("#below")!.style.translate).toBe("")
	})

	it("is simply there and gone under None", () => {
		setMotionMode("none")
		render(<Page />)
		press(); passFrames()
		expect(screen.getByText("First")).toBeInTheDocument()
		press()
		expect(screen.queryByText("First")).toBeNull()
		expect(runs).toEqual([])
	})
})
