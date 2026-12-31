import { describe, expect, it } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import {
	CM_NOT_STARTED,
	bestTicketWins,
	CM_SHAPE,
	dayLabel,
	openingTab,
	ticketNumber,
	ordinal,
	formatPoints,
	placePoints,
	racePoints,
	tallyPoints,
	registeredLineups,
	runDayAt,
	runShape,
	cmDayAt,
	contentOf,
	emptyContent,
	isUnraced,
	beatenBy,
	finalsBegun,
	finalsWin,
	fullyPlaced,
	hasRaced,
	lossReasons,
	nextRaceToPlace,
	placeTallies,
	setLostTo,
	setPlace,
	eventHistory,
	formatRate,
	isPastDay,
	lineupFromTeam,
	logRace,
	previousRun,
	runsOf,
	sameLineup,
	sameSlot,
	sameUmasAndStyles,
	setRace,
	summarizeRuns,
	tallyRun,
	ticketCounts,
	clearLineup,
	clearedContent,
	restoredContent,
	finalsDetail,
	unracedSlots,
	ticketState,
	unloggedTickets,
	umaRate,
	umaWins,
	veteranRecords,
	WINNER_NOT_SAID,
} from "../utils/pvpRuns"
import { GOLD_SHIP, MARUZENSKY, UNNAMED_WINS_DAY, ticketWon } from "../test/unnamedWins"
import { canShowWin, canShowWinRates, offersWinRates, shownWin, teamMemberOf, winPlace, winRateText } from "../utils/galleryWin"
import type { RaceEvent } from "../types"
import type { PvpRun, PvpRunRace, PvpRunRunner } from "../types/pvpRun"

/**
 * The CM Runs view's maths. The worked example is the one in
 * utils/pvpRuns.ts's header: Oguri (spot 0), Maruzensky (1), Gold Ship (2).
 */

const OGURI = 41
const MARU = 42
const GOLD = 43

const LINEUP: PvpRunRunner[] = [
	{ position: 0, uma: OGURI, style: "pace" },
	{ position: 1, uma: MARU, style: "front" },
	{ position: 2, uma: GOLD, style: "end" },
]

const races = (...winners: Array<number | null>): PvpRunRace[] =>
	winners.map((winner, index) => ({ race: index + 1, winner }))

const ticket = (day: number, number: number, raced: PvpRunRace[], runners: PvpRunRunner[] = LINEUP): PvpRun => ({
	kind: "cm",
	event: 21,
	stage: "day",
	day,
	ticket: number,
	runners,
	races: raced,
	finals_group: "",
	placement: null,
	note: "",
	skipped: false,
	team: null,
	updated_at: "2026-11-01T00:00:00Z",
})

describe("a win nobody was named for (notes/runs-without-winners-plan.md)", () => {
	const DAY = runsOf(UNNAMED_WINS_DAY, {})

	it("counts the worked example: the umas and the unnamed wins add up to the team's", () => {
		const { total, unnamed, umas } = summarizeRuns(DAY)
		expect(total).toEqual({ wins: 10, raced: 18 })
		expect(unnamed).toEqual({ wins: 4, raced: 18 })
		expect(umas.map((tally) => [tally.uma, umaRate(tally), umaWins(tally)])).toEqual([
			[OGURI, "17%", "3 of 18 won"], [MARUZENSKY, "11%", "2 of 18 won"], [GOLD_SHIP, "6%", "1 of 18 won"],
		])
		expect(formatRate(unnamed)).toBe("22%")
		expect(DAY.map((run) => tallyRun(run).wins)).toEqual([3, 3, 3, 1])
		expect(bestTicketWins(DAY, 1)).toBe(3)
	})

	it("says nothing of an uma who may have won and is named for none, and 0% of one who can't have", () => {
		const rates = (run: PvpRun) => summarizeRuns([run]).umas.map((tally) => [umaRate(tally), umaWins(tally)])
		expect(rates(DAY[1])).toEqual(Array(3).fill(["–", "5 races"]))
		expect(rates(DAY[3])).toContainEqual(["0%", "0 of 3 won"])
	})

	it("leaves such a ticket out whole where veterans are compared", () => {
		expect(veteranRecords(UNNAMED_WINS_DAY).map(({ trained_uma, wins, raced }) => [trained_uma, wins, raced])).toEqual([[1, 2, 8], [2, 2, 8], [3, 0, 8]])
		expect(veteranRecords([DAY[1]])).toEqual([])
	})

	it("offers win rates on a post only when a ticket names every win, as the API does", () => {
		expect(hasRaced(DAY, DAY[0].runners)).toBe(true)
		expect(hasRaced([DAY[1], DAY[2]], DAY[0].runners)).toBe(false)
	})

	const race = (winner: number | null, ...places: number[]) =>
		({ ...contentOf(ticketWon(1, [])), skipped: false, races: [{ race: 1, winner, places: places.map((place, position) => ({ position, place })) }] })
	const first = (content: ReturnType<typeof contentOf>) => [content.races[0].winner, content.races[0].places?.map(({ position, place }) => [position, place])]

	it("is named by a 1st, and is a loss once all three are placed without one", () => {
		expect(first(setPlace(race(WINNER_NOT_SAID), 1, 0, 4))).toEqual([WINNER_NOT_SAID, [[0, 4]]])
		expect(first(setPlace(race(WINNER_NOT_SAID, 4), 1, 1, 1))).toEqual([1, [[0, 4], [1, 1]]])
		expect(first(setPlace(race(WINNER_NOT_SAID, 4, 5), 1, 2, 9))).toEqual([null, [[0, 4], [1, 5], [2, 9]]])
	})

	it("keeps the places it can, and none that would make it a loss", () => {
		expect(first(logRace(race(0, 1, 4), 1, WINNER_NOT_SAID))).toEqual([WINNER_NOT_SAID, [[1, 4]]])
		expect(first(logRace(race(null, 4, 5, 9), 1, WINNER_NOT_SAID))).toEqual([WINNER_NOT_SAID, []])
	})

	it("is never the race the places wait on", () => {
		expect(nextRaceToPlace(race(WINNER_NOT_SAID, 4))).toBe(2)
	})
})

