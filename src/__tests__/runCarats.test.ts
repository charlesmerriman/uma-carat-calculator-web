import { describe, expect, it } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { caratContext, caratsText, dayCarats, eventCarats, finalsCarats, finalsTicketsText, ticketCarats, ticketCaratsText } from "../utils/runCarats"
import { UNNAMED_WINS_DAY } from "../test/unnamedWins"
import type { ChampionsMeetingRank, RaceEvent } from "../types"
import type { PvpRun, PvpRunContent } from "../types/pvpRun"

/**
 * What logged CM tickets and Finals earned (utils/runCarats.ts). The worked
 * example is the one in its header: Graded, Group A.
 */

const event = (cm_number: number, extra: object = {}) => ({ id: 1, event_type: "champions_meeting", cm_number, ...extra }) as RaceEvent
const CM = event(23)

const rank = (name: string, finish: [string, string, number | null], days: number[], later: number[], uma = 0, support = 0): ChampionsMeetingRank => ({
	id: name.length, name, income_amount: days.reduce((a, b) => a + b, 0),
	uma_ticket_amount: uma, support_ticket_amount: support, ssr_shard_amount: 0, sr_shard_amount: 0,
	day_amounts: days,
	rewards: [{ from_event_number: 30, income_amount: later.reduce((a, b) => a + b, 0), day_amounts: later }],
	finals_league: finish[0] as "graded", finals_group: finish[1] as "A", finals_place: finish[2],
})
const RANKS = [
	rank("None", ["", "", null], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]),
	rank("Champion", ["graded", "A", 1], [130, 130, 270, 270, 2500], [130, 130, 270, 270, 3000], 5, 5),
	rank("Second", ["graded", "A", 2], [130, 130, 170, 170, 1800], [130, 130, 170, 170, 2200], 4, 4),
	rank("Open first", ["open", "A", 1], [60, 60, 90, 90, 1200], [60, 60, 90, 90, 1500], 3, 2),
]

const row = (extra: Partial<PvpRunContent> & Pick<PvpRun, "stage" | "day" | "ticket">): PvpRun => ({
	kind: "cm", event: 1, runners: [], races: [], finals_group: "", placement: null, note: "", skipped: false, team: null, updated_at: "", ...extra,
})
/** A ticket with `wins` wins of five raced, or of `raced` when it was stopped there. */
const ticket = (day: number, number: number, wins: number, raced = 5): PvpRun =>
	row({
		stage: "day", day, ticket: number, skipped: raced < 5,
		races: Array.from({ length: raced }, (_, index) => ({ race: index + 1, winner: index < wins ? 0 : null })),
	})
const skipped = (day: number, number: number) => row({ stage: "day", day, ticket: number, skipped: true })
const final = (extra: Partial<PvpRunContent> = {}) => row({ stage: "final", day: null, ticket: null, ...extra })
const GRADED_A = final({ finals_league: "graded", round_two_group: "A" })

const context = (runs: PvpRun[], at = CM) => caratContext(at, runs, DEFAULT_CONSTANTS, RANKS)!
const day = (runs: PvpRun[], number: number, at = CM) => dayCarats(runs, number, context(runs, at))

const EXAMPLE = [
	ticket(1, 1, 5), ticket(1, 2, 4), ticket(1, 3, 3), skipped(1, 4),
	ticket(2, 1, 5), ticket(2, 2, 4), ticket(2, 3, 4), ticket(2, 4, 2),
	ticket(3, 1, 4), ticket(3, 2, 3), ticket(3, 3, 3), ticket(3, 4, 5),
	ticket(4, 1, 3), ticket(4, 2, 4), ticket(4, 3, 2),
	final({ finals_league: "graded", round_two_group: "A", finals_group: "A", placement: 2 }),
]

