/**
 * The web developer's comments (components/pvp/gallery/LoudComment.tsx): what a
 * reader hears and can press, when the stampede runs, and that it leaves. How
 * it LOOKS is not tested here (jsdom applies no CSS).
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock("framer-motion", async (original) => ({
	...(await original<typeof import("framer-motion")>()),
	useReducedMotion: () => motion.reduced,
}))

import { LoudComment } from "../components/pvp/gallery/LoudComment"

/** Every live observer, so a test can scroll a comment into view by hand. */
let observers: { node: Element; fire: (seen: boolean) => void }[] = []
const herd = () => document.querySelectorAll(".loud-stampede")

const loud = (id: number, body = "Nah I'll just do it now") => (
	<LoudComment id={id} name="Trainer" body={body} head={<span>head</span>} />
)

beforeEach(() => {
	vi.useFakeTimers()
	motion.reduced = false
	observers = []
	vi.stubGlobal(
		"IntersectionObserver",
		class {
			callback: IntersectionObserverCallback
			constructor(callback: IntersectionObserverCallback) {
				this.callback = callback
			}
			observe(node: Element) {
				observers.push({
					node,
					fire: (isIntersecting) =>
						act(() => this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver)),
				})
			}
			disconnect() {}
		}
	)
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe("LoudComment", () => {
	it("runs the stampede once when it is first scrolled into view, then clears it away", () => {
		render(loud(101))
		expect(herd()).toHaveLength(0)
		observers[0].fire(true)
		expect(herd()).toHaveLength(1)
		act(() => void vi.advanceTimersByTime(6000))
		expect(herd()).toHaveLength(0)
		// Scrolled away and back: once was enough.
		observers[0].fire(false)
		observers[0].fire(true)
		expect(herd()).toHaveLength(0)
	})

	it("runs one herd at a time, and the comment that missed out gets its own later", () => {
		render(<>{loud(201)}{loud(202)}</>)
		observers[0].fire(true)
		observers[1].fire(true)
		expect(herd()).toHaveLength(1)
		act(() => void vi.advanceTimersByTime(6000))
		expect(herd()).toHaveLength(0)
		observers[1].fire(false)
		observers[1].fire(true)
		expect(herd()).toHaveLength(1)
	})

	it("sets it off again from the Oguri, and closing the thread halfway leaves the next one free to run", () => {
		const first = render(loud(301))
		fireEvent.click(screen.getByRole("button", { name: "Release the Oguris" }))
		expect(herd()).toHaveLength(1)
		first.unmount()
		expect(herd()).toHaveLength(0)
		render(loud(302))
		fireEvent.click(screen.getByRole("button", { name: "Release the Oguris" }))
		expect(herd()).toHaveLength(1)
	})

	it("stands still under reduce motion: no stampede and nothing to press", () => {
		motion.reduced = true
		render(loud(401))
		observers[0].fire(true)
		expect(herd()).toHaveLength(0)
		expect(screen.queryByRole("button")).not.toBeInTheDocument()
		expect(screen.getByText("Nah I'll just do it now")).toBeInTheDocument()
	})

	it("reads as a title and the comment, with the costume hidden", () => {
		render(loud(501))
		expect(screen.getByText("Web Developer")).toBeInTheDocument()
		for (const line of screen.getAllByText("Please remain calm")) expect(line.closest("[aria-hidden]")).not.toBeNull()
		// No image or list is left for a screen reader.
		expect(screen.queryByRole("img")).not.toBeInTheDocument()
		expect(screen.queryByRole("list")).not.toBeInTheDocument()
	})

	it("shrinks the words as they add up", () => {
		render(<>{loud(601, "Short")}{loud(602, "a ".repeat(60).trim())}{loud(603, "b ".repeat(200).trim())}</>)
		const sizes = [...document.querySelectorAll(".loud-body")].map((node) => node.getAttribute("data-size"))
		expect(sizes).toEqual(["huge", "big", "plain"])
	})
})