describe("win rates", () => {
	it("counts the worked example: a race not run is in no denominator", () => {
		const run = ticket(1, 1, races(0, null, 0, 1))
		expect(tallyRun(run)).toEqual({ wins: 3, raced: 4 })
		const { total, umas } = summarizeRuns([run])
		expect(total).toEqual({ wins: 3, raced: 4 })
		expect(umas).toEqual([
			{ uma: OGURI, trained_uma: null, wins: 2, raced: 4, unnamed: 0 },
			{ uma: MARU, trained_uma: null, wins: 1, raced: 4, unnamed: 0 },
			{ uma: GOLD, trained_uma: null, wins: 0, raced: 4, unnamed: 0 },
		])
		expect(formatRate(total)).toBe("75%")
	})

	it("adds up an uma across tickets, and only the races she ran", () => {
		const swapped: PvpRunRunner[] = [LINEUP[0], LINEUP[1], { position: 2, uma: 44, style: "late" }]
		const { umas } = summarizeRuns([ticket(1, 1, races(2, 2, null)), ticket(1, 2, races(0, null), swapped)])
		expect(umas.find((tally) => tally.uma === GOLD)).toEqual({ uma: GOLD, trained_uma: null, wins: 2, raced: 3, unnamed: 0 })
		expect(umas.find((tally) => tally.uma === OGURI)).toEqual({ uma: OGURI, trained_uma: null, wins: 1, raced: 5, unnamed: 0 })
		expect(umas.find((tally) => tally.uma === 44)).toEqual({ uma: 44, trained_uma: null, wins: 0, raced: 2, unnamed: 0 })
	})

	it("keeps two veterans of one uma, and a runner with none, as separate rows", () => {
		const withVeteran = (veteran: number | null): PvpRunRunner[] => [{ ...LINEUP[0], trained_uma: veteran }]
		const { umas } = summarizeRuns([
			ticket(1, 1, races(0, 0), withVeteran(5)),
			ticket(1, 2, races(null), withVeteran(6)),
			ticket(1, 3, races(0), withVeteran(null)),
		])
		expect(umas).toEqual([
			{ uma: OGURI, trained_uma: 5, wins: 2, raced: 2, unnamed: 0 },
			{ uma: OGURI, trained_uma: null, wins: 1, raced: 1, unnamed: 0 },
			{ uma: OGURI, trained_uma: 6, wins: 0, raced: 1, unnamed: 0 },
		])
	})

	it("shows an en dash when nothing was raced", () => {
		expect(formatRate({ wins: 0, raced: 0 })).toBe("–")
	})

	it("takes a round's best ticket, the game's rule", () => {
		const runs = [ticket(1, 1, races(0, null, null)), ticket(2, 3, races(0, 1, 2, null)), ticket(3, 1, races(null))]
		expect(bestTicketWins(runs, 1)).toBe(3)
		expect(bestTicketWins(runs, 2)).toBe(0)
		expect(runsOf(runs, { round: 2 })).toHaveLength(1)
	})

	it("has no best ticket for a round with nothing raced", () => {
		expect(bestTicketWins([ticket(3, 1, [])], 2)).toBeNull()
	})
})

