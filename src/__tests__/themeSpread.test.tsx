/**
 * A new theme spreading (motion/themeSpread.ts). The test DOM has no page
 * transitions and can't animate, so both are stand-ins; what is pinned is when it
 * spreads, and that the theme is on whether it does or not.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { ThemeOptions } from "../components/navbar/ThemeOptions"
import { forgetMotionMode, setMotionMode } from "../services/motionStore"
import { ThemeProvider } from "../services/ThemeProvider"

interface Run {
	element: Element
	keyframes: Keyframe[]
	progress: number
	end: () => void
}
let runs: Run[] = []

// Fetched on demand in the app; here first, so a busy machine can't be late with one.
beforeAll(() => import("../motion/themeSpread"))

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
	Reflect.deleteProperty(document, "startViewTransition")
	vi.restoreAllMocks()
	localStorage.clear()
	forgetMotionMode()
})

/** Past the on-demand import and the frame an animation waits for. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))

describe("a new theme", () => {
	const press = (name: string) => fireEvent.click(screen.getByRole("button", { name: `Switch to ${name} theme` }))
	const theme = () => document.documentElement.dataset.theme
	const spreads = () => {
		const start = vi.fn((change: () => void) => {
			change()
			return { ready: Promise.resolve(), finished: Promise.resolve() }
		})
		Object.assign(document, { startViewTransition: start })
		return start
	}

	it("spreads on Full, once for a press and not for the theme already on", async () => {
		const start = spreads()
		setMotionMode("full")
		render(<ThemeProvider><ThemeOptions /></ThemeProvider>)
		await settled()
		press("Tracen")
		expect(theme()).toBe("tracen")
		expect(start).toHaveBeenCalledTimes(1)
		await waitFor(() => expect(runs).toHaveLength(1))
		press("Tracen")
		expect(start).toHaveBeenCalledTimes(1)
	})

	it("changes at once on Some, and on Full in a browser without page transitions", async () => {
		const start = spreads()
		render(<ThemeProvider><ThemeOptions /></ThemeProvider>)
		await settled()
		press("Tracen")
		expect(theme()).toBe("tracen")
		expect(start).not.toHaveBeenCalled()
		Reflect.deleteProperty(document, "startViewTransition")
		act(() => setMotionMode("full"))
		await settled()
		press("Midnight")
		expect(theme()).toBe("midnight")
		expect(runs).toHaveLength(0)
	})
})
