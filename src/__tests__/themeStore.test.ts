// The store's half of the first-visit rule (index.html's script is the other
// half, tested in themeScript.test.ts): no saved theme follows the device and is
// saved on mount, and a saved theme is never replaced.
import { afterEach, describe, expect, it, vi } from "vitest"
import {
	DEFAULT_DARK_THEME,
	DEFAULT_LIGHT_THEME,
	THEME_STORAGE_KEY,
	RETIRED_THEMES,
	readColorblindMode,
	readTheme,
	settleStoredTheme,
	writeColorblindMode,
	writeTheme,
} from "../services/themeStore"

/** Stand in for the device's colour-scheme setting (jsdom has no matchMedia). */
function preferLight(light: boolean) {
	vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("light") && light }))
}

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	localStorage.clear()
})

describe("the first-visit theme", () => {
	it.each([
		{ light: true, expected: DEFAULT_LIGHT_THEME },
		{ light: false, expected: DEFAULT_DARK_THEME },
	])("follows the device (light: $light) and is saved", ({ light, expected }) => {
		preferLight(light)
		expect(readTheme()).toBe(expected)
		settleStoredTheme()
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(expected)
		// Saved, so a later change of device setting no longer moves it.
		preferLight(!light)
		expect(readTheme()).toBe(expected)
	})

	it("never replaces a theme someone already has", () => {
		localStorage.setItem(THEME_STORAGE_KEY, "light")
		preferLight(false)
		settleStoredTheme()
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
		expect(readTheme()).toBe("light")
	})

	it("keeps an id this build doesn't know in storage", () => {
		localStorage.setItem(THEME_STORAGE_KEY, "a-newer-theme")
		preferLight(true)
		expect(readTheme()).toBe(DEFAULT_LIGHT_THEME)
		settleStoredTheme()
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("a-newer-theme")
	})

	it.each(Object.entries(RETIRED_THEMES))("moves %s to %s and saves the move", (removed, replacement) => {
		localStorage.setItem(THEME_STORAGE_KEY, removed)
		preferLight(true)
		expect(readTheme()).toBe(replacement)
		settleStoredTheme()
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(replacement)
	})

	it("falls back to Dark with no matchMedia at all", () => {
		expect(readTheme()).toBe(DEFAULT_DARK_THEME)
	})
})

describe("a browser that blocks storage", () => {
	it("still changes the theme and the status colours, for as long as the page is open", () => {
		preferLight(true)
		const blocked = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
			throw new DOMException("blocked", "SecurityError")
		})
		settleStoredTheme()
		expect(readTheme()).toBe(DEFAULT_LIGHT_THEME)
		writeTheme("midnight")
		writeColorblindMode(true)
		expect(readTheme()).toBe("midnight")
		expect(readColorblindMode()).toBe(true)
		expect(document.documentElement.getAttribute("data-theme")).toBe("midnight")

		// A write that is kept takes over from the one that wasn't.
		blocked.mockRestore()
		writeTheme("light")
		writeColorblindMode(false)
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
		expect(readTheme()).toBe("light")
	})
})