describe("editing a ticket", () => {
	it("sets, changes and clears a race, keeping race order", () => {
		let raced = setRace([], 3, 1)
		raced = setRace(raced, 1, null)
		expect(raced).toEqual([{ race: 1, winner: null }, { race: 3, winner: 1 }])
		raced = setRace(raced, 3, 2)
		expect(raced).toEqual([{ race: 1, winner: null }, { race: 3, winner: 2 }])
		expect(setRace(raced, 1, undefined)).toEqual([{ race: 3, winner: 2 }])
	})

	it("copies a team's umas, styles, debuffer and veterans into a lineup, in spot order, without the deck", () => {
		expect(
			lineupFromTeam([
				{ position: 1, uma: MARU, style: "front", cards: [{ slot: 1, support_card: 9 }], trained_uma: 7, is_debuffer: true },
				{ position: 0, uma: OGURI, style: "pace", cards: [] },
			])
		).toEqual([
			{ ...LINEUP[0], is_debuffer: false, trained_uma: null },
			{ ...LINEUP[1], is_debuffer: true, trained_uma: 7 },
		])
	})

	it("counts a different debuffer as a different lineup, and a missing flag as no", () => {
		const marked = LINEUP.map((runner) => ({ ...runner, is_debuffer: runner.position === 1 }))
		expect(sameLineup(LINEUP, LINEUP.map((runner) => ({ ...runner, is_debuffer: false })))).toBe(true)
		expect(sameLineup(LINEUP, marked)).toBe(false)
	})

	it("counts a different veteran as a different lineup", () => {
		const withVeteran = LINEUP.map((runner) => ({ ...runner, trained_uma: runner.position === 0 ? 7 : null }))
		expect(sameLineup(LINEUP, LINEUP.map((runner) => ({ ...runner, trained_uma: null })))).toBe(true)
		expect(sameLineup(LINEUP, withVeteran)).toBe(false)
	})

	it("offers the latest EARLIER ticket's lineup for a new one", () => {
		const other = [LINEUP[0]]
		const runs = [ticket(1, 2, [], other), ticket(1, 1, []), ticket(2, 1, [])]
		expect(previousRun(runs, 1, 4)?.runners).toEqual(other)
		expect(previousRun(runs, 1, 4)?.ticket).toBe(2)
		expect(previousRun(runs, 1, 2)?.runners).toEqual(LINEUP)
		expect(previousRun(runs, 1, 1)).toBeNull()
		// The final copies the last ticket of the event.
		expect(previousRun(runs, 5, 1)).toMatchObject({ day: 2, ticket: 1 })
	})

	it("tells a final from a ticket", () => {
		expect(sameSlot({ stage: "final" }, { stage: "final" })).toBe(true)
		expect(sameSlot({ stage: "final" }, { stage: "day", day: 1, ticket: 1 })).toBe(false)
		expect(sameSlot({ stage: "day", day: 1, ticket: 2 }, { stage: "day", day: 1, ticket: 2 })).toBe(true)
	})
})

describe("skipped tickets", () => {
	const skipped = (run: PvpRun): PvpRun => ({ ...run, skipped: true })

	it("tells every state of a ticket apart", () => {
		expect(ticketState(undefined)).toBe("unlogged")
		expect(ticketState(skipped(ticket(1, 1, [], [])))).toBe("skipped")
		expect(ticketState(skipped(ticket(1, 1, races(0, null))))).toBe("stopped")
		expect(ticketState(ticket(1, 1, []))).toBe("started")
		expect(ticketState(ticket(1, 1, races(0, null, 1)))).toBe("started")
		expect(ticketState(ticket(1, 1, races(0, 0, 0, 0, 0)))).toBe("done")
	})

	it("takes a skip back when a race it did not list is logged, and only then", () => {
		const stopped = { ...emptyContent(LINEUP), races: races(0, null), skipped: true }
		expect(logRace(stopped, 3, 1).skipped).toBe(false)
		expect(logRace(stopped, 3, null).skipped).toBe(false)
		// Fixing or clearing a race already listed is still "stopped after".
		expect(logRace(stopped, 2, 1)).toMatchObject({ races: races(0, 1), skipped: true })
		expect(logRace(stopped, 2, undefined)).toMatchObject({ races: races(0), skipped: true })
	})

	it("counts tickets used, stopped ones too, apart from those skipped whole", () => {
		const runs = [
			ticket(1, 1, races(0, 0, 0, 0, 0)),
			skipped(ticket(1, 2, races(0, null))),
			skipped(ticket(1, 3, [], [])),
			ticket(1, 4, []),
		]
		expect(ticketCounts(runs)).toEqual({ used: 2, skipped: 1 })
		// A skip changes no win rate: the unlisted races were never counted.
		expect(summarizeRuns(runs).total).toEqual({ wins: 6, raced: 7 })
	})

	it("lists the tickets of a day with nothing logged", () => {
		expect(unloggedTickets([ticket(1, 2, []), ticket(2, 1, [])], 1)).toEqual([1, 3, 4])
		expect(unloggedTickets([], 3)).toEqual([1, 2, 3, 4])
	})

	it("knows a day is over only once the next has started", () => {
		expect(isPastDay(1, 1)).toBe(false)
		expect(isPastDay(1, 2)).toBe(true)
		expect(isPastDay(2, 2)).toBe(false)
		expect(isPastDay(4, null)).toBe(true)
	})
})

