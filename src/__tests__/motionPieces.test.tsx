/**
 * The shared pieces of src/motion/: the number roller, glide and fly. The test
 * DOM can't animate, so `animate` is a stand-in whose runs the tests end by
 * hand; what is pinned is that the page underneath is right at every moment.
 */
import { useLayoutEffect, useRef } from "react"
import { act, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fly } from "../motion/fly"
import { beforeGlide } from "../motion/glide"
import { useMotionCode } from "../motion/play"
import { createRoller } from "../motion/roll"
import { rollPlan } from "../motion/rollPlan"
import { setMotionMode } from "../services/motionStore"

interface Run {
	element: Element
	keyframes: Keyframe[]
	timing: KeyframeAnimationOptions
	progress: number
	end: () => void
	cancel: () => void
}
let runs: Run[] = []
let frames: FrameRequestCallback[] = []
/** The frame that answers a press, and the one after it, in which rolls set off. Their own clock says nothing here. */
const passFrames = (count = 2) => {
	for (let frame = 0; frame < count; frame++) frames.splice(0).forEach((draw) => draw(0))
}

beforeEach(() => {
	runs = []
	frames = []
	vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => frames.push(draw))
	vi.stubGlobal("cancelAnimationFrame", () => {})
	Element.prototype.animate = function (keyframes, timing) {
		let settle: { resolve: () => void; reject: (reason: Error) => void }
		const finished = new Promise<void>((resolve, reject) => { settle = { resolve, reject } })
		finished.catch(() => {})
		const run: Run = {
			element: this, keyframes: keyframes as Keyframe[], timing: timing as KeyframeAnimationOptions, progress: 0,
			end: () => { run.progress = 1; settle.resolve() },
			cancel: () => settle.reject(new Error("cancelled")),
		}
		runs.push(run)
		return { finished, cancel: run.cancel, effect: { getComputedTiming: () => ({ progress: run.progress }) } } as unknown as Animation
	}
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.useRealTimers()
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	localStorage.clear()
})

describe("rollPlan", () => {
	it("turns only the digits that changed, lined up from the right", () => {
		expect(rollPlan("1,250", "1,310")).toEqual(["1,", { key: "0:2", from: 2, to: 3 }, { key: "0:1", from: 5, to: 11 }, "0"])
		// 90 to 100 going up: the 9 passes 0, and the new digit comes from 0.
		expect(rollPlan("90", "100")).toEqual([{ key: "0:2", from: 0, to: 1, isNew: true }, { key: "0:1", from: 9, to: 10 }, "0"])
	})

	it("turns them the way the figure went", () => {
		expect(rollPlan("41", "39")).toEqual([{ key: "0:1", from: 4, to: 3 }, { key: "0:0", from: 1, to: -1 }])
	})

	it("reads 0/40/36 as three figures, each going its own way", () => {
		expect(rollPlan("0/40/36", "0/50/35")).toEqual(["0/", { key: "1:1", from: 4, to: 5 }, "0/3", { key: "2:0", from: 6, to: 5 }])
	})

	it("comes out of a dash from zero, and has nothing to roll into one", () => {
		expect(rollPlan("–", "4.1%")).toEqual([{ key: "0:3", from: 0, to: 4, isNew: true }, ".", { key: "0:1", from: 0, to: 1, isNew: true }, "%"])
		expect(rollPlan("–", "0")).toEqual([{ key: "0:0", from: -1, to: 0, isNew: true }])
		expect(rollPlan("4.1%", "–")).toBeNull()
		expect(rollPlan("300", "Passed")).toBeNull()
		expect(rollPlan("300", "300")).toBeNull()
	})

	it("sets off from a digit a cut-off roll left halfway", () => {
		expect(rollPlan("35", "38", new Map([["0:0", 3.4]]))).toEqual(["3", { key: "0:0", from: 3.4, to: 8 }])
		expect(rollPlan("35", "31", new Map([["0:0", 3.4]]))).toEqual(["3", { key: "0:0", from: 3.4, to: 1 }])
	})
})

