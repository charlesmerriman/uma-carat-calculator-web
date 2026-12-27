/**
 * Logged CM Runs results in the projection (utils/raceResults.ts): the amount
 * of a payout changes, and never which payouts count. The figures are
 * notes/run-carats-plan.md's, Design 4, worked out there by hand.
 */
import { describe, expect, it } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { averageMonthlyIncome } from "../hooks/useAverageMonthlyIncome"
import { projectBannerResources } from "../hooks/useBannerResources"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import {
	CHAMPION, CM_RANKS, FINALS_MISSED, FINALS_SECOND, LOGGED_DAYS, MEETING_ID, NONE, PAYOUTS, PISCES_CUP, finalsRow, loggedDay,
} from "../test/loggedMeeting"
import type { IncomeLedgerRow, UserPlannedBanner, UserStats } from "../types"
import type { PvpRun } from "../types/pvpRun"
import { createIncomeProjection } from "../utils/incomeProjection"
import { projectionAnchor } from "../utils/projectionAnchor"
import { withoutSkippedRaces } from "../utils/raceParticipation"
import { countsStartedMeeting, withLoggedResults } from "../utils/raceResults"

const OPENED = new Date("2026-12-24T12:00:00Z")
const DEC_19 = "2026-12-19T12:00:00Z"
/** A banner end well after the meeting. */
const LATER = new Date("2027-01-28T21:59:59Z")
const LEDGER = [PISCES_CUP]

const logged = (runs: PvpRun[], ledger: IncomeLedgerRow[] = LEDGER, now = OPENED) =>
	withLoggedResults(ledger, runs, DEFAULT_CONSTANTS, CM_RANKS, now)
const stats = (extra: Partial<UserStats> = {}): UserStats => ({ ...DEFAULT_GUEST_STATS, champions_meeting_rank: CHAMPION.id, ...extra })
const inputs = (incomeLedger: IncomeLedgerRow[], userStatsData: UserStats) => ({
	userStatsData, incomeLedger, constants: DEFAULT_CONSTANTS, championsMeetingRankData: CM_RANKS,
	clubRankData: [], teamTrialsRankData: [], leagueOfHeroesRankData: [], anniversaryEventData: [], userPlannedPurchaseData: [], careerPeriods: null,
})

/** What the projection counts for Champions Meetings by `end`: [carats, uma tickets, support tickets]. */
const counted = (runs: PvpRun[], { end = LATER, now = OPENED, ...extra }: Partial<UserStats> & { end?: Date; now?: Date } = {}) => {
	const projection = createIncomeProjection({ ...inputs(logged(runs, LEDGER, now), stats(extra)), now })
	const part = projection.incomeBreakdownTo(end).parts.find((each) => each.key === "champions_meeting")!
	// The breakdown's own list adds up to the part it is under.
	expect(part.entries!.reduce((sum, entry) => sum + entry.freeCarats, 0)).toBe(part.freeCarats)
	return [part.freeCarats, part.umaTickets, part.supportTickets]
}
const EXAMPLE = [...LOGGED_DAYS, FINALS_SECOND]
const since = { balances_at: DEC_19 }

describe("balances from Dec 19, 12:00 UTC, opened on Dec 24", () => {
	it.each<[string, PvpRun[], number[]]>([
		["nothing logged", [], [3170, 5, 5]],
		["Day 2 alone", [...loggedDay(2, [5, 4, 4, 2]), finalsRow()], [3160, 5, 5]],
		["Days 2 and 3, and one ticket of Day 4 missing", [...LOGGED_DAYS, finalsRow()], [3185, 5, 5]],
		["those and the Finals, 2nd", EXAMPLE, [2485, 4, 4]],
		["those and a missed Finals", [...LOGGED_DAYS, FINALS_MISSED], [685, 0, 0]],
		["Day 4 whole too, its last ticket skipped", [...LOGGED_DAYS, ...loggedDay(4, [null, null, null, null]).slice(3), FINALS_SECOND], [2380, 4, 4]],
	])("%s", (_name, runs, expected) => {
		expect(counted(runs, since)).toEqual(expected)
	})

	it("moves the planner row, and the tiles, by exactly that much", () => {
		const banner = { id: 1, number_of_pulls: 0, reserved_copies: 0, banner_uma: {
			id: 1, name: "January", admin_comments: "", umas: [], free_pulls: 0, is_recommended: false,
			banner_timeline: { id: 1, name: "January", start_date: "2027-01-10T22:00:00Z", end_date: LATER.toISOString() },
		} } as unknown as UserPlannedBanner
		const read = (runs: PvpRun[]) => {
			const data = inputs(logged(runs), stats({ ...since, current_carat: 10_000 }))
			const [row] = projectBannerResources({ ...data, userPlannedBannerData: [banner], now: OPENED }).rows
			return { row: [row.freeCarats, row.umaTickets, row.supportTickets], tile: averageMonthlyIncome(data, OPENED).carats }
		}
		const [typical, second, missed] = [[], EXAMPLE, [...LOGGED_DAYS, FINALS_MISSED]].map(read)
		expect(second.row).toEqual([typical.row[0] - 685, typical.row[1] - 1, typical.row[2] - 1])
		expect(missed.row).toEqual([typical.row[0] - 2485, typical.row[1] - 5, typical.row[2] - 5])
		expect(missed.tile).toBeLessThan(second.tile)
		expect(second.tile).toBeLessThan(typical.tile)
	})

	it("counts a payout by its own instant, as ever: a banner ending mid-meeting gets the days paid by then", () => {
		// To Dec 21, 21:59: Days 2 and 3. A second after Day 4's reset it has Day 4 too, still typical.
		expect(counted(EXAMPLE, { ...since, end: new Date("2026-12-21T21:59:59Z") })).toEqual([415, 0, 0])
		expect(counted(EXAMPLE, { ...since, end: new Date("2026-12-21T22:00:01Z") })).toEqual([685, 0, 0])
	})

	it("counts a day once however the balance date moves: in the balance, or here", () => {
		// From before the meeting every payout counts, and each reset passed takes its own amount off.
		const whole = 120 + 120 + 295 + 270 + 1800
		const dates: Array<[string, number]> = [
			["2026-12-18T21:59:59Z", whole], ["2026-12-18T22:00:01Z", whole - 120], ["2026-12-19T22:00:01Z", whole - 240],
			["2026-12-20T22:00:01Z", whole - 535], ["2026-12-21T22:00:01Z", 1800], ["2026-12-23T22:00:01Z", 0],
		]
		for (const [balances_at, carats] of dates) expect(counted(EXAMPLE, { balances_at })[0], balances_at).toBe(carats)
	})
})