describe("one team for many tickets", () => {
	const days = (from: number) =>
		Array.from({ length: 4 - from + 1 }, (_, index) => from + index).flatMap((day) =>
			[1, 2, 3, 4].map((number) => ({ stage: "day", day, ticket: number }))
		)

	it("takes all sixteen tickets and the Finals before the CM starts", () => {
		expect(unracedSlots([], CM_NOT_STARTED)).toEqual([...days(1), { stage: "final" }])
	})

	it("replaces a lineup with no races, never a raced or skipped ticket, nor a past day", () => {
		const skipped = { ...ticket(3, 2, [], []), skipped: true }
		const lineupOnly = ticket(3, 1, [])
		const slots = unracedSlots([lineupOnly, skipped, ticket(3, 3, races(0)), ticket(2, 1, [])], 3)
		expect(slots).toEqual([
			{ stage: "day", day: 3, ticket: 1 },
			{ stage: "day", day: 3, ticket: 4 },
			...days(4),
			{ stage: "final" },
		])
	})

	it("takes one day whole when it's picked, past or not, and never the Finals", () => {
		const slots = unracedSlots([ticket(1, 2, races(0))], 3, undefined, 1)
		expect(slots).toEqual([1, 3, 4].map((number) => ({ stage: "day", day: 1, ticket: number })))
	})

	it("is the Finals alone once Round 2 has ended", () => {
		expect(unracedSlots([], null)).toEqual([{ stage: "final" }])
	})

	const final = (extra: Partial<PvpRun> = {}): PvpRun => ({ ...ticket(1, 1, []), stage: "final", day: null, ticket: null, ...extra })

	it("still counts a Finals whose league or Round 2 group is said, but not a missed one", () => {
		const said = final({ finals_league: "open", round_two_group: "B" })
		expect(isUnraced(said)).toBe(true)
		expect(unracedSlots([said], null)).toEqual([{ stage: "final" }])
		expect(isUnraced(final({ missed_finals: true }))).toBe(false)
		expect(unracedSlots([final({ missed_finals: true })], null)).toEqual([])
	})

	it("carries the answers into a save", () => {
		expect(contentOf(final({ finals_league: "open", round_two_group: "B", missed_finals: true }))).toMatchObject({ finals_league: "open", round_two_group: "B", missed_finals: true })
		// An API from before the field: not chosen, and still unraced.
		expect(isUnraced(final())).toBe(true)
		expect(contentOf(final())).toMatchObject({ finals_league: "", round_two_group: "", missed_finals: false })
	})

	it("keeps the answers when a Finals result is cleared, and nothing else", () => {
		const logged = contentOf(final({ finals_league: "graded", round_two_group: "A", finals_group: "A", placement: 1, note: "close", team: 3 }))
		expect(clearedContent(logged)).toEqual({ ...emptyContent(), finals_league: "graded", round_two_group: "A" })
		expect(clearedContent({ ...emptyContent(), missed_finals: true })).toEqual({ ...emptyContent(), missed_finals: true })
		// A ticket, a LoH, or a final with nothing said: gone.
		expect(clearedContent(contentOf(ticket(1, 1, races(0))))).toBeNull()
	})

	it("undoes a bulk change without undoing an answer given since", () => {
		const before = contentOf(final({ finals_league: "graded", team: 3 }))
		const now = { ...emptyContent(), finals_league: "open" as const, round_two_group: "B" as const }
		expect(restoredContent(before, now)).toEqual({ ...before, finals_league: "open", round_two_group: "B" })
		expect(restoredContent(null, now)).toBeNull()
	})

	it("says a missed Finals under the placement", () => {
		expect(finalsDetail(final({ missed_finals: true }), "Not logged")).toBe("Did not qualify")
		expect(finalsDetail(final({ finals_group: "A", placement: 2 }), "Not logged")).toBe("Group A")
		expect(finalsDetail(final({ placement: 2 }), "Not logged")).toBe("Group not set")
		expect(finalsDetail(undefined, "Not logged")).toBe("Not logged")
	})

	it("clears a lineup, keeping a ticket only for its note", () => {
		expect(clearLineup(emptyContent(LINEUP))).toBeNull()
		expect(clearLineup({ ...emptyContent(LINEUP), note: "rerolled" })).toMatchObject({ runners: [], note: "rerolled" })
	})
})

describe("the day a CM is on", () => {
	// CM 21 Capricorn Cup's real dates; Round 2 is 48 hours in, the final 120.
	const cm = { start_date: "2026-10-31T22:00:00Z" } as RaceEvent
	const at = (iso: string) => cmDayAt(cm, DEFAULT_CONSTANTS, new Date(iso))

	it("is no day while registration is open, before Round 1 starts", () => {
		// Registration opened 72 hours before the start: 2026-10-28 22:00 UTC.
		expect(at("2026-10-28T22:00:00Z")).toBe(CM_NOT_STARTED)
		expect(at("2026-10-31T21:59:00Z")).toBe(CM_NOT_STARTED)
		expect(isPastDay(1, CM_NOT_STARTED)).toBe(false)
	})

	it("counts 24-hour days from the start", () => {
		expect(at("2026-10-31T22:00:00Z")).toBe(1)
		expect(at("2026-11-01T21:59:00Z")).toBe(1)
		expect(at("2026-11-01T22:00:00Z")).toBe(2)
		expect(at("2026-11-02T22:00:00Z")).toBe(3)
		expect(at("2026-11-04T21:59:00Z")).toBe(4)
	})

	it("is no day once Round 2 has ended: finals registration, then the final", () => {
		// Round 2 starts 48 hours in and runs two days, so it ends 96 hours in.
		expect(DEFAULT_CONSTANTS.cm_round_two_hours).toBe(48)
		expect(at("2026-11-04T22:00:00Z")).toBeNull()
		expect(at("2026-11-05T09:59:00Z")).toBeNull()
		expect(at("2026-11-05T22:00:00Z")).toBeNull()
		expect(isPastDay(4, null)).toBe(true)
	})
})

