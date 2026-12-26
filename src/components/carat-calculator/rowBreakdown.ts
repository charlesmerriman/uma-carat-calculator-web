/**
 * "Where this comes from" for a planner row (notes/data-lab-plan.md, PR 11):
 * the three things a row's figure is made of, as a plain function, so the
 * card (RowBreakdown.tsx) only draws and the tests run the code that ships.
 *
 *   what the account holds now
 * + the income by the banner's end     (the engine's own breakdown; or by
 *                                       the date its row is counted to)
 * - what the banners before it spend   (the rows' own spend, in walk order)
 * = the row's figure
 *
 * NEVER A SECOND SUM. Nothing here works income or spending out again:
 * - the income is `incomeBreakdownTo(end)`, whose totals are bit-identical
 *   to the `incomeTo(end)` the row was built from (income-engine.md);
 * - the spending is each earlier row's `freeCaratsSpent` / `ticketsSpent`,
 *   the figures the hook already answered (hooks/useBannerResources.ts),
 *   added in the walk's own order (`projectionWalkOrder`), skipping rows left
 *   out of the projection exactly as the hook's loop does.
 * Then it CHECKS that the three come to the row's figure (`agrees`). The
 * card lists the parts only when they do: a breakdown that does not add up
 * to the number beside it would be worse than none. (They can differ for a
 * moment: the row was worked out at one instant and this at a later one, and
 * a reward that opens in between moves from "income" to "already paid".)
 *
 * Three balances, the ones the engine spends in a plain line: free carats
 * (the row's "Carat Est."), uma tickets and support tickets. Paid carats are
 * left out on purpose: they are floored at zero and banners outside the plan
 * spend them too, so they do not add up in three lines.
 *
 * WHO SEES IT. `breakdownIsOpen` is the one switch (decision 14 of the plan:
 * Admin view only for now). The PR that opens it to players changes that one
 * line and nothing else.
 */

import { startOfDay } from "date-fns"
import type { BannerResources } from "../../hooks/bannerResources"
import type { UserPlannedBanner } from "../../types"
import { plannedBannerTarget, plannedBannerTimeline } from "../../utils/bannerHelpers"
import { countedAt, createIncomeProjection, isCharged, projectionWalkOrder, type IncomePart, type IncomeProjectionParams } from "../../utils/incomeProjection"
import { projectionAnchor } from "../../utils/projectionAnchor"
import { INCOME_LABELS } from "../admin/incomeLines"

/** Is the breakdown offered on a planner row? Today: only in Admin view. */
export function breakdownIsOpen(adminView: boolean): boolean {
	return adminView
}

export type BreakdownBalance = "carats" | "umaTickets" | "supportTickets"

/** Each balance's name on its tab, and which of the engine's fields it reads. */
export const BALANCES: ReadonlyArray<{ key: BreakdownBalance; label: string; total: string; field: "freeCarats" | "umaTickets" | "supportTickets" }> = [
	{ key: "carats", label: "Carats", total: "Carat Est.", field: "freeCarats" },
	{ key: "umaTickets", label: "Uma tickets", total: "Uma tickets", field: "umaTickets" },
	{ key: "supportTickets", label: "Support tickets", total: "Support tickets", field: "supportTickets" },
]

export interface BreakdownLine {
	key: string
	name: string
	amount: number
	/** A recurring part's "25 days × 96.43", when the engine's working adds up to the part. */
	working: string | null
	/** A dated part's entries that pay into this balance. */
	entries: Array<{ at: Date; name: string; amount: number }>
}

export interface BreakdownSide {
	held: number
	income: number
	lines: BreakdownLine[]
	spentTotal: number
	spent: Array<{ index: number; name: string; amount: number }>
	/** The row's own figure, from the hook. */
	total: number
	/** held + income - spent comes to `total`. The card lists parts only when true. */
	agrees: boolean
}

export interface RowBreakdownModel {
	title: string
	/** What the row is counted to: the banner's end as the API wrote it, or the date the row chose. */
	end: string
	sides: Record<BreakdownBalance, BreakdownSide>
}