describe("no balance date, the same meeting opened each day at 12:00 UTC", () => {
	it.each([
		["2026-12-19", 3170, 3170],
		["2026-12-20", 3040, 3040],
		["2026-12-21", 2770, 2770],
		["2026-12-22", 2500, 0],
		["2026-12-23", 2500, 0],
		["2026-12-24", 0, 0],
	])("%s: %i typical, %i once a missed Finals is tapped", (date, typical, missed) => {
		const now = new Date(`${date}T12:00:00Z`)
		// What they could have logged by noon: the days before today's.
		const over = LOGGED_DAYS.filter((run) => new Date(PAYOUTS[run.day! - 1]).getTime() + 86_400_000 <= now.getTime())
		expect(counted([], { now })[0]).toBe(typical)
		expect(counted([...over, finalsRow()], { now })[0]).toBe(typical)
		// Day 4 opened on the 21st, so from the 22nd only the Finals are left.
		const saidMissed = date >= "2026-12-22" ? [...over, FINALS_MISSED] : over
		expect(counted(saidMissed, { now })[0]).toBe(missed)
	})
})

describe("what a logged result can't do", () => {
	it("leaves the ledger itself alone when there is nothing whole to add", () => {
		expect(logged([])).toBe(LEDGER)
		expect(logged([finalsRow()])).toBe(LEDGER)
		// No league said: nothing is known, whatever was won.
		expect(logged(LOGGED_DAYS)).toBe(LEDGER)
		// Another meeting's, and a League of Heroes with the same id.
		expect(logged(EXAMPLE.map((run) => ({ ...run, event: 70 })))).toBe(LEDGER)
		expect(logged(EXAMPLE.map((run) => ({ ...run, kind: "loh" as const })))).toBe(LEDGER)
		const loh = [{ ...PISCES_CUP, kind: "league_of_heroes" as const }]
		expect(logged(EXAMPLE, loh)).toBe(loh)
	})

	it("counts nothing for a meeting that hasn't started, one from before CM 5, or one paid in a single day by an older API", () => {
		expect(logged(EXAMPLE, LEDGER, new Date("2026-12-18T21:00:00Z"))).toBe(LEDGER)
		const early = [{ ...PISCES_CUP, event_number: 4 }]
		expect(logged(EXAMPLE, early)).toBe(early)
		const old = [{ ...PISCES_CUP, payouts: undefined }]
		expect(logged(EXAMPLE, old)).toBe(old)
	})

	it("never lists a meeting twice, and touches no other row", () => {
		const other = { ...PISCES_CUP, source_id: MEETING_ID + 1, event_number: 24 }
		const rows = logged(EXAMPLE, [PISCES_CUP, other])
		expect(rows.map((row) => row.source_id)).toEqual([MEETING_ID, MEETING_ID + 1])
		expect(rows[1]).toBe(other)
		expect(PISCES_CUP.logged_carats).toBeUndefined()
	})

	it("counts nothing for a meeting the player isn't taking part in", () => {
		const entered = withoutSkippedRaces(LEDGER, { champions_meeting: [MEETING_ID] })
		expect(logged(EXAMPLE, entered)).toEqual([])
	})

	it("counts a logged day with no finish picked, and nothing for the rest", () => {
		for (const champions_meeting_rank of [null, NONE.id]) {
			expect(counted(EXAMPLE, { ...since, champions_meeting_rank })).toEqual([120 + 295 + 1800, 4, 4])
			expect(counted([], { ...since, champions_meeting_rank })).toEqual([0, 0, 0])
		}
	})
})

describe("when the runs are asked for", () => {
	const asks = (now: string, balances_at: string | null = null, ledger: IncomeLedgerRow[] = LEDGER) => {
		const clock = new Date(now)
		return countsStartedMeeting(ledger, projectionAnchor(stats({ balances_at }), clock).racesFrom, clock)
	}

	it("only while a started meeting still pays after the balances' date", () => {
		expect(asks("2026-12-18T21:00:00Z")).toBe(false)
		expect(asks("2026-12-18T23:00:00Z")).toBe(true)
		expect(asks("2026-12-23T23:00:00Z")).toBe(true)
		expect(asks("2026-12-24T12:00:00Z")).toBe(false)
		expect(asks("2026-12-24T12:00:00Z", DEC_19)).toBe(true)
		expect(asks("2026-12-26T12:00:00Z", "2026-12-24T12:00:00Z")).toBe(false)
		expect(asks("2026-12-24T12:00:00Z", DEC_19, [])).toBe(false)
	})
})
