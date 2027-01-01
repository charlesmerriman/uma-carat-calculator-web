// @vitest-environment node
/**
 * None means none, and a pick beats the device's own setting, only while
 * everything asks the one store (services/motionStore.ts). These read the source
 * for whatever would move, or stop, without asking it.
 */
import { describe, expect, it } from "vitest"

const sources = import.meta.glob<string>(["../**/*.{ts,tsx,css}", "!./**"], { query: "?raw", import: "default", eager: true })

/** The files with a match in their code, comments left out. */
const filesWith = (pattern: RegExp) =>
	Object.entries(sources)
		.filter(([, source]) => pattern.test(source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")))
		.map(([path]) => path.replace("../", ""))
		.sort()

describe("nothing moves behind the Animations setting's back", () => {
	it("reads the source at all", () => {
		expect(Object.keys(sources).length).toBeGreaterThan(500)
	})

	it("asks the device in one place", () => {
		expect(filesWith(/prefers-reduced-motion/)).toEqual(["services/motionStore.ts"])
		expect(filesWith(/useReducedMotion|reducedMotion=/)).toEqual([])
	})

	it("never scrolls smoothly without asking (scrollBehavior)", () => {
		expect(filesWith(/behavior:[^,}\n]*["']smooth["']|scroll-behavior:\s*smooth|scroll-smooth/)).toEqual([])
	})

	it("knows every scripted animation and every loop of frames that draws", () => {
		// A new entry says how None leaves it out. Those under motion/ are never fetched under it.
		expect(filesWith(/\.animate\(/).filter((path) => !path.startsWith("motion/"))).toEqual([
			"components/carat-calculator/planRipple.ts", // never fetched under None (usePlanRipple)
			"components/collection/pulls/stretch.ts", // its caller passes false
		])
		expect(filesWith(/getContext\??\.?\("2d"\)/).filter((path) => path.includes("sim-show/"))).toEqual([
			"components/carat-calculator/sim-show/PullWall.tsx", // only while a show plays (wantsNoMotion)
			"components/carat-calculator/sim-show/ShowCanvas.tsx", // the same
		])
	})

	it("switches the libraries that animate on their own", () => {
		// Each of these reads useNoMotion or takes the answer from a parent that does.
		expect(filesWith(/<NumberFlow/)).toEqual(["components/carat-calculator/IncomeForm.tsx"])
		expect(filesWith(/useTransitionStyles\(/)).toEqual(["components/pvp/hoverPopup.tsx", "components/skills/ScalingPopover.tsx"])
		expect(filesWith(/isAnimationActive=\{/)).toEqual([
			"components/carat-calculator/ForecastPlot.tsx",
			"components/carat-calculator/ForecastStrips.tsx",
		])
	})
})

describe("an answer is painted at once", () => {
	it("never asks the whole page what it holds (hooks/useRootMark.ts)", () => {
		// With one of these, whatever is added or taken away anywhere has the browser style every element again.
		expect(filesWith(/(html|:root)(\[[^\]]*\])*:has\(/)).toEqual([])
	})
})