export type BreakdownInputs = Omit<IncomeProjectionParams, "now"> & { userPlannedBannerData: UserPlannedBanner[] }

/** Up to two decimals: the daily rate is 96.43, a count is whole. */
const figure = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 })

/** The working's terms that pay into one balance: "25 days × 96.43". Null when none do. */
function workingText(part: IncomePart, field: "freeCarats" | "umaTickets" | "supportTickets"): string | null {
	const terms = (part.working?.terms ?? []).filter((term) => term.pays === field && term.count > 0 && term.each > 0)
	if (terms.length === 0) return null
	return terms.map((term) => `${figure(term.count)} ${term.unit[term.count === 1 ? 0 : 1]} × ${figure(term.each)}`).join(" + ")
}

/**
 * The breakdown of row `index`, or null when the row has no end date yet (no
 * banner picked) or has already ended. `rows` is the hook's answer, positional against the plan,
 * and `clock` the instant it was worked out from (BannerProjection.now), or the parts can miss the row.
 */
export function rowBreakdown(index: number, inputs: BreakdownInputs, rows: readonly BannerResources[], clock?: Date): RowBreakdownModel | null {
	const { userPlannedBannerData, ...projection } = inputs
	const { now } = projectionAnchor(projection.userStatsData, clock)
	const walk = projectionWalkOrder(userPlannedBannerData, now)
	const place = walk.findIndex((entry) => entry.index === index)
	const row = rows[index]
	if (place < 0 || !row) return null
	const entry = walk[place]
	const timeline = plannedBannerTimeline(entry.banner)
	if (!timeline?.end_date) return null
	// A banner that has ended shows zeros on its row: there is nothing to break down. The row's own
	// test (utils/bannerRowFigures.ts): one ending today, on the viewer's clock, still shows an estimate.
	if (entry.endDate.getTime() < startOfDay(now).getTime()) return null
	const breakdown = createIncomeProjection({ ...projection, now }).incomeBreakdownTo(countedAt(entry))
	// The banners charged before this one, as the hook's loop charges them.
	const earlier = walk.slice(0, place).filter(isCharged)
	const stats = projection.userStatsData

	const side = (field: "freeCarats" | "umaTickets" | "supportTickets", held: number, total: number): BreakdownSide => {
		const lines: BreakdownLine[] = breakdown.parts
			.filter((part) => part[field] !== 0)
			.map((part) => ({
				key: part.key,
				name: INCOME_LABELS[part.key] ?? part.key,
				amount: part[field],
				working: workingText(part, field),
				entries: (part.entries ?? []).filter((item) => item[field] !== 0).map((item) => ({ at: item.at, name: item.name, amount: item[field] })),
			}))
		const spent = earlier
			.map((before) => {
				const resources = rows[before.index]
				const isUma = plannedBannerTarget(before.banner).type === "Uma"
				// `ticketsSpent` is the row's own kind of ticket: uma tickets on an uma banner, support tickets on any other.
				const amount = !resources ? 0 : field === "freeCarats" ? resources.freeCaratsSpent : (field === "umaTickets") === isUma ? resources.ticketsSpent : 0
				return { index: before.index, name: plannedBannerTimeline(before.banner)?.name ?? "A banner", amount }
			})
			.filter((item) => item.amount !== 0)
		// Added in the walk's order, like the hook's running total, so the same floats come out.
		const spentTotal = spent.reduce((sum, item) => sum + item.amount, 0)
		const income = breakdown.totals[field]
		return { held, income, lines, spent, spentTotal, total, agrees: Math.round(held + income - spentTotal) === Math.round(total) }
	}

	return {
		title: timeline.name,
		end: entry.counted ? entry.counted.at.toISOString() : timeline.end_date,
		sides: {
			carats: side("freeCarats", stats.current_carat || 0, row.freeCarats),
			umaTickets: side("umaTickets", stats.uma_ticket || 0, row.umaTickets),
			supportTickets: side("supportTickets", stats.support_ticket || 0, row.supportTickets),
		},
	}
}
