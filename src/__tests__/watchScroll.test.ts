/** watchScroll: measures at once, then once a frame while an inner box or the page scrolls, and stops. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { watchScroll } from "../utils/watchScroll"

let frames: FrameRequestCallback[] = []
const nextFrame = () => {
	const due = frames
	frames = []
	due.forEach((callback) => callback(0))
}

beforeEach(() => {
	frames = []
	vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback))
	vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = [] })
})
afterEach(() => {
	vi.restoreAllMocks()
	document.body.innerHTML = ""
})

describe("watchScroll", () => {
	it("measures at once, and once a frame however many scrolls arrive", () => {
		const measure = vi.fn()
		const stop = watchScroll(measure)
		expect(measure).toHaveBeenCalledTimes(1)

		// An inner box's scroll doesn't bubble: it is caught on the way down.
		const box = document.body.appendChild(document.createElement("div"))
		box.dispatchEvent(new Event("scroll"))
		document.dispatchEvent(new Event("scroll"))
		window.dispatchEvent(new Event("resize"))
		expect(measure).toHaveBeenCalledTimes(1)
		nextFrame()
		expect(measure).toHaveBeenCalledTimes(2)

		box.dispatchEvent(new Event("scroll"))
		stop()
		nextFrame()
		box.dispatchEvent(new Event("scroll"))
		window.dispatchEvent(new Event("resize"))
		nextFrame()
		expect(measure).toHaveBeenCalledTimes(2)
	})

	it("can wait a frame for the first measure, and follow events of the caller's own", () => {
		const measure = vi.fn()
		const stop = watchScroll(measure, { alsoOn: ["bar-moved"], waitForFrame: true })
		expect(measure).not.toHaveBeenCalled()
		nextFrame()
		expect(measure).toHaveBeenCalledTimes(1)
		window.dispatchEvent(new Event("bar-moved"))
		nextFrame()
		expect(measure).toHaveBeenCalledTimes(2)
		stop()
		window.dispatchEvent(new Event("bar-moved"))
		nextFrame()
		expect(measure).toHaveBeenCalledTimes(2)
	})
})
