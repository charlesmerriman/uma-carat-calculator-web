/** When the PvP header turns like a page (motion/max/eventTurn.ts): for Previous and Next, on Max, and no other way there. */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useRef, useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useEventTurn } from "../components/pvp/useEventTurn"
import { setMotionMode } from "../services/motionStore"

let runs: Array<{ element: Element; from: string }> = []

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	runs = []
	Element.prototype.animate = function (keyframes) {
		runs.push({ element: this, from: String((keyframes as Keyframe[])[0].transform) })
		return { cancel: () => {}, finished: new Promise(() => {}), effect: null } as unknown as Animation
	}
})
afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(Element.prototype, "animate")
	localStorage.clear()
	act(() => setMotionMode("normal"))
})

const EVENTS = ["Aries Cup", "League of Heroes 1", "#1 MILE"]
function Page() {
	const [at, setAt] = useState(1)
	const header = useRef<HTMLElement>(null)
	const turn = useEventTurn(header, EVENTS[at])
	return (
		<>
			<section ref={header}>
				<div className="pvp-hero__id"><h1>{EVENTS[at]}</h1></div>
				<span className="pvp-stop__dot" />
			</section>
			<button onClick={() => { turn(1); setAt(at + 1) }}>Next</button>
			<button onClick={() => { turn(-1); setAt(at - 1) }}>Previous</button>
			<button onClick={() => setAt(0)}>Pick</button>
		</>
	)
}

async function open(mode: "none" | "normal" | "max") {
	setMotionMode(mode)
	render(<Page />)
	await act(async () => { await import("../motion/max/eventTurn") })
}
const press = (name: string) => {
	fireEvent.click(screen.getByRole("button", { name }))
	act(() => { vi.advanceTimersByTime(100) })
}
/** What moved, and where from. */
const moved = () => runs.map(({ element, from }) => `${element.className} ${from}`)

describe("the event's header", () => {
	it("comes in from the side the reader went to", async () => {
		await open("max")
		press("Next")
		expect(moved()).toEqual(["pvp-hero__id translateX(28px)", "pvp-stop__dot scale(0)"])
		runs = []
		press("Previous")
		expect(moved()).toEqual(["pvp-hero__id translateX(-28px)", "pvp-stop__dot scale(0)"])
	})

	it("holds the words back only for the frame that answers", async () => {
		await open("max")
		fireEvent.click(screen.getByRole("button", { name: "Next" }))
		const words = () => document.querySelector<HTMLElement>(".pvp-hero__id")!.style.opacity
		expect(words()).toBe("0")
		act(() => { vi.advanceTimersByTime(40) })
		expect(words()).toBe("")
	})

	it("changes at once for an event picked from the list, and when the page opens", async () => {
		await open("max")
		expect(runs).toEqual([])
		press("Pick")
		expect(runs).toEqual([])
	})

	it.each(["none", "normal"] as const)("changes at once on %s", async (mode) => {
		await open(mode)
		press("Next")
		expect(runs).toEqual([])
		expect(screen.getByRole("heading")).toHaveTextContent("#1 MILE")
	})
})
