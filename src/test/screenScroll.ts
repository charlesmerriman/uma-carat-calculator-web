/**
 * Fakes a scroll for the shared screen header (components/ScreenHeader.tsx).
 * jsdom lays nothing out, so the header and its pinned bar's anchor are given
 * the boxes a real scroll would give them.
 */

import { act } from "@testing-library/react"
import { vi } from "vitest"

/** A box with only what the header reads. */
const rect = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect

/** Runs an animation frame at once, so a scroll is measured before the test reads the page. */
export function instantFrames() {
	vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
		callback(0)
		return 0
	})
}

/** Places the header `headTop` px down the window (120px tall), its bar's anchor stuck at 66px. */
export function scrollHeaderTo(headTop: number) {
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
		if (this.hasAttribute("data-screen-head")) return rect(headTop, 120)
		if (this.hasAttribute("data-screen-anchor")) return rect(66, 0)
		return rect(0, 0)
	})
	act(() => {
		window.dispatchEvent(new Event("scroll"))
	})
}
