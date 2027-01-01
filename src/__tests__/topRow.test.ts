import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { followTopRow, type TopRow } from "../motion/topRow"

// jsdom lays nothing out, so the boxes do here what sticky does: each stands at
// its place in the page until that is above its line.
const ROW = 56
let scrolled = 0
let isShown = false
let row: TopRow
const settled: boolean[] = []

const box = (attributes: string, line: number, home: number) => {
	document.body.insertAdjacentHTML("beforeend", `<div ${attributes} style="position: sticky; top: ${line}px"></div>`)
	const element = document.body.lastElementChild as HTMLElement
	element.getBoundingClientRect = () => new DOMRect(0, Math.max(home - scrolled, line + (isShown ? ROW : 0)) + parseFloat(element.style.translate.split(" ")[1] ?? "0"), 390, 50)
	return element
}
const top = (element: HTMLElement) => element.getBoundingClientRect().top
const scroll = (by: number) => {
	scrolled += by
	row.moved(by)
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	scrolled = 2000
	isShown = false
	settled.length = 0
	row = followTopRow(ROW, () => isShown, (shown) => {
		if (shown !== isShown) settled.push(shown)
		isShown = shown
	})
})
afterEach(() => {
	row.stop()
	document.body.innerHTML = ""
	vi.useRealTimers()
})

it("comes down and goes up as far as the page is scrolled, with what is pinned under it", () => {
	const [navbar, jump] = [box("data-navbar-box", -ROW, 0), box(`class="enc-jump"`, 62, 800)]
	scroll(-20)
	expect([top(navbar), top(jump)]).toEqual([-36, 82])
	scroll(-50)
	expect([top(navbar), top(jump)]).toEqual([0, 118])
	scroll(10)
	expect([top(navbar), top(jump)]).toEqual([-10, 108])
	// Nothing is settled while the page moves: that styles the whole page again.
	expect(settled).toEqual([])
})

it("finishes to the nearer end once the page is let go, and is then the stylesheet's again", () => {
	const navbar = box("data-navbar-box", -ROW, 0)
	scroll(-40)
	vi.advanceTimersByTime(600)
	expect(settled).toEqual([true])
	expect([top(navbar), navbar.style.translate]).toEqual([0, ""])
	scroll(40)
	vi.advanceTimersByTime(600)
	expect(settled.at(-1)).toBe(false)
	expect([top(navbar), navbar.style.translate]).toEqual([-ROW, ""])
})

it("waits while a finger is still on the page", () => {
	const navbar = box("data-navbar-box", -ROW, 0)
	const touch = (type: string, touches: number) => window.dispatchEvent(Object.assign(new Event(type), { touches: { length: touches } }))
	touch("touchstart", 1)
	scroll(-30)
	vi.advanceTimersByTime(2000)
	expect(top(navbar)).toBe(-26)
	touch("touchend", 0)
	vi.advanceTimersByTime(600)
	expect(top(navbar)).toBe(0)
})

it("leaves a bar where it stands in the page until the row reaches it", () => {
	// 100 px down the window: its line is 62, and the row's 56 more reach to 118.
	const jump = box(`class="enc-jump"`, 62, 2100)
	scroll(-10)
	expect([top(jump), jump.style.translate]).toEqual([110, ""])
	scroll(20)
	expect(top(jump)).toBe(90)
	scroll(-20)
	expect(top(jump)).toBe(110)
})
