/**
 * Where a marked uma's line goes among the planner's rows (utils/legendLines.ts),
 * and that no banner's row is touched by it.
 */
import { describe, expect, it } from "vitest"
import { withLegendLines, type SheetRow } from "../utils/legendLines"
import { buildPlannerRows, SCENARIO_BANDS_ONLY, type PlannerRow } from "../utils/plannerSections"
import type { Scenario, UserPlannedBanner } from "../types"

const banner = (id: number, start: string | null) => ({
	id, number_of_pulls: 0, banner_support: null, banner_step_up: null,
	banner_uma: { id, name: `Banner ${id}`, banner_timeline: { id, start_date: start, end_date: start } },
}) as unknown as UserPlannedBanner
const scenario = (id: number, start: string, on: number) => ({ id, name: `Scenario ${id}`, start_date: start, banner_timeline: on }) as unknown as Scenario
const ready = (id: number, day: string) => ({ uma: { id }, at: new Date(day).getTime() })

const FEB = banner(1, "2027-02-01T22:00:00Z")
const MAR = banner(2, "2027-03-01T22:00:00Z")
const APR = banner(3, "2027-04-01T22:00:00Z")
const PLAN = buildPlannerRows([FEB, MAR, APR], [], [], SCENARIO_BANDS_ONLY)
const NONE: ReadonlySet<string> = new Set()

const words = (rows: SheetRow<ReturnType<typeof ready>>[]) => rows.map((row) => {
	if (row.kind === "banner") return `banner ${row.index}`
	if (row.kind === "band") return "band"
	return row.kind === "legend" ? `uma ${row.ready.uma.id}` : `${row.isOpen ? "fewer" : `${row.hidden} more`}`
})

describe("the marked umas' lines", () => {
	it("stand before the first banner that starts after her day", () => {
		const umas = [ready(7, "2027-01-10T15:00:00Z"), ready(8, "2027-02-10T15:00:00Z"), ready(9, "2027-03-20T15:00:00Z")]
		expect(words(withLegendLines(PLAN, umas, NONE))).toEqual(["uma 7", "banner 0", "uma 8", "banner 1", "uma 9", "banner 2"])
	})

	it("go by the instant: on a banner's own day, before it opens and after it has", () => {
		expect(words(withLegendLines(PLAN, [ready(7, "2027-03-01T15:00:00Z")], NONE))).toEqual(["banner 0", "uma 7", "banner 1", "banner 2"])
		expect(words(withLegendLines(PLAN, [ready(7, "2027-03-02T15:00:00Z")], NONE))).toEqual(["banner 0", "banner 1", "uma 7", "banner 2"])
	})

	it("come after the last banner when she is ready later than all of them", () => {
		expect(words(withLegendLines(PLAN, [ready(7, "2029-06-03T15:00:00Z")], NONE))).toEqual(["banner 0", "banner 1", "banner 2", "uma 7"])
	})

	it("stand over a scenario's line, or between it and its banner, by the day", () => {
		const banded = buildPlannerRows([FEB, APR], [scenario(5, "2027-03-10T22:00:00Z", 99)], [], SCENARIO_BANDS_ONLY)
		expect(words(withLegendLines(banded, [ready(7, "2027-03-01T15:00:00Z"), ready(8, "2027-03-20T15:00:00Z")], NONE)))
			.toEqual(["banner 0", "uma 7", "band", "uma 8", "banner 1"])
	})

	it("are not put before a banner with no date", () => {
		const undated = buildPlannerRows([FEB, banner(4, null)], [], [], SCENARIO_BANDS_ONLY)
		expect(words(withLegendLines(undated, [ready(7, "2027-03-20T15:00:00Z")], NONE))).toEqual(["banner 0", "banner 1", "uma 7"])
	})

	it("are none in a plan with no banner", () => {
		expect(withLegendLines([], [ready(7, "2027-03-20T15:00:00Z")], NONE)).toEqual([])
	})
})

describe("more than three in one place", () => {
	const days = (count: number, month = "02") => Array.from({ length: count }, (_, index) => ready(10 + index, `2027-${month}-1${index}T15:00:00Z`))

	it("three show in full, four fold to the first and a button", () => {
		expect(words(withLegendLines(PLAN, days(3), NONE))).toEqual(["banner 0", "uma 10", "uma 11", "uma 12", "banner 1", "banner 2"])
		expect(words(withLegendLines(PLAN, days(4), NONE))).toEqual(["banner 0", "uma 10", "3 more", "banner 1", "banner 2"])
	})

	it("one group opened leaves another folded, after the last banner too", () => {
		const umas = [...days(4), ...days(4, "05").map((one) => ({ ...one, uma: { id: one.uma.id + 10 } }))]
		const folded = withLegendLines(PLAN, umas, NONE)
		const button = folded.find((row) => row.kind === "legend-more")
		const open = withLegendLines(PLAN, umas, new Set([button?.kind === "legend-more" ? button.group : ""]))
		expect(words(open)).toEqual(["banner 0", "uma 10", "uma 11", "uma 12", "uma 13", "fewer", "banner 1", "banner 2", "uma 20", "3 more"])
	})
})

describe("the banners' rows", () => {
	const umas = [ready(7, "2027-01-10T15:00:00Z"), ready(8, "2027-02-10T15:00:00Z"), ready(9, "2029-03-20T15:00:00Z")]
	const own = (rows: SheetRow<(typeof umas)[number]>[]) => rows.filter((row): row is PlannerRow => row.kind === "banner" || row.kind === "band")

	it("are the very rows that went in, each with the index its numbers are read by", () => {
		const out = own(withLegendLines(PLAN, umas, NONE))
		expect(out).toHaveLength(PLAN.length)
		out.forEach((row, index) => expect(row).toBe(PLAN[index]))
	})

	it("leave a line where it was, by the same key, when the banner over or under it is deleted", () => {
		const keysAfter = (banners: UserPlannedBanner[]) =>
			withLegendLines(buildPlannerRows(banners, [], [], SCENARIO_BANDS_ONLY), umas, NONE).flatMap((row) => (row.kind === "legend" ? [row.key] : []))
		const before = keysAfter([FEB, MAR, APR])
		expect(new Set(before).size).toBe(3)
		for (const left of [[MAR, APR], [FEB, APR], [FEB]]) expect(keysAfter(left)).toEqual(before)
	})
})