describe("the amounts a ticket pays", () => {
	// Every cell of the table: carats for 0 to 5 wins.
	it.each([
		["graded", "", 1, [10, 15, 20, 30, 40, 50]],
		["graded", "A", 3, [20, 30, 40, 50, 75, 150]],
		["graded", "B", 3, [15, 20, 30, 40, 50, 100]],
		["open", "", 2, [5, 10, 15, 20, 25, 30]],
		["open", "A", 4, [15, 20, 30, 40, 50, 100]],
		["open", "B", 4, [10, 15, 20, 30, 40, 50]],
	] as const)("%s, Round 2 group '%s', day %i", (finals_league, round_two_group, onDay, amounts) => {
		const answers = final({ finals_league, round_two_group })
		amounts.forEach((carats, wins) => {
			const runs = [answers, ticket(onDay, 1, wins)]
			expect(ticketCarats(runs, onDay, 1, context(runs))).toEqual({ carats, cost: 0 })
		})
	})

	it("reads its numbers from the constants it is given", () => {
		const runs = [GRADED_A, ticket(1, 1, 0)]
		const constants = { ...DEFAULT_CONSTANTS, cm_carats_graded_round1: [11, 0, 0, 0, 0, 0] }
		expect(ticketCarats(runs, 1, 1, caratContext(CM, runs, constants, RANKS)!)).toEqual({ carats: 11, cost: 0 })
	})
})

describe("a day with wins nobody was named for", () => {
	it("pays what the wins pay, whoever they were", () => {
		const at = context(UNNAMED_WINS_DAY)
		expect([1, 2, 3, 4].map((number) => ticketCarats(UNNAMED_WINS_DAY, 1, number, at))).toEqual([
			{ carats: 30, cost: 0 }, { carats: 30, cost: 0 }, { carats: 30, cost: 0 }, { carats: 15, cost: 30 },
		])
		expect(dayCarats(UNNAMED_WINS_DAY, 1, at)).toBe(75)
	})
})

describe("the worked example", () => {
	it("adds up each day, and the event to the days that are known", () => {
		const earned = eventCarats(EXAMPLE, context(EXAMPLE))
		expect(earned.payouts).toEqual([120, 120, 295, null, 1800])
		expect(earned.total).toBe(2335)
		expect(earned.finals).toEqual({ carats: 1800, umaTickets: 4, supportTickets: 4 })
	})

	it("shows what the fourth ticket came to after its cost", () => {
		const fourth = ticketCarats(EXAMPLE, 2, 4, context(EXAMPLE))!
		expect(fourth).toEqual({ carats: 20, cost: 30 })
		expect(ticketCaratsText(fourth)).toBe("−10 carats")
		expect(ticketCaratsText({ carats: 30, cost: 30 })).toBe("0 carats")
		expect(ticketCaratsText({ carats: 150, cost: 30 })).toBe("120 carats")
		expect(ticketCaratsText(ticketCarats(EXAMPLE, 2, 3, context(EXAMPLE))!)).toBe("40 carats")
	})
})

describe("the ticket that costs", () => {
	it("is the fourth one used, and none is with one skipped, whichever it was", () => {
		const runs = [GRADED_A, skipped(1, 1), ticket(1, 2, 5), ticket(1, 3, 5), ticket(1, 4, 5)]
		expect(ticketCarats(runs, 1, 4, context(runs))).toEqual({ carats: 50, cost: 0 })
		expect(day(runs, 1)).toBe(150)
	})

	it("can leave a day below zero", () => {
		const runs = [final({ finals_league: "open" }), ...[1, 2, 3, 4].map((number) => ticket(1, number, 0))]
		expect(day(runs, 1)).toBe(-10)
		expect(caratsText(-10)).toBe("−10 carats")
	})
})

