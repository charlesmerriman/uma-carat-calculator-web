import type { UserPlannedBanner } from "../types"
import type { BannerResources, PullSources } from "../hooks/bannerResources"
import {
	countedFreePulls,
	getPaidCountStatus,
	getPullCountStatus,
	getReservedStatus,
	plannedBannerTimeline,
} from "./bannerHelpers"
import { paidKind } from "./paidBanner"
import type { PaidKind } from "./paidBanner"
import { endedBefore } from "./projectionAnchor"
import { pullsAlreadyMade } from "./rowOptions"
import type { PullCountStatus, ReservedFunding } from "./bannerHelpers"

/** One box of a row's derived-stats strip. */
export interface BannerRowStat {
	label: string
	value: string
	title: string
	valueClass?: string
}

/**
 * What a planner row SHOWS, worked out from its resources.
 *
 * Lifted out of BannerRow so the share picture (PlanPicture) reads the
 * same function: a picture of a plan that showed one number while the sheet
 * showed another would be worse than no picture. Pure; `now` is passed in.
 *
 * The pull economics themselves are useBannerResources' (applyPullStrategy).
 * This only applies what the row adds on top: the "Passed" gate for a banner
 * that has ended, the carat estimates floored to tens, and the four stat boxes.
 */
export interface BannerRowFigures {
	/** Ended before the start of today (local midnight, the projection's anchor). */
	bannerHasEnded: boolean
	maxPossiblePulls: number | "Passed"
	maxPossibleSteps: number | "Passed"
	/** The pull and step ceilings as numbers: 0 for a banner that has ended. */
	pullUpperBound: number
	stepUpperBound: number
	displayFreeCarats: number
	displayPaidCarats: number
	ticketPulls: number
	paidPulls: number
	/** The free pulls the row counts on: all that are left, or on one counted to its start, those out by then. */
	freePulls: number
	/** Copies actually paid for; a passed banner funds nothing. */
	reservedFunding: ReservedFunding
	fundedReservedCopies: number
	reservedStatus: PullCountStatus
	/** Pulls already made on this banner (a row option); always 0 on a step-up. */
	alreadyMade: number
	/** The pulls (or steps) field's colour: ok, neutral or over. */
	countStatus: PullCountStatus
	/** The derived-stats strip, in order. Both of BannerRow's layouts render it. */
	stats: BannerRowStat[]
}

/**
 * The first box on an uma or support row: the pulls that cost no free carats,
 * split by where they come from. Free pulls are always there; tickets and paid
 * only when the plan uses them, so a player who never pays reads
 * "Free/Tickets", and one with neither reads "Free Pulls". The label, the
 * value and the title are built from ONE list, so they can't name different
 * parts.
 */
function pullSplitStat(
	sources: PullSources,
	counts: { free: number; tickets: number; paid: number }
): BannerRowStat {
	const parts = [
		{ word: "Free", count: counts.free, means: "the banner's free pulls" },
		...(sources.tickets ? [{ word: "Tickets", count: counts.tickets, means: "matching tickets" }] : []),
		...(sources.paid ? [{ word: "Paid", count: counts.paid, means: "pulls funded by paid carats" }] : []),
	]
	const means = parts.map((part) => part.means)
	// "a", "a and b", "a, b, and c".
	const list =
		means.length < 3 ? means.join(" and ") : `${means.slice(0, -1).join(", ")}, and ${means[means.length - 1]}`
	return {
		label: parts.length === 1 ? "Free Pulls" : parts.map((part) => part.word).join("/"),
		// Unspaced slashes, matching formatDate's a/b/c. No thousands
		// separators: these are small counts and commas would collide.
		value: parts.map((part) => part.count).join("/"),
		title: `Pulls you don't pay free carats for: ${list}`,
	}
}

/** The first box on a paid row: how far up the ladder it gets, or what it costs. */
function paidFirstStat(kind: PaidKind, resources: BannerResources): BannerRowStat {
	switch (kind) {
		case "step_up":
			return {
				label: "Step #",
				// "5x2-3" is two completed banners plus three steps into a third.
				value: resources.stepLabel ?? "0",
				title: "How far up the ladder this plan reaches. 5xN means N completed banners; a trailing -r is r steps into the next one",
			}
		case "scout":
			return {
				label: "Cost",
				value: resources.paidCaratsSpent.toLocaleString(),
				title: "Paid carats these scouts cost",
			}
		case "stamp":
			// The most, since a finished banner stops early. The strip has the average.
			return {
				label: "Max Cost",
				value: resources.paidCaratsSpent.toLocaleString(),
				title: "Paid carats set aside for these pulls. You keep what is left if the third sheet fills sooner",
			}
	}
}

/** The last box on a paid row. */
const PAID_MOST: Record<PaidKind, Pick<BannerRowStat, "label" | "title">> = {
	step_up: {
		label: "Max Steps",
		title: "The most steps you could climb here before your paid carats or the campaign's banners run out",
	},
	scout: {
		label: "Max Scouts",
		title: "The most scouts you could buy here before your paid carats or the scouts on sale run out",
	},
	stamp: {
		label: "Max Pulls",
		title: "The most pulls your paid carats could buy here. The banner never takes more than 170",
	},
}

