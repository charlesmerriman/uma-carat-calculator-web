/**
 * Three answers on the planner that are not a number turning in a row: a copy in
 * hand that moves the odds along, a panel's own figures, and the box a simulated
 * run ended in. The test DOM lays nothing out, so what is in the window is said by hand.
 */
import { useRef, useState } from "react"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Figure } from "../components/Figure"
import { createPlanRipple } from "../components/carat-calculator/planRipple"
import { oddsShift } from "../motion/planner/oddsShift"
import { ringAnswer } from "../motion/planner/simAnswer"
import { useRollingFigures } from "../motion/useRollingFigures"
import { setMotionMode } from "../services/motionStore"

interface Run { element: HTMLElement; keyframes: Keyframe[]; progress: number; cancelled: boolean; end: () => void }
let runs: Run[] = []
let frames: FrameRequestCallback[] = []
let watchers: Array<{ targets: Set<Element>; tell: (isIntersecting: boolean) => void }> = []
const passFrames = () => {
	for (let frame = 0; frame < 4; frame++) frames.splice(0).forEach((draw) => draw(0))
}
/** Everything observed comes into the window. */
const comeIn = () => watchers.forEach(({ tell }) => tell(true))

// For the whole file: a panel being taken away may look for it once more.
globalThis.IntersectionObserver = class {
	targets = new Set<Element>()
	constructor(callback: IntersectionObserverCallback) {
		watchers.push({
			targets: this.targets,
			tell: (isIntersecting) => callback([...this.targets].map((target) => ({ target, isIntersecting }) as unknown as IntersectionObserverEntry), this as unknown as IntersectionObserver),
		})
	}
	observe(target: Element) { this.targets.add(target) }
	unobserve(target: Element) { this.targets.delete(target) }
	disconnect() { this.targets.clear() }
} as unknown as typeof IntersectionObserver

beforeEach(() => {
	setMotionMode("normal")
	runs = []
	frames = []
	watchers = []
	vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => frames.push(draw))
	vi.stubGlobal("cancelAnimationFrame", () => {})
	Element.prototype.animate = function (keyframes) {
		let settle: { resolve: () => void; reject: (reason: Error) => void }
		const finished = new Promise<void>((resolve, reject) => { settle = { resolve, reject } })
		finished.catch(() => {})
		const run: Run = { element: this as HTMLElement, keyframes: keyframes as Keyframe[], progress: 0, cancelled: false, end: () => settle.resolve() }
		runs.push(run)
		return { finished, cancel: () => { run.cancelled = true; settle.reject(new Error("cancelled")) }, effect: { getComputedTiming: () => ({ progress: run.progress }) } } as unknown as Animation
	}
})
afterEach(() => {
	setMotionMode("normal")
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	document.body.replaceChildren()
})

const NONE_OWNED = ["47.1%", "35.6%", "13.3%", "3.3%", "0.6%", "0.1%"]
const ONE_OWNED = ["–", "47.1%", "35.6%", "13.3%", "3.3%", "0.7%"]
const TWO_OWNED = ["–", "–", "47.1%", "35.6%", "13.3%", "4.0%"]
const THREE_OWNED = ["–", "–", "–", "47.1%", "35.6%", "17.3%"]

describe("whether the odds moved along", () => {
	it("knows a copy more, a copy fewer, and several at once", () => {
		expect(oddsShift(NONE_OWNED, ONE_OWNED)).toBe(1)
		expect(oddsShift(ONE_OWNED, NONE_OWNED)).toBe(-1)
		expect(oddsShift(NONE_OWNED, THREE_OWNED)).toBe(3)
		expect(oddsShift(THREE_OWNED, ONE_OWNED)).toBe(-2)
	})

	it("says no for more pulls, for nothing new, and for another strip", () => {
		expect(oddsShift(NONE_OWNED, ["43.7%", "36.3%", "14.9%", "4.0%", "0.9%", "0.2%"])).toBe(0)
		expect(oddsShift(ONE_OWNED, ONE_OWNED)).toBe(0)
		expect(oddsShift([], NONE_OWNED)).toBe(0)
	})
})

