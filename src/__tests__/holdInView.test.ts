/**
 * revealElement and holdInView (utils/holdInView.ts): which box scrolls, by how
 * much, and who may move the page afterwards. jsdom lays nothing out, so the
 * boxes here answer with the geometry a test gives them and move when scrolled.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { holdInView, revealElement } from "../utils/holdInView"

const VIEW = 800

/** The page's scroller, and `node` in it at `y` from the top of the content. */
function lay({ y, height = 100, margin = 0, stuckAt }: { y: number; height?: number; margin?: number; stuckAt?: number }) {
	document.body.innerHTML = `<div data-app-scroller style="overflow-y: auto"><p></p></div>`
	const scroller = document.querySelector<HTMLElement>("[data-app-scroller]")!
	const node = document.querySelector("p")!
	node.style.scrollMarginTop = `${margin}px`
	const at = { y, scrolls: 0 }
	let top = 0
	Object.defineProperties(scroller, {
		scrollHeight: { value: 5000 },
		clientHeight: { value: VIEW },
		scrollTop: {
			get: () => top,
			set: (value: number) => {
				at.scrolls += 1
				top = Math.max(0, Math.min(value, 5000 - VIEW))
			},
		},
	})
	scroller.getBoundingClientRect = () => new DOMRect(0, 0, 1000, VIEW)
	// `stuckAt`: in a pinned box, where scrolling the page moves nothing.
	node.getBoundingClientRect = () => new DOMRect(0, stuckAt ?? at.y - top, 1000, height)
	return { scroller, node, at }
}

beforeEach(() => {
	vi.stubGlobal("innerHeight", VIEW)
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
})
afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe("revealElement", () => {
	it("centres an element in the part the pinned rows leave clear", () => {
		const { scroller, node } = lay({ y: 2000, margin: 200 })
		revealElement(node)
		// 212 to 788 is clear, so its middle, 500, is the element's middle.
		expect(2050 - scroller.scrollTop).toBe(500)
	})

	it("shows one taller than the space from its top", () => {
		const { scroller, node } = lay({ y: 2000, height: 1200, margin: 200 })
		revealElement(node)
		expect(2000 - scroller.scrollTop).toBe(212)
	})

	it("scrolls nothing that can be seen already", () => {
		const { node, at } = lay({ y: 400 })
		revealElement(node)
		expect(at.scrolls).toBe(0)
	})

	it("never runs the page away behind a pinned box", () => {
		const { node, at } = lay({ y: 400, height: 1200, stuckAt: 150 })
		for (let i = 0; i < 20; i++) revealElement(node)
		expect(at.scrolls).toBe(0)
	})
})

describe("holdInView", () => {
	it("brings it back when content arrives above it, seconds later", () => {
		const { scroller, node, at } = lay({ y: 2000 })
		holdInView(node)
		vi.advanceTimersByTime(4000)
		at.y += 900
		vi.advanceTimersByTime(100)
		expect(at.y - scroller.scrollTop).toBe(350)
	})

	it("lets go at the reader's first move", () => {
		const { scroller, node, at } = lay({ y: 2000 })
		holdInView(node)
		const landed = scroller.scrollTop
		window.dispatchEvent(new Event("wheel"))
		at.y += 900
		vi.advanceTimersByTime(4000)
		expect(scroller.scrollTop).toBe(landed)
	})

	it("doesn't undo a scroll that came with no input", () => {
		const { scroller, node } = lay({ y: 2000 })
		holdInView(node)
		vi.advanceTimersByTime(2000)
		scroller.scrollTop = 0
		vi.advanceTimersByTime(2000)
		expect(scroller.scrollTop).toBe(0)
	})
})