/** A figure as a page draws one, handed to the roller in a layout effect. */
const roller = createRoller()
const Page = ({ value }: { value: string }) => {
	const ref = useRef<HTMLSpanElement>(null)
	useLayoutEffect(() => roller.play([{ figures: [ref.current!], delay: 0 }]), [value])
	return <span ref={ref} data-testid="figure" data-figure="">{value}{null}</span>
}
const figure = () => screen.getByTestId("figure")
/** What a screen reader and a copy get: the text outside the overlay. */
const reads = () => [...figure().childNodes].filter((node) => !(node instanceof Element && node.getAttribute("aria-hidden"))).map((node) => node.textContent).join("")
const overlay = () => figure().querySelector(".roll")
const rolls = (element: Element) => element.hasAttribute("data-rolling")

/** A figure on the page, outside React: one that isn't on it never rolls. */
const onPage = (value: string) => {
	const element = document.createElement("span")
	element.append(value)
	document.body.append(element)
	return element
}

describe("the roller", () => {
	afterEach(() => {
		roller.stop()
		document.body.replaceChildren()
	})

	it("plays nothing the first time it sees a figure", () => {
		render(<Page value="100" />)
		expect(frames).toHaveLength(0)
		expect(rolls(figure())).toBe(false)
	})

	it("leaves React's own text node alone through a roll, a change halfway and the end", async () => {
		const { rerender } = render(<Page value="100" />)
		const text = figure().firstChild
		rerender(<Page value="250" />)
		// In the frame that answers, the old figure stands over the new one and nothing moves.
		expect(reads()).toBe("250")
		expect(rolls(figure())).toBe(true)
		expect(overlay()?.textContent).toBe("100")
		expect(runs).toHaveLength(0)
		passFrames()
		expect(runs).toHaveLength(2)

		runs[0].progress = 0.5
		runs[1].progress = 0.5
		rerender(<Page value="180" />)
		expect(figure().firstChild).toBe(text)
		expect(reads()).toBe("180")
		passFrames()
		// 1 to 2, cut off at 1.5, now heading back to 1.
		expect(runs[2].keyframes[0].transform).toBe("translateY(-0.625em)")

		await act(async () => runs.slice(2).forEach((run) => run.end()))
		await waitFor(() => expect(rolls(figure())).toBe(false))
		rerender(<Page value="190" />)
		expect(figure().firstChild).toBe(text)
		expect(reads()).toBe("190")
	})

	it("starts nothing on a figure whose page closed before its frame", () => {
		const { rerender, unmount } = render(<Page value="100" />)
		rerender(<Page value="250" />)
		const gone = figure()
		unmount()
		passFrames()
		expect(runs).toHaveLength(0)
		expect(rolls(gone)).toBe(false)
	})

	it("ends a play's other figures when one of them is rolled again", async () => {
		const [one, two] = ["1", "1"].map(onPage)
		const own = createRoller()
		own.learn([one, two])
		one.firstChild!.nodeValue = two.firstChild!.nodeValue = "2"
		own.play([{ figures: [one, two], delay: 0 }])
		passFrames()
		two.firstChild!.nodeValue = "3"
		own.play([{ figures: [one, two], delay: 0 }])
		passFrames()
		runs[0].end()
		await waitFor(() => expect(rolls(one)).toBe(false))
		expect(rolls(two)).toBe(true)
	})

	it("starts from what is on screen when a figure changes again before it has set off", () => {
		const element = onPage("1")
		const own = createRoller()
		own.learn([element])
		element.firstChild!.nodeValue = "2"
		own.play([{ figures: [element], delay: 60_000 }])
		element.firstChild!.nodeValue = "4"
		own.play([{ figures: [element], delay: 0 }])
		expect(element.querySelector(".roll")?.textContent).toBe("1")
		element.firstChild!.nodeValue = "1"
		own.play([{ figures: [element], delay: 0 }])
		expect(rolls(element)).toBe(false)
	})

	it("lets a roll finish when it is told the same number again, and lands it on a new one", () => {
		const element = onPage("1")
		const own = createRoller()
		own.learn([element])
		element.firstChild!.nodeValue = "2"
		own.play([{ figures: [element], delay: 0 }])
		passFrames()
		own.learn([element])
		expect(rolls(element)).toBe(true)
		element.firstChild!.nodeValue = "3"
		own.learn([element])
		expect(rolls(element)).toBe(false)
	})

	it("leaves nothing behind when it is stopped", () => {
		const element = onPage("1")
		const own = createRoller()
		own.learn([element])
		element.firstChild!.nodeValue = "2"
		own.play([{ figures: [element], delay: 0 }])
		own.stop()
		passFrames()
		expect(runs).toHaveLength(0)
		expect(element.outerHTML).toBe("<span>2</span>")
	})

	it("builds its digits once the page's redraw is over, or once it has waited long enough", () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
		let idles: Array<() => void> = []
		const beIdle = () => idles.splice(0).forEach((work) => work())
		vi.stubGlobal("requestIdleCallback", (work: () => void) => idles.push(work))
		vi.stubGlobal("cancelIdleCallback", () => { idles = [] })
		const change = (roller: ReturnType<typeof createRoller>) => {
			const element = onPage("1")
			roller.learn([element])
			element.firstChild!.nodeValue = "2"
			roller.play([{ figures: [element], delay: 0 }])
		}
		const own = createRoller({ afterRedraw: true })
		change(own)
		passFrames(5)
		beIdle()
		expect(runs).toHaveLength(0)
		// Idle once is not the end of it: a frame may still have the redraw to show.
		passFrames(1)
		expect(runs).toHaveLength(0)
		vi.advanceTimersByTime(100)
		beIdle()
		passFrames(6)
		vi.advanceTimersByTime(100)
		passFrames(1)
		expect(runs).toHaveLength(1)
		// With digits still turning, the next one doesn't wait.
		change(own)
		passFrames()
		expect(runs).toHaveLength(2)
		const busy = createRoller({ afterRedraw: true })
		change(busy)
		vi.advanceTimersByTime(440)
		passFrames()
		expect(runs).toHaveLength(2)
		vi.advanceTimersByTime(100)
		passFrames()
		vi.advanceTimersByTime(100)
		passFrames()
		expect(runs).toHaveLength(3)
	})

	it("changes at once where nothing can play, past the most it moves, and once forgotten", () => {
		const figures = Array.from({ length: 80 }, () => onPage("1"))
		const own = createRoller()
		own.learn(figures)
		const change = (value: string) => figures.forEach((element) => { element.firstChild!.nodeValue = value })
		change("2")
		own.play([{ figures, delay: 0 }])
		// A few to a frame, so a slow device never builds them all in one.
		passFrames()
		expect(runs).toHaveLength(8)
		passFrames(10)
		expect(runs).toHaveLength(60)
		own.forget(figures)
		expect(figures.some(rolls)).toBe(false)
		change("3")
		own.play([{ figures, delay: 0 }])
		passFrames(10)
		expect(runs).toHaveLength(60)
		Reflect.deleteProperty(Element.prototype, "animate")
		change("4")
		own.play([{ figures, delay: 0 }])
		expect(figures.some(rolls)).toBe(false)
		expect(figures.every((element) => element.firstChild!.nodeValue === "4")).toBe(true)
	})
})