/**
 * A carat estimate as it is SHOWN: down to the nearest ten. Flooring rather
 * than rounding to nearest avoids overstating: rounding 145 up to 150 would
 * imply a pull is affordable while "Max Pulls" (which floors 145/150 to 0)
 * says it isn't. Presentation only: the raw balances still drive the maths.
 * Shared by everything that shows a row's figure (the row, its breakdown, its
 * dot on the forecast), so all of them say one number.
 */
export const shownCarats = (carats: number): number => Math.floor(carats / 10) * 10

export function bannerRowFigures(
	plannedBanner: UserPlannedBanner,
	resources: BannerResources,
	/** The projection's plan-wide answer. Required, so no caller's labels can drift from the sheet's. */
	pullSources: PullSources,
	isStepUp: boolean,
	/** The instant `resources` were worked out from (BannerProjection.now). */
	now: Date
): BannerRowFigures {
	// Over before the balances are from, the rule the engine charges by, so a
	// row never reads "Passed" while its pulls still come off the ones after it.
	const endDate = plannedBannerTimeline(plannedBanner)?.end_date
	const bannerHasEnded =
		!!endDate && endedBefore(new Date(endDate), now)

	const maxPossiblePulls: number | "Passed" = bannerHasEnded ? "Passed" : resources.maxPossiblePulls
	// A step-up row's engine fields are optional (absent on every other kind),
	// so the fallback is 0 rather than a non-null assertion.
	const maxPossibleSteps: number | "Passed" = bannerHasEnded ? "Passed" : resources.maxPossibleSteps ?? 0
	const pullUpperBound = typeof maxPossiblePulls === "number" ? maxPossiblePulls : 0
	const stepUpperBound = typeof maxPossibleSteps === "number" ? maxPossibleSteps : 0

	// A passed banner shows 0: its resources were spent or expired.
	const toDisplayCarats = (carats: number): number => (bannerHasEnded ? 0 : shownCarats(carats))
	const displayFreeCarats = toDisplayCarats(resources.freeCarats)
	const displayPaidCarats = toDisplayCarats(resources.paidCarats)

	// Straight from the strategy's breakdown, which already resolved which ticket
	// type matches this banner. Zeroed for a passed banner, like the carats.
	const { tickets: ticketPulls, paidPulls } = bannerHasEnded
		? { tickets: 0, paidPulls: 0 }
		: resources.maxPullBreakdown

	const reservedFunding = bannerHasEnded
		? { selectors: 0, crystals: 0, unfunded: 0 }
		: resources.reservedFunding
	const fundedReservedCopies = reservedFunding.selectors + reservedFunding.crystals
	const reservedStatus = getReservedStatus(reservedFunding)

	// number_of_pulls carries STEPS on a step-up row (step-up.md).
	const plannedCount = plannedBanner.number_of_pulls
	const alreadyMade = isStepUp ? 0 : pullsAlreadyMade(plannedBanner)
	const kind = paidKind(plannedBanner.banner_step_up)
	const countStatus = isStepUp
		? getPaidCountStatus(kind, plannedCount, stepUpperBound)
		: getPullCountStatus(plannedCount, pullUpperBound, alreadyMade)

	const freePulls = countedFreePulls(plannedBanner, now)

	// Labels follow the source spreadsheet ("Carat Est.", "Free/Tickets/Paid"), so
	// players coming from the sheet read the same words; `title` is the long form.
	// Two boxes say something different on a paid row, which is how the sheet's
	// header swaps (Max Pulls to Max Steps, Misc Pulls to Step #) land per row
	// without touching the shared header. Plain strings, never NumberFlow (web
	// #156 tried it and lagged 20-row plans; reverted 2026-10-22).
	const stats: BannerRowStat[] = [
		isStepUp
			? paidFirstStat(kind, resources)
			: pullSplitStat(pullSources, { free: freePulls, tickets: ticketPulls, paid: paidPulls }),
		{
			label: "Carat Est.",
			value: displayFreeCarats.toLocaleString(),
			title: "Estimated free (earned) carats available for this banner",
			valueClass: "text-brand",
		},
		{
			label: "Paid Carat Est.",
			value: displayPaidCarats.toLocaleString(),
			title: "Estimated paid (purchased) carats available for this banner",
			valueClass: "text-brand",
		},
		isStepUp
			? { ...PAID_MOST[kind], value: String(maxPossibleSteps) }
			: {
					label: "Max Pulls",
					value: String(maxPossiblePulls),
					title: "The most pulls this banner could support if every available resource went into it",
				},
	]

	return {
		bannerHasEnded,
		maxPossiblePulls,
		maxPossibleSteps,
		pullUpperBound,
		stepUpperBound,
		displayFreeCarats,
		displayPaidCarats,
		ticketPulls,
		paidPulls,
		freePulls,
		reservedFunding,
		fundedReservedCopies,
		reservedStatus,
		alreadyMade,
		countStatus,
		stats,
	}
}
