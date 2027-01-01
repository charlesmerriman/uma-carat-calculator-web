/**
 * The card for a won Finals (motion/max/FinalsWin.tsx): for the player's own tap,
 * once for each event, and gone at the next press wherever it lands.
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FinalsWin, wonNow } from "../motion/max/finalsWin"
import { forgetShown } from "../motion/max/onceEver"
import type { RaceEvent } from "../types"
import type { PvpRun, PvpRunContent } from "../types/pvpRun"
import type { CatalogueUma } from "../types/pvpTeam"

const CM = { id: 3, name: "CM24: Aries Cup", event_type: "champions_meeting", cm_number: 24, image: null, start_date: "2027-01-08T22:00:00Z", end_date: "2027-01-14T22:00:00Z" } as unknown as RaceEvent
const UMAS = new Map([41, 42, 43].map((id) => [id, { id, name: `Uma ${id}`, portrait: null, image: null } as unknown as CatalogueUma]))
const content = (placement: number | null, winner?: number | null): PvpRunContent => ({
	runners: [41, 42, 43].map((uma, position) => ({ position, uma, style: "pace" })),
	races: winner === undefined ? [] : [{ race: 1, winner }],
	finals_group: "A", placement, note: "", skipped: false, team: null,
}) as unknown as PvpRunContent
const run = (placement: number | null) => ({ ...content(placement), stage: "final" }) as unknown as PvpRun

beforeEach(() => {
	Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel: () => {} }) as unknown as Animation
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	localStorage.clear()
	forgetShown()
})

describe("a change that wins the Finals", () => {
	it("is the one that makes the placement 1st", () => {
		expect(wonNow(CM, run(null), content(1, 1))).toEqual({ umas: [42], group: "A", hasRace: true })
		expect(wonNow(CM, run(2), content(1))).toEqual({ umas: [41, 42, 43], group: "A", hasRace: false })
		expect(wonNow(CM, undefined, content(1, 0))?.umas).toEqual([41])
		expect(wonNow(CM, run(1), content(1, 1))).toBeNull()
		expect(wonNow(CM, run(null), content(2))).toBeNull()
	})

	it("is never a League of Heroes placement", () => {
		expect(wonNow({ ...CM, event_type: "league_of_heroes" } as RaceEvent, run(null), content(1))).toBeNull()
	})
})

describe("the card", () => {
	const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))
	async function open() {
		const [gone, share, page] = [vi.fn(), vi.fn(), vi.fn()]
		render(
			<>
				<button onClick={page}>Group B</button>
				<FinalsWin event={CM} won={{ umas: [42], group: "A", hasRace: true }} umasById={UMAS} oshiIds={new Set()} onShare={share} onGone={gone} />
			</>
		)
		await wait(60)
		return { gone, share, page }
	}

	it("says what was won, and never comes up for this event again", async () => {
		await open()
		expect(screen.getByRole("status")).toHaveTextContent("1st in the Finals")
		expect(screen.getByRole("status")).toHaveTextContent("Group A · ")
		expect(wonNow(CM, run(null), content(1, 1))).toBeNull()
		expect(wonNow({ ...CM, id: 4 } as RaceEvent, run(null), content(1, 1))).not.toBeNull()
	})

	it("goes at a press on the page, which the page still gets", async () => {
		const { gone, page } = await open()
		const under = screen.getByRole("button", { name: "Group B" })
		fireEvent.pointerDown(under)
		fireEvent.click(under)
		await wait(0)
		expect(page).toHaveBeenCalledTimes(1)
		expect(gone).toHaveBeenCalledTimes(1)
	})

	it("goes at a key, and takes no focus", async () => {
		const { gone } = await open()
		expect(document.activeElement).toBe(document.body)
		fireEvent.keyDown(document.body, { key: "a" })
		await wait(0)
		expect(gone).toHaveBeenCalledTimes(1)
	})

	it("goes at a press on itself, and shares from its own button", async () => {
		const { gone, share } = await open()
		const button = screen.getByRole("button", { name: "Share picture" })
		fireEvent.pointerDown(button)
		expect(gone).not.toHaveBeenCalled()
		fireEvent.click(button)
		await wait(0)
		expect(share).toHaveBeenCalledTimes(1)
		expect(gone).toHaveBeenCalledTimes(1)
	})
})