const box = (left: number, top: number, width = 100, height = 20) => new DOMRect(left, top, width, height)
/** An element that says it is where the test puts it. */
const placed = (at: DOMRect) => {
	const element = document.createElement("div")
	element.getBoundingClientRect = () => at
	return element
}

describe("glide", () => {
	it("brings each piece from where its key was, and leaves the ones that stayed", () => {
		const play = beforeGlide([["a", placed(box(0, 0))], ["b", placed(box(0, 20))], ["c", placed(box(0, 40))]])
		const [a, b, c] = [placed(box(0, 20)), placed(box(0, 0)), placed(box(0, 40))]
		play([["b", b], ["a", a], ["c", c]], { step: 30 })
		expect(runs.map(({ element }) => element)).toEqual([b, a])
		expect(runs[0].keyframes[0].transform).toBe("translate(0px, 20px)")
		expect(runs.map(({ timing }) => timing.delay)).toEqual([0, 30])
	})

	it("moves what is on screen, up to its most, and gives new pieces the arrival asked for", () => {
		const below = window.innerHeight + 500
		const play = beforeGlide([["a", placed(box(0, 0))], ["far", placed(box(0, below))]])
		const arrive = [{ opacity: 0 }, { opacity: 1 }]
		play([["new", placed(box(0, 0))], ["a", placed(box(0, 20))], ["far", placed(box(0, below + 20))]], { arrive, most: 1 })
		expect(runs).toHaveLength(1)
		expect(runs[0].keyframes).toBe(arrive)
	})

	it("brings one from out of the window straight up by its reach, and one that was seen from its place", () => {
		const play = beforeGlide([["far", placed(box(300, window.innerHeight + 900))], ["seen", placed(box(300, 400))]])
		play([["far", placed(box(0, 0))], ["seen", placed(box(100, 0))]], { reach: 25 })
		expect(runs.map(({ keyframes }) => keyframes[0].transform)).toEqual(["translate(0px, 25px)", "translate(200px, 400px)"])
	})
})

