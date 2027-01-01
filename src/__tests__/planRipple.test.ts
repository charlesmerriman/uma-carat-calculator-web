/**
 * When the planner's figures roll and what the pulls field answers with
 * (planRipple.ts). Built on plain rows, as the page marks them: the test DOM
 * lays nothing out, so which rows are in the window is said by hand.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createPlanRipple } from "../components/carat-calculator/planRipple"
import { setMotionMode } from "../services/motionStore"

interface Run { element: Element; row: Element | null; at: number; keyframes: Keyframe[]; timing: KeyframeAnimationOptions; cancelled: boolean }
let runs: Run[] = []
let see: (row: HTMLElement, isIntersecting?: boolean) => void
let ripple: ReturnType<typeof createPlanRipple>
let frames: FrameRequestCallback[] = []
let clock = 0

/** What changed is on the page: the frame that answers it, and those after it until every row is off. */
const land = () => {
	ripple.changed()
	for (let frame = 0; frame < 30; frame++) {
		clock += 16
		frames.splice(0).forEach((draw) => draw(clock))
	}
}

const makeRow = (carats: string, count: string, status: string, odds = "10.0%") => {
	const row = document.createElement("div")
	row.dataset.planRow = ""
	row.innerHTML = `<span data-figure="">${carats}</span><div><input class="pull-count pull-input pull-input--${status}"></div><div class="mlb-value" data-figure="">${odds}</div>`
	document.body.append(row)
	row.querySelector("input")!.value = count
	return row
}
const change = (row: HTMLElement, carats: string, count: string, status: string, odds = "10.0%") => {
	const [money, chance] = row.querySelectorAll<HTMLElement>("[data-figure]")
	money.firstChild!.nodeValue = carats
	chance.firstChild!.nodeValue = odds
	const field = row.querySelector("input")!
	field.value = count
	field.className = `pull-count pull-input pull-input--${status}`
}
const rolls = (row: HTMLElement) => runs.filter((run) => run.element.tagName === "B" && run.row === row)
const answers = (row: HTMLElement) => runs.filter(({ element }) => element === row.querySelector("input"))
const rings = () => document.querySelectorAll(".count-ring").length

beforeEach(() => {
	runs = []
	frames = []
	clock = 0
	vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => frames.push(draw))
	vi.stubGlobal("cancelAnimationFrame", () => {})
	vi.spyOn(performance, "now").mockImplementation(() => clock)
	Element.prototype.animate = function (keyframes, timing) {
		const run: Run = { element: this, row: this.closest("[data-plan-row]"), at: clock, keyframes: keyframes as Keyframe[], timing: timing as KeyframeAnimationOptions, cancelled: false }
		let stop = () => {}
		const finished = new Promise<void>((_, reject) => { stop = () => reject(new Error("cancelled")) })
		finished.catch(() => {})
		runs.push(run)
		return { finished, cancel: () => { run.cancelled = true; stop() }, effect: { getComputedTiming: () => ({ progress: 0 }) } } as unknown as Animation
	}
	vi.stubGlobal("IntersectionObserver", class {
		constructor(callback: IntersectionObserverCallback) {
			see = (target, isIntersecting = true) => callback([{ target, isIntersecting } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver)
		}
		observe() {}
		unobserve() {}
		disconnect() {}
	})
})
afterEach(() => {
	ripple.stop()
	setMotionMode("normal")
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	document.body.replaceChildren()
})