describe("the CM history", () => {
	const cm = (id: number, start: string) =>
		({ id, event_type: "champions_meeting", name: `Champions Meeting ${id} Cup`, start_date: start, end_date: start }) as RaceEvent
	const events = [cm(20, "2026-10-01T22:00:00Z"), cm(21, "2026-10-31T22:00:00Z")]
	const VETERAN_A: PvpRunRunner[] = [{ position: 0, uma: OGURI, style: "pace", trained_uma: 7 }, ...LINEUP.slice(1)]
	const VETERAN_B: PvpRunRunner[] = [{ position: 0, uma: OGURI, style: "pace", trained_uma: 8 }, ...LINEUP.slice(1)]
	const inEvent = (event: number, run: PvpRun): PvpRun => ({ ...run, event })

	it("groups by event, newest first, with CM Runs' own numbers", () => {
		const runs = [
			inEvent(20, ticket(1, 1, races(0, null, 1))),
			inEvent(21, ticket(1, 1, races(0, 0, 0, 0, null))),
			inEvent(21, ticket(3, 2, races(1, 1))),
			{ ...inEvent(21, ticket(1, 1, races(0))), stage: "final" as const, day: null, ticket: null, placement: 2, finals_group: "A" as const },
		]
		const [newest, older] = eventHistory(runs, events)
		expect(newest.event.id).toBe(21)
		// Days only: 6 wins of 7 races, the Finals race apart.
		expect(newest.total).toEqual({ wins: 6, raced: 7 })
		expect(bestTicketWins(newest.runs, 1)).toBe(4)
		expect(newest.final?.placement).toBe(2)
		expect(older.total).toEqual({ wins: 2, raced: 3 })
	})

	it("leaves out an event that isn't in the list, and an uma that never raced", () => {
		const runs = [inEvent(99, ticket(1, 1, races(0))), inEvent(20, ticket(1, 1, []))]
		const history = eventHistory(runs, events)
		expect(history.map((row) => row.event.id)).toEqual([20])
		expect(history[0].umas).toEqual([])
	})

	it("leaves out an event whose only row is the league or the Round 2 group", () => {
		const answers = (extra: Partial<PvpRun>) => inEvent(20, { ...ticket(1, 1, [], []), stage: "final", day: null, ticket: null, ...extra })
		expect(eventHistory([answers({ finals_league: "graded", round_two_group: "A" })], events)).toEqual([])
		expect(eventHistory([answers({ missed_finals: true })], events)).toHaveLength(1)
	})

	it("adds each veteran up across events, best rate first", () => {
		const runs = [
			inEvent(20, ticket(1, 1, races(0, 0, null), VETERAN_A)),
			inEvent(21, ticket(1, 1, races(0, null), VETERAN_A)),
			inEvent(21, ticket(2, 1, races(0, 0), VETERAN_B)),
		]
		expect(veteranRecords(runs)).toEqual([
			{ uma: OGURI, trained_uma: 8, wins: 2, raced: 2, events: 1 },
			{ uma: OGURI, trained_uma: 7, wins: 3, raced: 5, events: 2 },
		])
	})
})

