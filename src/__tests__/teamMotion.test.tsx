/**
 * What moves on My Team (motion/pvp/teamMoves.ts): an uma moved by her arrow, a
 * guide's deck, a dropped card. Nothing else does, and the page is right at every moment.
 */
import { useEffect } from "react"
import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { TeamGrid } from "../components/pvp/TeamGrid"
import { useTeamMotion, type TeamMotion } from "../components/pvp/useTeamMotion"
import { setMotionMode, type MotionMode } from "../services/motionStore"
import type { CatalogueSupportCard, CatalogueUma, PvpTeamMember } from "../types/pvpTeam"

const apt = { turf: 8, dirt: 1, short: 3, mile: 7, medium: 6, long: 4, front: 5, pace: 7, late: 7, end: 3 }
const uma = (id: number, name: string): CatalogueUma => ({
	id, name, image: null, portrait: null, rarity: 3, running_style: 3, character_id: id, is_variant: false, apt, skills: [],
})
const UMAS = new Map([uma(1, "Oguri Cap"), uma(2, "Gold Ship")].map((each) => [each.id, each]))
const card = (id: number, name: string): CatalogueSupportCard => ({ id, name, image: null, card_type: "speed", rarity: 3, title: "", skills: [] })
const CARDS = new Map([card(302, "Agnes Tachyon"), card(304, "Kitasan Black"), card(305, "Special Week")].map((each) => [each.id, each]))

const member = (position: number, id: number, ...cards: number[]): PvpTeamMember => (
	{ position, uma: id, style: "late", cards: cards.flatMap((support_card, at) => (support_card ? [{ slot: at + 1, support_card }] : [])) }
)

let runs: Array<{ element: HTMLElement; from: string; cancelled: boolean }> = []
/** The test page lays nothing out: a panel is 200 high and a slot 50 wide. */
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	runs = []
	Element.prototype.animate = function (keyframes) {
		const run = { element: this as HTMLElement, from: String((keyframes as Keyframe[])[0].transform), cancelled: false }
		runs.push(run)
		return { cancel: () => { run.cancelled = true }, finished: new Promise(() => {}) } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const team = this.closest(".pvp-team")
		const place = [...(team?.children ?? [])].findIndex((panel) => panel.contains(this))
		return new DOMRect(Number((this as HTMLElement).dataset.slot ?? 0) * 50, place * 200, 40, 50)
	}
})
afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	localStorage.clear()
	act(() => setMotionMode("none"))
})

let motion: TeamMotion
function Team({ members }: { members: PvpTeamMember[] }) {
	const mine = useTeamMotion(members)
	useEffect(() => { motion = mine })
	return (
		<TeamGrid
			members={members} umasById={UMAS} cardsById={CARDS} team={mine.team}
			onPickUma={vi.fn()} onPickCard={vi.fn()} onStyleChange={vi.fn()} onClearUma={vi.fn()} onMoveUma={vi.fn()} onClearCard={vi.fn()}
		/>
	)
}
async function open(mode: MotionMode, members: PvpTeamMember[]) {
	setMotionMode(mode)
	const { rerender } = render(<Team members={members} />, { wrapper: TestQueryProvider })
	await act(async () => { await import("../motion/pvp/teamMoves") })
	return (next: PvpTeamMember[]) => {
		rerender(<Team members={next} />)
		act(() => { vi.advanceTimersByTime(100) })
	}
}
const slots = () => runs.filter(({ element }) => element.dataset.slot).map(({ element, from }) => [element.dataset.card, from])

const TWO = [member(0, 1, 304), member(1, 2, 302)]
const TRADED = [member(0, 2, 302), member(1, 1, 304)]

describe("an arrow", () => {
	it("passes the two umas, the one that was moved in front", async () => {
		const change = await open("normal", TWO)
		motion.before({ kind: "pass", position: 0 })
		change(TRADED)
		expect(runs.map(({ element, from }) => [element.getAttribute("aria-label"), from, element.style.zIndex])).toEqual([
			["Gold Ship", "translate(0px, 200px)", "1"],
			["Oguri Cap", "translate(0px, -200px)", "2"],
		])
	})

	it("is the only reorder that plays, and another team ends it", async () => {
		const change = await open("normal", TWO)
		change(TRADED)
		expect(runs).toEqual([])
		motion.before({ kind: "pass", position: 0 })
		change(TWO)
		expect(runs).toHaveLength(2)
		change([member(0, 2, 305)])
		expect(runs.every(({ cancelled }) => cancelled)).toBe(true)
		expect(document.querySelectorAll('[style*="z-index"]')).toHaveLength(0)
	})

	it("changes at once on None", async () => {
		const change = await open("none", TWO)
		motion.before({ kind: "pass", position: 0 })
		change(TRADED)
		expect(runs).toEqual([])
		expect(screen.getAllByRole("region").map((panel) => panel.getAttribute("aria-label"))).toEqual(["Gold Ship", "Oguri Cap"])
	})
})

describe("a guide's deck", () => {
	it("slides the cards she had, deals the new ones and leaves the rest", async () => {
		const change = await open("normal", [member(0, 1, 304, 302)])
		motion.before({ kind: "deal", position: 0 })
		// The first stays, one is new, and the other goes one to the right.
		change([member(0, 1, 304, 305, 302)])
		expect(slots()).toEqual([["302", "translate(-50px, 0px)"], ["305", "translateY(16px) scale(0.94)"]])
		expect(document.querySelectorAll('[style*="opacity"]')).toHaveLength(0)
	})
})

describe("a dropped card", () => {
	it("goes in from where it was let go, and the one that was there goes the other way", async () => {
		const change = await open("normal", [member(0, 1, 304, 302)])
		const held = document.createElement("div")
		held.getBoundingClientRect = () => new DOMRect(110, 20, 20, 25)
		motion.before({ kind: "drop", position: 0, slot: 2, held })
		change([member(0, 1, 302, 304)])
		expect(slots()).toEqual([["304", "translate(10px, 20px) scale(0.5)"], ["302", "translate(50px, 0px)"]])
	})

	it("is the only change of a card that plays", async () => {
		const change = await open("normal", [member(0, 1, 304)])
		change([member(0, 1, 305)])
		expect(runs).toEqual([])
		expect(screen.getByRole("button", { name: "Change card 1 for Oguri Cap: Special Week" })).toBeInTheDocument()
	})
})

describe("TeamGrid order", () => {
	it("moves an uma up or down, with the arrow at an end of the team off", () => {
		const onMoveUma = vi.fn()
		render(
			<TeamGrid
				members={[{ position: 0, uma: 1, style: "late", cards: [] }]}
				umasById={UMAS}
				cardsById={CARDS}
				onPickUma={vi.fn()}
				onPickCard={vi.fn()}
				onStyleChange={vi.fn()}
				onClearUma={vi.fn()}
				onMoveUma={onMoveUma}
				onClearCard={vi.fn()}
			/>,
			{ wrapper: TestQueryProvider }
		)
		// First on the team: nowhere to go up.
		expect(screen.getByRole("button", { name: "Move Oguri Cap up" })).toBeDisabled()
		screen.getByRole("button", { name: "Move Oguri Cap down" }).click()
		expect(onMoveUma).toHaveBeenCalledWith(0, 1)
		// The deck's types, counted beside her name (no cards yet: none).
		expect(screen.queryByRole("list", { name: "Card types in this deck" })).toBeNull()
	})
})