describe("a copy in hand moves the odds along", () => {
	let ripple: ReturnType<typeof createPlanRipple>
	const makeRow = (odds: string[]) => {
		const row = document.createElement("div")
		row.dataset.planRow = ""
		row.innerHTML = `<div data-odds="">${odds.map((text) => `<div><div class="mlb-value" data-figure="">${text}<span data-odds-joins=""></span></div></div>`).join("")}</div>`
		document.body.append(row)
		const cells = [...row.querySelectorAll<HTMLElement>("[data-odds] > div")]
		cells.forEach((cell, index) => { cell.getBoundingClientRect = () => new DOMRect(index * 50, 0, 50, 40) })
		ripple = createPlanRipple()
		comeIn()
		return [...row.querySelectorAll<HTMLElement>(".mlb-value")]
	}
	const say = (figures: HTMLElement[], odds: string[]) => {
		figures.forEach((figure, index) => { figure.firstChild!.nodeValue = odds[index] })
		ripple.changed()
	}
	const pathOf = (figure: HTMLElement) => runs.filter(({ element }) => element === figure).at(-1)?.keyframes[0].transform
	const joining = (figures: HTMLElement[]) => [...figures[5].querySelector("[data-odds-joins]")!.children]
	afterEach(() => ripple.stop())

	/** What a box says to somebody looking at it. */
	const saysAt = (figure: HTMLElement) => figure.dataset.rolling === undefined ? figure.firstChild!.nodeValue : figure.querySelector(".roll")!.textContent
	const landed = async () => {
		runs.filter(({ cancelled }) => !cancelled).forEach(({ end }) => end())
		await Promise.resolve()
		await Promise.resolve()
	}

	it("says what it said in the answer's own frame, and sends them on a box after it", () => {
		const figures = makeRow(NONE_OWNED)
		say(figures, ONE_OWNED)
		expect(figures.map(saysAt)).toEqual(NONE_OWNED)
		expect(runs).toHaveLength(0)
		passFrames()
		expect(figures.slice(0, 5).map(saysAt)).toEqual(ONE_OWNED.slice(0, 5))
		expect(figures.slice(1, 5).map(pathOf)).toEqual(Array(4).fill("translateX(-50px)"))
		// The dash waits, and what reaches the last box is on its way there.
		expect(runs.find(({ element }) => element === figures[0])?.keyframes[0].opacity).toBe(0)
		expect(joining(figures)[0].textContent).toBe("0.6%")
	})

	it("takes a second press from where the first one is, and leaves nothing behind", async () => {
		const figures = makeRow(NONE_OWNED)
		say(figures, ONE_OWNED)
		passFrames()
		for (const run of runs) run.progress = 0.5
		say(figures, TWO_OWNED)
		passFrames()
		expect(pathOf(figures[2])).toBe("translateX(-75px)")
		expect(joining(figures)).toHaveLength(1)
		await landed()
		expect(joining(figures)).toHaveLength(0)
		expect(figures.slice(0, 5).map(saysAt)).toEqual(TWO_OWNED.slice(0, 5))
	})

	it("goes two boxes at once for a second press before the first one set off", () => {
		const figures = makeRow(NONE_OWNED)
		say(figures, ONE_OWNED)
		say(figures, TWO_OWNED)
		expect(figures.map(saysAt)).toEqual(NONE_OWNED)
		passFrames()
		expect(figures.slice(2, 5).map(pathOf)).toEqual(Array(3).fill("translateX(-100px)"))
	})

	it("turns the digits instead when every chance is another one", () => {
		const figures = makeRow(NONE_OWNED)
		say(figures, ["43.7%", "36.3%", "14.9%", "4.0%", "0.9%", "0.2%"])
		passFrames()
		expect(figures.every((figure) => pathOf(figure) === undefined && figure.dataset.rolling === "")).toBe(true)
	})
})

