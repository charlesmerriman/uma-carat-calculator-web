/**
 * The navbar's key (motion/placeKey.ts). The test DOM can't animate or lay out, so
 * both are stand-ins; what is pinned is when it slides, from where, and that
 * nothing of it stays behind.
 */
import { useRef } from "react"
import { act, render } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { usePlaceKey } from "../hooks/usePlaceKey"
import { forgetMotionMode, setMotionMode } from "../services/motionStore"

interface Run {
	element: Element
	keyframes: Keyframe[]
	progress: number
	end: () => void
}
let runs: Run[] = []

// Fetched on demand in the app; here first, so a busy machine can't be late with one.
beforeAll(() => import("../motion/placeKey"))

beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let settle: { resolve: () => void; reject: (reason: Error) => void }
		const finished = new Promise<void>((resolve, reject) => { settle = { resolve, reject } })
		finished.catch(() => {})
		const run: Run = { element: this, keyframes: keyframes as Keyframe[], progress: 0, end: () => settle.resolve() }
		runs.push(run)
		return { finished, cancel: () => settle.reject(new Error("cancelled")), effect: { getComputedTiming: () => ({ progress: run.progress }) } } as unknown as Animation
	}
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.restoreAllMocks()
	localStorage.clear()
	forgetMotionMode()
})

/** Past the on-demand import and the frame an animation waits for. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))

describe("the navbar's key", () => {
	const PLACES = ["calculator", "timeline", "pvp"]
	const Bar = ({ open }: { open?: string }) => {
		const bar = useRef<HTMLDivElement>(null)
		usePlaceKey(bar, open)
		return (
			<div ref={bar} data-testid="bar">
				<div>{PLACES.map((place) => <a key={place} data-nav-place={place} className="nav-tab">{place}</a>)}</div>
			</div>
		)
	}
	// Each tab 100px wide, one after the other.
	beforeEach(() => {
		vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100)
		vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(() => document.body)
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
			const index = PLACES.indexOf(this.getAttribute("data-nav-place") ?? "")
			return new DOMRect(index < 0 ? 0 : index * 100, 0, 100, 36)
		})
	})
	const keys = () => document.querySelectorAll(".place-key")
	const slides = () => runs.filter(({ element }) => element.classList.contains("place-key"))

	it("slides on Full from the place that was open, and is gone once it lands", async () => {
		setMotionMode("full")
		const { rerender } = render(<Bar open="calculator" />)
		await settled()
		expect(runs).toHaveLength(0)
		rerender(<Bar open="pvp" />)
		await settled()
		expect(keys()).toHaveLength(1)
		expect(slides()[0].keyframes[0]).toEqual({ transform: "translateX(-200px) scaleX(1)" })
		await act(async () => slides()[0].end())
		expect(keys()).toHaveLength(0)
	})

	it("sets off from where it is when another place is opened halfway", async () => {
		setMotionMode("full")
		const { rerender } = render(<Bar open="calculator" />)
		await settled()
		rerender(<Bar open="pvp" />)
		await settled()
		slides()[0].progress = 0.25
		rerender(<Bar open="timeline" />)
		await settled()
		expect(keys()).toHaveLength(1)
		expect(slides()[1].keyframes[0]).toEqual({ transform: "translateX(-50px) scaleX(1)" })
	})

	it("stays still on Some, and on arriving from a page that is no place", async () => {
		const { rerender } = render(<Bar open="calculator" />)
		rerender(<Bar open="pvp" />)
		await settled()
		setMotionMode("full")
		rerender(<Bar />)
		await settled()
		rerender(<Bar open="timeline" />)
		await settled()
		expect(runs).toHaveLength(0)
	})
})