describe("a League of Heroes", () => {
	const loh = { event_type: "league_of_heroes", start_date: "2027-01-25T22:00:00Z" } as unknown as RaceEvent
	const shape = runShape(loh)
	const at = (iso: string) => runDayAt(loh, DEFAULT_CONSTANTS, new Date(iso), shape)

	it("is thirty tickets in fives, with no rounds", () => {
		expect(shape).toEqual({ days: 6, tickets: 5, rounds: false, places: 12, points: true })
	})

	it("only says whether it's on: a saved ticket can run on any later day", () => {
		expect(at("2027-01-25T21:59:00Z")).toBe(0)
		expect(at("2027-01-25T22:00:00Z")).toBe(1)
		expect(at("2027-01-30T12:00:00Z")).toBe(1)
		expect(at("2027-01-31T21:59:00Z")).toBe(1)
		expect(at("2027-01-31T22:00:00Z")).toBeNull()
		// So nothing is called over until the whole event is.
		expect(isPastDay(1, at("2027-01-30T12:00:00Z"))).toBe(false)
		expect(isPastDay(1, at("2027-01-31T22:00:00Z"))).toBe(true)
	})

	it("numbers tickets straight through and names tabs by them", () => {
		expect([ticketNumber(1, 5, shape), ticketNumber(2, 1, shape), ticketNumber(6, 5, shape)]).toEqual([5, 6, 30])
		expect(dayLabel(2, shape)).toBe("Tickets 6-10")
		expect(dayLabel(2, CM_SHAPE)).toBe("Day 2")
		expect(ticketNumber(2, 1, CM_SHAPE)).toBe(1)
	})

	it("opens on the first tickets with something left to log", () => {
		const firstFive = [1, 2, 3, 4, 5].map((number) => ticket(1, number, races(0, 0, 0, 0, 0)))
		expect(openingTab([], 1, shape)).toBe(1)
		expect(openingTab(firstFive, 1, shape)).toBe(2)
		expect(openingTab(firstFive, null, shape)).toBe("final")
	})

	it("fills every ticket left and leaves the Top 96 out", () => {
		const slots = unracedSlots([], 1, shape)
		expect(slots).toHaveLength(30)
		expect(slots.some((slot) => slot.stage === "final")).toBe(false)
	})

	it("reads each different lineup logged, latest first", () => {
		const others: PvpRunRunner[] = [{ ...LINEUP[0], uma: 99 }, LINEUP[1], LINEUP[2]]
		const runs = [ticket(1, 1, []), ticket(1, 2, [], others), ticket(2, 1, []), ticket(2, 2, [], [])]
		expect(registeredLineups(runs).map((run) => [run.day, run.ticket])).toEqual([[2, 1], [1, 2]])
	})

	it("reads placements past 3rd", () => {
		expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 42, 93, 96].map(ordinal)).toEqual(
			["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "42nd", "93rd", "96th"]
		)
	})

	it("scores a LoH race by places, once all three are placed", () => {
		const runners = [{ position: 0 }, { position: 1 }, { position: 2 }]
		const race = (...places: number[]) => ({ race: 1, winner: null, places: places.map((place, position) => ({ position, place, loss_reason: "" })) })
		expect([1, 2, 3, 4, 5, 6, 12].map(placePoints)).toEqual([100, 60, 40, 30, 20, 10, 10])
		// The plan's worked example: 4th, 1st, 11th.
		expect(racePoints(race(4, 1, 11), runners)).toBe(140)
		expect(racePoints(race(4, 1), runners)).toBeNull()
		const run = { runners, races: [race(4, 1, 11), race(2, 3), { race: 3, winner: 0 }] }
		expect(tallyPoints([run, { runners, races: [] }] as never)).toEqual({ points: 140, scored: 1, tickets: 1 })
		expect(formatPoints(1240)).toBe("1,240")
	})

	it("groups the thousands of a LoH placement", () => {
		expect([1111, 12_345, 1_000_000].map(ordinal)).toEqual(["1,111th", "12,345th", "1,000,000th"])
	})
})


