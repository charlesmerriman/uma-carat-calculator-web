/** The home page's steps draw themselves once, and what has played is played for the session. */
import { act, render } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { FIRST_LOOK_KEYS, useCaratFalls, useStepsDraw } from "../components/home/firstLook"

const root = document.documentElement
let see: (isIntersecting: boolean) => void

function Steps() {
	const list = useRef<HTMLOListElement>(null)
	useStepsDraw(list)
	return (
		<ol ref={list}>
			<li><span className="home-step__icon"><svg><path /></svg></span></li>
		</ol>
	)
}

beforeEach(() => {
	vi.useFakeTimers()
	sessionStorage.clear()
	vi.stubGlobal("IntersectionObserver", class {
		constructor(tell: (entries: { isIntersecting: boolean }[]) => void) { see = (isIntersecting) => tell([{ isIntersecting }]) }
		observe() {}
		disconnect() {}
	})
})
afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	delete root.dataset.unplayed
})

it("plays once the list is in view, and leaves the page as it stands", () => {
	root.dataset.unplayed = "steps carat"
	const { container } = render(<Steps />)
	const list = container.querySelector("ol")!
	see(false)
	expect(list.dataset.plays).toBeUndefined()
	expect(sessionStorage.getItem(FIRST_LOOK_KEYS.steps)).toBeNull()
	see(true)
	expect(list.dataset.plays).toBe("")
	expect(list.querySelectorAll("svg")).toHaveLength(2)
	expect(sessionStorage.getItem(FIRST_LOOK_KEYS.steps)).toBe("1")
	act(() => vi.advanceTimersByTime(1000))
	expect(list.dataset.plays).toBeUndefined()
	expect(list.querySelectorAll("svg")).toHaveLength(1)
	expect(root.dataset.unplayed).toBe("carat")
})

it("is over when they leave halfway, and still to come when they never got to it", () => {
	root.dataset.unplayed = "steps"
	render(<Steps />).unmount()
	expect(root.dataset.unplayed).toBe("steps")
	const { unmount } = render(<Steps />)
	see(true)
	unmount()
	expect(root.dataset.unplayed).toBeUndefined()
})

function Carat() {
	const icon = useRef<HTMLImageElement>(null)
	useCaratFalls(icon)
	return <img ref={icon} alt="" />
}

it("holds the carat back until a page opened from another one is on the screen", () => {
	root.dataset.unplayed = "steps carat-waits"
	render(<Carat />).unmount()
	act(() => vi.advanceTimersByTime(200))
	expect(root.dataset.unplayed).toBe("steps carat-waits")
	const { container } = render(<Carat />)
	act(() => vi.advanceTimersByTime(200))
	expect(root.dataset.unplayed).toBe("steps carat")
	expect(sessionStorage.getItem(FIRST_LOOK_KEYS.carat)).toBe("1")
	container.querySelector("img")!.dispatchEvent(new Event("animationend"))
	expect(root.dataset.unplayed).toBe("steps")
})
