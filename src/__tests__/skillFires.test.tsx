/**
 * When a skill's How It Works row plays (motion/library/skillFires.ts): once a
 * session by itself, then on a press, on Full alone.
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { useSkillFires } from "../hooks/useSkillFires"
import { forgetMotionMode, setMotionMode, type MotionMode } from "../services/motionStore"

let runs: Array<{ element: Element; delay: number }> = []
let ends: Array<() => void> = []
/** What the page's observers were told to call when a row comes on screen. */
let seen: Array<() => void> = []

beforeAll(() => import("../motion/library/skillFires"))

beforeEach(() => {
	runs = []
	ends = []
	seen = []
	Element.prototype.animate = function (_, options) {
		runs.push({ element: this, delay: (options as KeyframeAnimationOptions).delay ?? 0 })
		return { cancel: () => {}, finished: new Promise<void>((resolve) => { ends.push(resolve) }) } as unknown as Animation
	}
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100))
	vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
	vi.stubGlobal("IntersectionObserver", class {
		constructor(tell: IntersectionObserverCallback) {
			seen.push(() => tell([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver))
		}
		observe() {}
		disconnect() {}
	})
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	localStorage.clear()
	sessionStorage.clear()
	forgetMotionMode()
})

function Skill() {
	const how = useRef<HTMLDivElement>(null)
	useSkillFires(how, 1)
	return (
		<div ref={how}>
			{["one", "two"].map((name) => (
				<div key={name} className="enc-how__slot">
					<div className="enc-step" data-step="when">{name} when</div>
					<div className="enc-step" data-step="does">{name} does <button>Values</button></div>
				</div>
			))}
		</div>
	)
}
async function open(mode: MotionMode) {
	setMotionMode(mode)
	const page = render(<Skill />)
	await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
	return page
}
const lit = () => runs.filter(({ element }) => element.className === "skill-lit").map(({ delay }) => delay)

describe("a skill's row", () => {
	it("plays by itself once a session, row after row, and clears up", async () => {
		const first = await open("full")
		act(() => seen[0]())
		expect(lit()).toEqual([400, 820, 1440, 1860])
		await act(async () => ends.forEach((end) => end()))
		expect(document.querySelectorAll(".skill-lit, .skill-streak")).toHaveLength(0)
		first.unmount()
		runs = []
		await open("full")
		act(() => seen.at(-1)?.())
		expect(runs).toEqual([])
	})

	it("plays again on a press, that row alone, and not for a button in it", async () => {
		await open("full")
		fireEvent.click(screen.getAllByText("Values")[0])
		expect(runs).toEqual([])
		fireEvent.click(screen.getByText("two when"))
		expect(lit()).toEqual([0, 420])
		expect(runs[0].element.parentElement?.textContent).toBe("two when")
	})

	it.each(["none", "some"] as const)("stands still on %s", async (mode) => {
		await open(mode)
		fireEvent.click(screen.getByText("one when"))
		expect(seen).toEqual([])
		expect(runs).toEqual([])
	})
})