describe("a panel's own figures", () => {
	function Inner() {
		const ref = useRef<HTMLDivElement>(null)
		const [count, setCount] = useState(3)
		useRollingFigures(ref)
		return <div ref={ref}><button onClick={() => setCount(count + 1)}>Inner</button><Figure>{`${count}`}</Figure></div>
	}
	function Panel() {
		const ref = useRef<HTMLDivElement>(null)
		const [count, setCount] = useState(100)
		useRollingFigures(ref)
		return (
			<div ref={ref}>
				<input aria-label="Count" value={count} onChange={(event) => setCount(Number(event.target.value))} />
				<button onClick={() => setCount(count + 10)}>More</button>
				<Figure>{`${count}`}</Figure>
				<Inner />
			</div>
		)
	}
	const open = async () => {
		render(<Panel />)
		await waitFor(() => expect(document.querySelectorAll("[data-figures]")).toHaveLength(2))
		act(comeIn)
	}

	it("rolls a press, and never what someone types", async () => {
		await open()
		const figure = screen.getByText("100")
		fireEvent.click(screen.getByText("More"))
		expect(figure.dataset.rolling).toBe("")
		const field = screen.getByLabelText("Count")
		field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }))
		fireEvent.change(field, { target: { value: "1200" } })
		expect(figure.firstChild!.nodeValue).toBe("1200")
		expect(figure.dataset.rolling).toBeUndefined()
	})

	it("leaves a panel inside it its own figures", async () => {
		await open()
		expect(watchers.map(({ targets }) => targets.size)).toEqual([1, 1])
		fireEvent.click(screen.getByText("Inner"))
		expect(document.querySelectorAll("[data-rolling]")).toHaveLength(1)
	})

	it("is left alone under None", async () => {
		setMotionMode("none")
		render(<Panel />)
		await act(() => Promise.resolve())
		fireEvent.click(screen.getByText("More"))
		expect({ ...screen.getByText("110").dataset }).toEqual({ figure: "" })
		expect(document.querySelector("[data-figures]")).toBeNull()
	})
})

describe("the box a simulated run ended in", () => {
	const open = (top: number) => {
		document.body.innerHTML = `<dialog><div id="scroller"><div id="root"><span data-answer-ring=""><span class="close-ring"></span></span><div data-landed=""></div><ul><li><span data-own-light=""></span></li></ul></div></div></dialog>`
		const root = document.getElementById("root")!
		const box = root.querySelector<HTMLElement>("[data-landed]")!
		box.getBoundingClientRect = () => new DOMRect(20, top, 50, 40)
		for (const one of [root.parentElement!, root.querySelector<HTMLElement>("[data-answer-ring]")!]) one.getBoundingClientRect = () => new DOMRect(0, 0, 300, 400)
		return { root, box }
	}

	it("keeps its own ring back until the one that closes has landed", async () => {
		const { root, box } = open(50)
		ringAnswer(root)
		expect(box.dataset.ringWaits).toBe("")
		passFrames()
		expect(runs.map(({ element }) => element.className || "light")).toEqual(["close-ring", "light"])
		runs.forEach(({ end }) => end())
		await Promise.resolve()
		await Promise.resolve()
		expect(box.dataset.ringWaits).toBeUndefined()
	})

	it("is simply there when it is scrolled out of sight, and as soon as it is ended", () => {
		const away = open(500)
		ringAnswer(away.root)
		passFrames()
		expect([runs.length, away.box.dataset.ringWaits]).toEqual([0, undefined])
		const { root, box } = open(50)
		const stop = ringAnswer(root)
		passFrames()
		stop?.()
		expect([runs.every(({ cancelled }) => cancelled), box.dataset.ringWaits]).toEqual([true, undefined])
	})
})