describe("places and Won by (notes/cm-runs-plan-2.md)", () => {
	const runners = [
		{ position: 0, uma: 11, style: "front" as const },
		{ position: 1, uma: 12, style: "pace" as const },
		{ position: 2, uma: 13, style: "end" as const },
	]
	const start = () => emptyContent(runners)

	it("makes 1st the winner, and a place on an unlogged race a loss until someone is 1st", () => {
		let ticket = setPlace(start(), 1, 1, 4)
		expect(ticket.races).toEqual([{ race: 1, winner: null, places: [{ position: 1, place: 4, loss_reason: "" }] }])
		ticket = setPlace(ticket, 1, 0, 1)
		expect(ticket.races[0].winner).toBe(0)
		// A place another of yours held moves; taking 1st away makes it a loss again.
		ticket = setPlace(ticket, 1, 2, 4)
		expect(ticket.races[0].places?.map((place) => [place.position, place.place])).toEqual([[0, 1], [2, 4]])
		ticket = setPlace(ticket, 1, 0, 3)
		expect(ticket.races[0].winner).toBeNull()
	})

	it("keeps a race coherent when its winner is tapped, and a Won by only on a loss", () => {
		let ticket = setPlace(start(), 1, 0, 2)
		ticket = setLostTo(ticket, 1, 99)
		expect(ticket.races[0].lost_to).toBe(99)
		ticket = logRace(ticket, 1, 0)
		expect(ticket.races[0]).toEqual({ race: 1, winner: 0, places: [], lost_to: null })
		// A race that never had places sends none, so the server keeps what it has.
		expect(logRace(start(), 2, 1).races).toEqual([{ race: 2, winner: 1 }])
	})

	it("averages places and counts who beat you", () => {
		const run = {
			runners,
			stage: "day" as const,
			day: 1,
			ticket: 1,
			races: [
				{ race: 1, winner: 0, places: [{ position: 0, place: 1 }, { position: 2, place: 9 }] },
				{ race: 2, winner: null, places: [{ position: 0, place: 2 }, { position: 2, place: 8 }], lost_to: 99 },
				{ race: 3, winner: null, lost_to: 99 },
				{ race: 4, winner: null },
			],
		}
		const places = placeTallies([run])
		expect(places.get("11:")).toMatchObject({ placed: 2, total: 3, top3: 2 })
		expect(places.get("13:")).toMatchObject({ placed: 2, total: 17, top3: 0 })
		expect(beatenBy([run])).toEqual({ umas: [{ uma: 99, losses: 2 }], named: 2 })
	})

	it("counts only the loss reasons with a label, in words, most first", () => {
		const placed = (position: number, place: number, loss_reason: string) => ({ position, place, loss_reason })
		const run = {
			runners,
			races: [
				{ race: 1, winner: null, places: [placed(0, 8, "ProperGround"), placed(1, 2, "Lose"), placed(2, 9, "")] },
				{ race: 2, winner: 1, places: [placed(0, 7, "ProperGround"), placed(1, 1, "Win"), placed(2, 6, "Stamina")] },
				{ race: 3, winner: null, places: [placed(0, 5, "ProperDistance"), placed(1, 4, "Temptaion"), placed(2, 6, "Motivation")] },
				{ race: 4, winner: null, places: [placed(0, 3, "Temptaion"), placed(1, 7, "Temptaion"), placed(2, 8, "Stamina")] },
			],
		}
		const reasons = lossReasons([run])
		// Labelled codes beside an unlabelled one: only the labelled ones show.
		expect(reasons.get("11:")).toEqual([
			{ label: "Ground aptitude", count: 2 },
			{ label: "Distance aptitude", count: 1 },
		])
		// Only Win, Lose, blank or codes nobody has confirmed: no entry, so no "Why she lost" line.
		expect(reasons.get("12:")).toBeUndefined()
		expect(reasons.get("13:")).toBeUndefined()
	})

	it("puts the most recent loss first on a tie, by day, ticket and race", () => {
		const loss = (race: number, lost_to: number) => ({ race, winner: null, lost_to })
		const runs = [
			{ stage: "day" as const, day: 2, ticket: 1, races: [loss(1, 70), loss(4, 80)] },
			{ stage: "day" as const, day: 1, ticket: 4, races: [loss(5, 90)] },
			// The Finals come after every day.
			{ stage: "final" as const, day: null, ticket: null, races: [loss(1, 60)] },
		]
		expect(beatenBy(runs).umas.map((entry) => entry.uma)).toEqual([60, 80, 70, 90])
	})

	it("opens the strips on the first race part-placed or not logged, never a winner-only one", () => {
		const placed = (position: number, place: number) => ({ position, place, loss_reason: "" })
		// Logged before places existed: races 1-2 have winners only, so race 3 opens.
		expect(nextRaceToPlace({ runners, skipped: false, races: [{ race: 1, winner: 0 }, { race: 2, winner: null }] })).toBe(3)
		// Race 1 has one place of three: it stays open.
		expect(nextRaceToPlace({ runners, skipped: false, races: [{ race: 1, winner: 0, places: [placed(0, 1)] }] })).toBe(1)
		// Fully placed races, and a stopped ticket's unlisted races, are done.
		const full = { race: 1, winner: 0, places: [placed(0, 1), placed(1, 4), placed(2, 9)] }
		expect(fullyPlaced(full, runners)).toBe(true)
		expect(nextRaceToPlace({ runners, skipped: true, races: [full] })).toBeNull()
	})
})