describe("what isn't known yet", () => {
	const three = [GRADED_A, ticket(1, 1, 5), ticket(1, 2, 5), ticket(1, 3, 5)]

	it("gives a partly filled day no total", () => {
		expect(day(three, 1)).toBeNull()
		const started = row({ stage: "day", day: 1, ticket: 4, races: [{ race: 1, winner: 0 }] })
		expect(ticketCarats([...three, started], 1, 4, context(three))).toBeNull()
		expect(day([...three, started], 1)).toBeNull()
		expect(day([...three, ticket(1, 4, 5)], 1)).toBe(170)
		expect(day([...three, skipped(1, 4)], 1)).toBe(150)
	})

	it("pays a stopped ticket for the wins it has", () => {
		const runs = [GRADED_A, ticket(1, 1, 2, 3)]
		expect(ticketCarats(runs, 1, 1, context(runs))).toEqual({ carats: 20, cost: 0 })
	})

	it("counts a day skipped whole as 0", () => {
		const runs = [GRADED_A, ...[1, 2, 3, 4].map((number) => skipped(3, number))]
		expect(day(runs, 3)).toBe(0)
	})

	it("waits for the league, and in Round 2 for the group", () => {
		const played = [1, 3].flatMap((onDay) => [1, 2, 3].map((number) => ticket(onDay, number, 5)).concat(skipped(onDay, 4)))
		expect([day(played, 1), day(played, 3)]).toEqual([null, null])
		const league = [...played, final({ finals_league: "graded" })]
		expect([day(league, 1), day(league, 3)]).toEqual([150, null])
		expect(eventCarats(played, context(played)).total).toBeNull()
	})

	it("has nothing for CM 1 to 4, or a League of Heroes", () => {
		expect(caratContext(event(4), EXAMPLE, DEFAULT_CONSTANTS, RANKS)).toBeNull()
		expect(caratContext(event(5), EXAMPLE, DEFAULT_CONSTANTS, RANKS)).not.toBeNull()
		expect(caratContext(event(23, { event_type: "league_of_heroes" }), EXAMPLE, DEFAULT_CONSTANTS, RANKS)).toBeNull()
	})
})

describe("the Finals", () => {
	const paid = (extra: Partial<PvpRunContent>, at = CM, ranks = RANKS) => {
		const runs = [final(extra)]
		return finalsCarats(runs, caratContext(at, runs, DEFAULT_CONSTANTS, ranks)!)
	}

	it("pays the finish's own row, with the raise from CM 30", () => {
		const champion = { finals_league: "graded", finals_group: "A", placement: 1 } as const
		expect(paid(champion, event(29))).toEqual({ carats: 2500, umaTickets: 5, supportTickets: 5 })
		expect(paid(champion, event(30))).toEqual({ carats: 3000, umaTickets: 5, supportTickets: 5 })
	})

	it.each([
		[1, 700, 1200, 2, 1],
		[2, 600, 1050, 2, 0],
		[3, 500, 900, 1, 0],
	])("pays Open Group B, place %i, from the constants", (placement, now, later, umaTickets, supportTickets) => {
		const result = { finals_league: "open", finals_group: "B", placement } as const
		expect(paid(result, event(29))).toEqual({ carats: now, umaTickets, supportTickets })
		expect(paid(result, event(30))).toEqual({ carats: later, umaTickets, supportTickets })
	})

	it("pays nothing, tickets included, to a player who did not qualify", () => {
		expect(paid({ missed_finals: true })).toEqual({ carats: 0, umaTickets: 0, supportTickets: 0 })
		const runs = [final({ missed_finals: true, finals_league: "graded" })]
		expect(eventCarats(runs, context(runs)).payouts).toEqual([null, null, null, null, 0])
	})

	it("says nothing until the league, group and place are in, or with no row to read", () => {
		expect(paid({})).toBeNull()
		expect(paid({ finals_group: "A", placement: 1 })).toBeNull()
		expect(paid({ finals_league: "graded", placement: 1 })).toBeNull()
		expect(paid({ finals_league: "graded", finals_group: "A" })).toBeNull()
		expect(paid({ finals_league: "graded", finals_group: "B", placement: 1 })).toBeNull()
		// An older API: the rows don't say which finish they are, or have no split by day.
		const older = RANKS.map(({ finals_league: _league, finals_group: _group, finals_place: _place, ...rest }) => rest)
		expect(paid({ finals_league: "graded", finals_group: "A", placement: 1 }, CM, older)).toBeNull()
		const unsplit = RANKS.map((each) => ({ ...each, day_amounts: [] }))
		expect(paid({ finals_league: "graded", finals_group: "A", placement: 1 }, CM, unsplit)).toBeNull()
	})

	it("writes its tickets", () => {
		expect(finalsTicketsText({ carats: 1, umaTickets: 4, supportTickets: 4 })).toBe("4 uma, 4 support tickets")
		expect(finalsTicketsText({ carats: 1, umaTickets: 2, supportTickets: 0 })).toBe("2 uma tickets")
		expect(finalsTicketsText({ carats: 0, umaTickets: 0, supportTickets: 0 })).toBeNull()
	})
})
