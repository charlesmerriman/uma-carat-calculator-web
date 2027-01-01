/**
 * A match that was just read adds up in its banner, on Max and once
 * (motion/max/matchAddsUp.ts). The match's own total is on the page all along.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { MatchReview } from "../components/team-trials/MatchReview"
import { setMotionMode, type MotionMode } from "../services/motionStore"
import { rememberTrialsMatch } from "../services/trialsMatchStore"
import type { TrialsMatch } from "../utils/gameImport/umadumpTeamTrials"

const race = (key: "sprint" | "mile", total: number) => ({ key, won: true, total, runners: [] }) as unknown as TrialsMatch["races"][number]
const played = (): TrialsMatch => ({ playedAt: 1, total: 350, victory: 50, won: 2, support: 0, races: [race("mile", 200), race("sprint", 100)] })
const NO_RACES = { sprint: [], mile: [], medium: [], long: [], dirt: [] }

async function look(mode: MotionMode, match: TrialsMatch) {
	setMotionMode(mode)
	// The window that reads the file has the code here before the match is saved.
	render(<MatchReview match={played()} rows={[]} stats={null} current={NO_RACES} onStronger={vi.fn()} onOpen={vi.fn()} />)
	await act(async () => { await import("../motion/max/matchAddsUp") })
	cleanup()
	render(<MatchReview match={match} rows={[]} stats={null} current={NO_RACES} onStronger={vi.fn()} onOpen={vi.fn()} />)
}
const second = () => document.querySelector(".adds-up")
const inTheAir = () => [...document.querySelectorAll(".adds-up-points")].map((one) => one.textContent)

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] })
	Element.prototype.animate = (_, options) => {
		let over = () => {}
		const finished = new Promise<void>((resolve) => { over = resolve })
		setTimeout(over, (options as KeyframeAnimationOptions).duration as number)
		return { cancel: () => {}, finished, effect: null } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 40, 20)
})
afterEach(() => {
	cleanup()
	vi.useRealTimers()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	localStorage.clear()
	act(() => setMotionMode("none"))
})

describe("a match that was just read", () => {
	it("adds up race by race, then the Victory points, and leaves the page as it was", async () => {
		const match = played()
		rememberTrialsMatch("me", { match })
		await look("max", match)
		expect(second()).toHaveTextContent("0")
		expect(screen.getByText("350")).toBeInTheDocument()
		// Sprint first, whatever order the file has them in.
		await act(() => vi.advanceTimersByTimeAsync(450))
		expect(inTheAir()).toEqual(["100"])
		await act(() => vi.advanceTimersByTimeAsync(180))
		expect(inTheAir()).toEqual(["100", "200"])
		await act(() => vi.advanceTimersByTimeAsync(2000))
		expect(inTheAir()).toEqual([])
		expect(second()).toBeNull()
		expect(screen.getByText("350")).not.toHaveStyle({ opacity: "0" })
		// Looked at: opened again it just stands there.
		await look("max", match)
		expect(second()).toBeNull()
	})

	it("is over with any key", async () => {
		const match = played()
		rememberTrialsMatch("me", { match })
		await look("max", match)
		await act(() => vi.advanceTimersByTimeAsync(600))
		fireEvent.keyDown(document.body, { key: "Tab" })
		expect(second()).toBeNull()
		expect(inTheAir()).toEqual([])
		await act(() => vi.advanceTimersByTimeAsync(2000))
		expect(inTheAir()).toEqual([])
	})

	it("stands there on Normal, and after that on Max too", async () => {
		const match = played()
		rememberTrialsMatch("me", { match })
		await look("normal", match)
		expect(second()).toBeNull()
		await look("max", match)
		expect(second()).toBeNull()
	})

	it("doesn't for a match that was read before", async () => {
		await look("max", played())
		expect(second()).toBeNull()
	})
})
