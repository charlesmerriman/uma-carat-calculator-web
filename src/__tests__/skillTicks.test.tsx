/**
 * What a card brought (useSkillTicks.ts, motion/pvp/skillTicks.ts): the ticks in
 * Recommended Skills that weren't there at the last look are drawn, and no others.
 */
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { GuideSkillsBody } from "../components/pvp/GuideSkillsPanel"
import { useSeenTicks } from "../components/pvp/useSkillTicks"
import { setMotionMode, type MotionMode } from "../services/motionStore"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { PvpGuide } from "../types/pvpGuide"

const row = (id: number, category: string) => ({
	style: "everyone", category, tier: null, order: 0, note: "",
	skill: { id, name: `Skill ${id}`, description: "", image: null, rarity: 1, unique_of: null, version: "", tier: 1, is_evolved: false, versions: [] },
})
const GUIDE = { skill_recommendations: [row(1, "acceleration"), row(2, "acceleration"), row(3, "recovery")] } as unknown as PvpGuide

let drawn: number[] = []
/** The skill of each tick whose disc came. */
const taken = () => drawn.splice(0)
let isWide = true
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	drawn = []
	isWide = true
	vi.stubGlobal("matchMedia", () => ({ matches: isWide, addEventListener: () => {}, removeEventListener: () => {} }))
	Element.prototype.animate = function () {
		if (this instanceof HTMLElement && this.dataset.teamTick !== undefined) drawn.push(Number(this.closest<HTMLElement>("[data-skill]")!.dataset.skill))
		return { cancel: () => {}, finished: new Promise(() => {}), effect: null } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 20, 20)
})
afterEach(() => {
	cleanup()
	vi.useRealTimers()
	vi.unstubAllGlobals()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	act(() => setMotionMode("none"))
})

/** The team's page: the docked panel, the drawer when it is open, and the skills the team has. */
function Page({ team = "a", has, drawer = false }: { team?: string | null; has: number[]; drawer?: boolean }) {
	const seenTicks = useSeenTicks(team, true, () => has)
	const panel = { guideState: { status: "ready", guide: GUIDE } as const, teamSkillSources: new Map(has.map((id) => [id, ["Her"]])), spots: [], onSearch: () => {}, team, seenTicks }
	return <><GuideSkillsBody {...panel} isDocked />{drawer && <div role="dialog"><GuideSkillsBody {...panel} /></div>}</>
}
async function open(mode: MotionMode, first: Parameters<typeof Page>[0]) {
	setMotionMode(mode)
	const { rerender } = render(<Page {...first} />, { wrapper: TestQueryProvider })
	await act(async () => { await import("../motion/pvp/skillTicks") })
	const settle = () => act(() => { vi.advanceTimersByTime(100) })
	settle()
	return (next: Parameters<typeof Page>[0]) => {
		rerender(<Page {...next} />)
		settle()
	}
}

describe("the ticks in Recommended Skills", () => {
	it("are drawn beside the team for what the card brought, in the list's order", async () => {
		const change = await open("normal", { has: [2] })
		expect(taken()).toEqual([])
		change({ has: [1, 2, 3] })
		expect(taken()).toEqual([1, 3])
		// Another team has its own, and a card taken off draws nothing.
		change({ has: [1, 3], team: "b" })
		change({ has: [1], team: "b" })
		expect(taken()).toEqual([])
	})

	it("wait for the drawer to open, and are new once", async () => {
		isWide = false
		const change = await open("normal", { has: [2] })
		change({ has: [2, 3] })
		expect(taken()).toEqual([])
		change({ has: [2, 3], drawer: true })
		expect(taken()).toEqual([3])
		change({ has: [2, 3] })
		change({ has: [2, 3], drawer: true })
		expect(taken()).toEqual([])
	})

	it("count the first card of an event with no team yet", async () => {
		const change = await open("normal", { has: [], team: null })
		change({ has: [1], team: "new" })
		expect(taken()).toEqual([1])
	})

	it("are there at once on None", async () => {
		const change = await open("none", { has: [] })
		change({ has: [1] })
		expect(taken()).toEqual([])
	})
})
