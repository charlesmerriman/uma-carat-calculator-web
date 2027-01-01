/**
 * What opens out of a button (utils/growFrom.ts): where it grows from, and that
 * None and a shortcut leave nothing behind. The test DOM has no layout, so the
 * boxes' places are made up.
 */
import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { setMotionMode } from "../services/motionStore"
import { growDetailsMenu, growMenu, growWindow } from "../utils/growFrom"

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect

beforeEach(() => {
	setMotionMode("normal")
	vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => { draw(0); return 0 })
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
		return this.tagName === "BUTTON" || this.tagName === "SUMMARY" ? box(100, 20, 40, 20) : box(50, 48, 200, 300)
	})
})
afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	localStorage.clear()
})

describe("growFrom", () => {
	it("grows out of the middle of the button that was pressed", () => {
		render(<button><span>Menu</span></button>)
		fireEvent.pointerDown(screen.getByText("Menu"))
		render(<nav ref={growMenu} />)
		const menu = document.querySelector<HTMLElement>("nav")!
		expect(menu.dataset.grow).toBe("menu")
		expect(menu.style.transformOrigin).toBe("70px -18px")
	})

	it("grows out of its own middle when a key opened it", () => {
		render(<button>Menu</button>)
		fireEvent.pointerDown(screen.getByText("Menu"))
		fireEvent.keyDown(window, { key: "k", ctrlKey: true })
		render(<section ref={growWindow} />)
		const opened = document.querySelector<HTMLElement>("section")!
		expect(opened.dataset.grow).toBe("window")
		// And the page behind it goes dark.
		expect(opened.dataset.dims).toBe("")
		expect(opened.style.transformOrigin).toBe("")
	})

	it("plays again each time a menu that stays on the page opens", () => {
		render(<details><summary onClick={growDetailsMenu}>More</summary><ul role="menu" /></details>)
		const menu = document.querySelector<HTMLElement>("ul")!
		expect(menu.dataset.grow).toBeUndefined()
		fireEvent.click(screen.getByText("More"))
		expect(menu.dataset.grow).toBe("menu")
	})

	it("leaves everything as it is under None", () => {
		setMotionMode("none")
		render(<nav ref={growMenu} />)
		expect(document.querySelector<HTMLElement>("nav")!.dataset.grow).toBeUndefined()
	})
})