/** The rows of "What counts as a win" in notes/gallery-winner-plan.md; the server's copy is backend test_gallery_wins.py. */
describe("a Finals win for a gallery post", () => {
	const final = (extra: Partial<PvpRun> = {}): PvpRun => ({
		kind: "cm", event: 1, stage: "final", day: null, ticket: null, updated_at: "",
		...emptyContent(LINEUP), races: [{ race: 1, winner: 1 }], placement: 1, finals_group: "A", ...extra,
	})
	const post = (extra: object = {}) => ({
		win: null,
		team: [GOLD, OGURI, MARU].map((uma, position) => {
			const { style } = LINEUP.find((runner) => runner.uma === uma)!
			return { position, uma, style, cards: [] }
		}),
		...extra,
	})

	it("reads who won and the group", () => {
		expect(finalsWin([final()])).toEqual({ uma: MARU, group: "A", lineup: LINEUP })
		expect(finalsWin([final({ finals_group: "B" })])?.group).toBe("B")
		expect(finalsWin([final({ finals_group: "", placement: null })])).toMatchObject({ uma: MARU, group: null })
	})

	it("finds none without a winner, against a 2nd or 3rd, or in a ticket or a placement alone", () => {
		expect(finalsWin([final({ races: [{ race: 1, winner: null }] })])).toBeNull()
		expect(finalsWin([final({ races: [] })])).toBeNull()
		expect(finalsWin([final({ placement: 2 })])).toBeNull()
		expect(finalsWin([final({ kind: "loh", races: [], placement: 1 })])).toBeNull()
		expect(finalsWin([{ ...final(), stage: "day", day: 4, ticket: 1 }])).toBeNull()
	})

	it("names the group, or the Finals", () => {
		expect([winPlace("A"), winPlace("B"), winPlace(null)]).toEqual(["Group A", "Group B", "the Finals"])
	})

	it("matches the umas and styles in any order, never a changed one", () => {
		const reordered = [...LINEUP].reverse().map((runner, position) => ({ ...runner, position, is_debuffer: true, trained_uma: 9 }))
		expect(sameUmasAndStyles(LINEUP, reordered)).toBe(true)
		expect(sameUmasAndStyles(LINEUP, LINEUP.map((runner) => ({ ...runner, style: "late" as const })))).toBe(false)
		expect(sameUmasAndStyles(LINEUP, LINEUP.slice(0, 2))).toBe(false)
	})

	it("is offered only on a post of the same team that shows none, from an API that knows wins", () => {
		const win = finalsWin([final()])
		expect(canShowWin(post(), win)).toBe(true)
		expect(canShowWin(post({ win: { group: "A" } }), win)).toBe(false)
		expect(canShowWin(post({ win: undefined }), win)).toBe(false)
		expect(canShowWin(post({ team: post().team.slice(0, 2) }), win)).toBe(false)
		expect(canShowWin(post(), null)).toBe(false)
	})

	it("reads the win a post shows, and takes the mark off a copied member", () => {
		const team = post().team.map((member) => (member.uma === GOLD ? { ...member, won: true } : member))
		expect(shownWin({ win: { group: "B" }, team })).toMatchObject({ uma: GOLD, group: "B" })
		expect(shownWin({ win: null, team })).toBeNull()
		expect(shownWin({ team: post().team })).toBeNull()
		expect(teamMemberOf(team[0])).toEqual({ ...post().team[0], parents: [] })
		expect(teamMemberOf(team[0])).not.toHaveProperty("won")
	})

	it("waits for the Finals of a confirmed meeting", () => {
		const event = { start_date: "2026-10-31T22:00:00Z", is_predicted: false }
		const starts = new Date("2026-10-31T22:00:00Z").getTime() + DEFAULT_CONSTANTS.cm_finals_hours * 3_600_000
		expect(finalsBegun(event, DEFAULT_CONSTANTS, new Date(starts - 1))).toBe(false)
		expect(finalsBegun(event, DEFAULT_CONSTANTS, new Date(starts))).toBe(true)
		expect(finalsBegun({ ...event, is_predicted: true }, DEFAULT_CONSTANTS, new Date(starts))).toBe(false)
	})
})

/** "What a win rate counts" in backend gallery_wins.py; the server's own tests are in test_gallery_wins.py. */
describe("win rates for a gallery post", () => {
	const run = (races: PvpRunRace[], runners = LINEUP): PvpRun => ({
		kind: "cm", event: 1, stage: "day", day: 1, ticket: 1, updated_at: "", ...emptyContent(runners), races,
	})
	const lost = run([{ race: 1, winner: null }])
	const team = LINEUP.map(({ position, uma, style }) => ({ position, uma, style, cards: [] }))
	const others = team.map((member) => ({ ...member, style: "end" as const }))
	const rates = { races: 20, umas: [{ uma: MARU, wins: 12 }, { uma: GOLD, wins: 0 }] }

	it("reads wins of races for one uma, and nothing for one who isn't there", () => {
		expect(winRateText(rates, MARU)).toBe("Won 12 of 20")
		expect(winRateText(rates, GOLD)).toBe("Won 0 of 20")
		expect(winRateText(rates, OGURI)).toBeNull()
		expect([winRateText(null, MARU), winRateText(undefined, MARU)]).toEqual([null, null])
	})

	it("needs one race by the same umas and styles, a ticket's or the Finals', won or lost", () => {
		expect(hasRaced([lost], [...team].reverse())).toBe(true)
		expect(hasRaced([{ ...lost, stage: "final", day: null, ticket: null }], team)).toBe(true)
		expect(hasRaced([run([])], team)).toBe(false)
		expect(hasRaced([run(lost.races, LINEUP.slice(0, 2))], team)).toBe(false)
		expect(hasRaced([lost], others)).toBe(false)
	})

	it("is offered on a post that shows none, once the log is read, from an API that knows them", () => {
		expect(canShowWinRates({ win_rates: null, team }, [lost])).toBe(true)
		expect(canShowWinRates({ win_rates: rates, team }, [lost])).toBe(false)
		expect(canShowWinRates({ team }, [lost])).toBe(false)
		expect(canShowWinRates({ win_rates: null, team }, null)).toBe(false)
	})

	it("goes by the post in the dialog only until the log is read", () => {
		const standing = { win_rates: rates, team }
		expect(offersWinRates(team, null, standing)).toBe(true)
		expect(offersWinRates(others, null, standing)).toBe(false)
		expect(offersWinRates(team, [], standing)).toBe(false)
		expect(offersWinRates(team, [lost], null)).toBe(true)
		expect(offersWinRates(team, null, null)).toBe(false)
		expect(offersWinRates(team, [lost], { team })).toBe(false)
	})
})