describe("a change runs down the plan", () => {
	it("starts at the first row that moved, each a beat after the one above, up to a limit", () => {
		const rows = Array.from({ length: 7 }, () => makeRow("9,000", "100", "neutral"))
		ripple = createPlanRipple()
		rows.forEach((row) => see(row))
		rows.slice(1).forEach((row) => change(row, "8,000", "100", "neutral"))
		land()
		expect(rolls(rows[0])).toHaveLength(0)
		// To the frame: the first is two on from the change, in the one after its answer.
		expect(rows.slice(1).map((row) => rolls(row)[0].at)).toEqual([32, 112, 176, 240, 288, 288])
	})

	it("leaves out a row that is not in the window, and one that has only just come in", () => {
		const [first, gone, late] = [makeRow("100", "10", "neutral"), makeRow("100", "10", "neutral"), makeRow("100", "10", "neutral")]
		ripple = createPlanRipple()
		see(first)
		see(gone)
		see(gone, false)
		for (const row of [first, gone, late]) change(row, "200", "10", "neutral")
		land()
		expect([first, gone, late].map((row) => rolls(row).length)).toEqual([1, 0, 0])
		see(late)
		expect(rolls(late)).toHaveLength(0)
		change(late, "300", "10", "neutral")
		land()
		expect(rolls(late)).toHaveLength(1)
	})

	it("doesn't make a figure already on its way wait again", () => {
		const rows = [makeRow("100", "10", "neutral"), makeRow("100", "10", "neutral")]
		ripple = createPlanRipple()
		rows.forEach((row) => see(row))
		rows.forEach((row) => change(row, "200", "10", "neutral"))
		land()
		const second = clock
		rows.forEach((row) => change(row, "300", "10", "neutral"))
		land()
		expect(rolls(rows[1]).map(({ at }) => at)).toEqual([112, second + 32])
	})

	it("changes at once under someone's typing, a roll on its way included, and rolls for a paste", () => {
		const rows = [makeRow("100", "10", "neutral"), makeRow("900", "200", "neutral")]
		const enter = (inputType: string) =>
			rows[0].querySelector("input")!.dispatchEvent(new InputEvent("input", { bubbles: true, inputType }))
		ripple = createPlanRipple()
		rows.forEach((row) => see(row))
		rows.forEach((row) => change(row, "200", "10", "neutral"))
		land()
		expect(document.querySelectorAll("[data-rolling]")).toHaveLength(2)
		const before = runs.length
		enter("insertText")
		change(rows[0], "300", "11", "neutral")
		change(rows[1], "300", "200", "over")
		land()
		expect(document.querySelectorAll("[data-rolling]")).toHaveLength(0)
		// Only the row that can't be paid for any more says so.
		expect(runs.slice(before).map(({ element }) => element)).toEqual([rows[1].querySelector("input")])
		enter("insertFromPaste")
		change(rows[0], "400", "12", "neutral")
		land()
		expect(document.querySelectorAll("[data-rolling]")).toHaveLength(1)
	})

	/** A press on the pad that adds ten to the row. */
	const pressPad = (row: HTMLElement) => {
		const pad = document.createElement("div")
		pad.dataset.countPad = ""
		pad.innerHTML = "<button><span>+10</span></button>"
		document.body.append(pad)
		pad.querySelector("span")!.click()
		change(row, "200", "20", "neutral")
		land()
	}

	it("changes at once for a press on the pad, which the field still answers, and rolls for the next arrow", () => {
		const row = makeRow("100", "10", "neutral")
		ripple = createPlanRipple()
		see(row)
		pressPad(row)
		expect(rolls(row)).toHaveLength(0)
		expect(answers(row).map(({ keyframes }) => keyframes[1].transform)).toEqual(["translateY(-3px)"])
		row.querySelector("input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }))
		change(row, "300", "30", "neutral")
		land()
		expect(rolls(row)).toHaveLength(1)
	})

	it("rolls for the pad too on Max, and still not under someone's typing", () => {
		setMotionMode("max")
		const row = makeRow("100", "10", "neutral")
		ripple = createPlanRipple()
		see(row)
		pressPad(row)
		expect(rolls(row)).toHaveLength(1)
		expect(answers(row).map(({ keyframes }) => keyframes[1].transform)).toEqual(["translateY(-3px)"])
		row.querySelector("input")!.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }))
		change(row, "300", "30", "neutral")
		land()
		expect(rolls(row)).toHaveLength(1)
	})

	it("takes a press after a digit that changed nothing for a press", () => {
		const row = makeRow("100", "10", "neutral")
		ripple = createPlanRipple()
		see(row)
		row.querySelector("input")!.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }))
		document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))
		change(row, "200", "20", "neutral")
		land()
		expect(rolls(row)).toHaveLength(1)
	})

	it("shakes a later field that can't be paid for any more, and swells one that can again", () => {
		const rows = [makeRow("900", "100", "neutral"), makeRow("900", "200", "ok")]
		ripple = createPlanRipple()
		rows.forEach((row) => see(row))
		change(rows[0], "800", "110", "neutral")
		change(rows[1], "800", "200", "over")
		land()
		expect(answers(rows[1])).toHaveLength(1)
		expect(answers(rows[1])[0].keyframes[1].transform).toBe("translateX(-4px)")
		expect(answers(rows[1])[0].timing.delay).toBe(325)
		change(rows[1], "900", "200", "ok")
		land()
		expect(answers(rows[1])[0].cancelled).toBe(true)
		expect(answers(rows[1])[1].keyframes[1].transform).toBe("scale(1.12)")
		// Its own count never moved, so no ring: that is for the press.
		expect(rings()).toBe(0)
	})
})

describe("the pull count answers", () => {
	const press = (row: HTMLElement, count: string, status: string) => {
		change(row, "900", count, status)
		land()
	}

	it("closes a ring on every arrival on pity, and none for a plan opened on one", () => {
		const row = makeRow("900", "200", "ok")
		ripple = createPlanRipple()
		see(row)
		land()
		expect(rings()).toBe(0)
		press(row, "400", "ok")
		expect(rings()).toBe(1)
	})

	it("shakes once on going over, and not again while it stays over", () => {
		const row = makeRow("900", "300", "neutral")
		ripple = createPlanRipple()
		see(row)
		press(row, "310", "over")
		press(row, "320", "over")
		expect(answers(row)).toHaveLength(1)
	})

	it("nudges the way the count went, but not under someone's typing", () => {
		const row = makeRow("900", "100", "neutral")
		ripple = createPlanRipple()
		see(row)
		press(row, "110", "neutral")
		press(row, "100", "neutral")
		expect(answers(row).map(({ keyframes }) => keyframes[1].transform)).toEqual(["translateY(-3px)", "translateY(3px)"])
		row.querySelector("input")!.dispatchEvent(new Event("input", { bubbles: true }))
		press(row, "10", "neutral")
		expect(answers(row)).toHaveLength(2)
	})
})
