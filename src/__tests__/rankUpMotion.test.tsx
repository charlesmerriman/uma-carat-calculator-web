/** When an edit plays on the board's Team Rank (motion/pvp/rankUp.ts): an edit, seen on the board, on Full. */
import { act, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RankEmblem } from "../components/team-trials/TrialsStage"
import { useRankUpMotion } from "../components/team-trials/useRankUpMotion"
import { setMotionMode } from "../services/motionStore"
import type { TrialsLineupKind, TrialsRaces } from "../types/teamTrials"
import { RULES, ownerLineup } from "./fixtures/teamTrialsFixture"

const { races, book } = ownerLineup()
/** The same runners after an edit: a new lineup, as the planner makes one. */
const edited = (): TrialsRaces => ({ ...races })
// A step of the game's table and the one after it.
const [STEP, NEXT] = [RULES.rank_steps[10].min, RULES.rank_steps[11].min]

let moved: Element[] = []
beforeEach(() => {
	moved = []
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	Element.prototype.animate = function () {
		moved.push(this)
		return { cancel: () => {}, finished: new Promise(() => {}) } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100)
})
afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	localStorage.clear()
	act(() => setMotionMode("some"))
})

function Page({ lineup = races, value, which = "current", drawn = true, umas = book }: { lineup?: TrialsRaces; value: number; which?: TrialsLineupKind; drawn?: boolean; umas?: typeof book }) {
	const page = useRankUpMotion({ which, races: lineup, book: umas, perRace: 3, drawn })
	return <div ref={page}>{drawn && <div className="g-stage"><RankEmblem rules={RULES} value={value} label="Your team" /></div>}</div>
}

async function open(mode: "none" | "some" | "full", value = STEP) {
	setMotionMode(mode)
	const view = render(<Page value={value} />)
	await act(async () => { await import("../motion/pvp/rankUp") })
	return view
}
/** Once the frame that answers has been. */
const turned = () => {
	act(() => { vi.advanceTimersByTime(40) })
	return document.querySelector(".rank-ring") !== null
}

describe("Team Rank after an edit", () => {
	it("fills the bar, and turns the emblem only when a step is passed", async () => {
		const { rerender } = await open("full")
		rerender(<Page lineup={edited()} value={(STEP + NEXT) / 2} />)
		expect(document.querySelector(".rank-rail")).not.toBeNull()
		expect(turned()).toBe(false)
		rerender(<Page lineup={edited()} value={NEXT + 100} />)
		expect(turned()).toBe(true)
	})

	it("has the board standing still in the frame that answers", async () => {
		const { rerender } = await open("full")
		rerender(<Page lineup={edited()} value={NEXT + 100} />)
		expect(moved).toHaveLength(0)
		const bar = () => document.querySelector<HTMLElement>(".g-gauge > i")!.style.opacity
		expect(bar()).toBe("0")
		expect(turned()).toBe(true)
		expect(bar()).toBe("")
	})

	it("changes down a step quietly", async () => {
		const { rerender } = await open("full", NEXT)
		rerender(<Page lineup={edited()} value={STEP} />)
		expect(turned()).toBe(false)
	})

	it("plays an edit made on a race's page once the board is back", async () => {
		const { rerender } = await open("full")
		const lineup = edited()
		rerender(<Page lineup={lineup} value={NEXT} drawn={false} />)
		expect(moved).toHaveLength(0)
		rerender(<Page lineup={lineup} value={NEXT} />)
		expect(turned()).toBe(true)
	})

	it("plays for nothing else: the other lineup, or the umas arriving", async () => {
		const { rerender } = await open("full")
		rerender(<Page lineup={edited()} value={NEXT} which="goal" />)
		rerender(<Page lineup={edited()} value={STEP} which="goal" umas={{ ...book, umasById: new Map() }} />)
		expect(moved).toHaveLength(0)
	})

	it.each(["none", "some"] as const)("doesn't play on %s", async (mode) => {
		const { rerender } = await open(mode)
		rerender(<Page lineup={edited()} value={NEXT} />)
		expect(moved).toHaveLength(0)
	})
})