describe("fly", () => {
	it("sends a copy nobody can press or hear, and clears it away", async () => {
		const card = document.createElement("div")
		card.id = "card"
		card.innerHTML = '<button id="add">Add</button>'
		document.body.append(card)
		const flight = fly(card, box(0, 0), box(300, 50, 200))!
		const copy = document.body.lastElementChild as HTMLElement
		expect(copy).not.toBe(card)
		expect(copy).toHaveAttribute("aria-hidden", "true")
		expect(document.querySelectorAll("#card, #add")).toHaveLength(2)
		expect(runs[0].keyframes.at(-1)!.transform).toBe("translate(300px, 50px) scale(2)")
		flight.stop()
		await flight.done
		expect(copy.isConnected).toBe(false)
		card.remove()
	})

	it("doesn't fly to or from something that isn't drawn", () => {
		expect(fly(document.createElement("div"), box(0, 0, 0), box(10, 10))).toBeNull()
	})
})

describe("useMotionCode", () => {
	const load = vi.fn(() => Promise.resolve({ name: "here" }))
	const Asks = () => <p>{useMotionCode(load)?.name ?? "nothing"}</p>

	it("fetches an animation's code, and not under None", async () => {
		render(<Asks />)
		act(() => setMotionMode("none"))
		expect(load).not.toHaveBeenCalled()
		act(() => setMotionMode("normal"))
		expect(await screen.findByText("here")).toBeInTheDocument()
		act(() => setMotionMode("none"))
		expect(screen.getByText("nothing")).toBeInTheDocument()
	})

	it("has the code at once on a page opened again", async () => {
		act(() => setMotionMode("normal"))
		const kept = vi.fn(() => Promise.resolve({ name: "here" }))
		const drawn: string[] = []
		const Page = () => {
			drawn.push(useMotionCode(kept)?.name ?? "nothing")
			return null
		}
		const first = render(<Page />)
		await waitFor(() => expect(drawn).toEqual(["nothing", "here"]))
		first.unmount()
		drawn.length = 0
		render(<Page />)
		await act(async () => {})
		expect(new Set(drawn)).toEqual(new Set(["here"]))
	})
})
