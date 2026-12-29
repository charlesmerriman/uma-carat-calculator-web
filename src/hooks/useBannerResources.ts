/**
 * The ledger-based income engine.
 *
 * WHY IT LOOKS LIKE THIS
 * ----------------------
 * It replaced an incremental WALK, deleted 2026-08-18: a cursor stepped banner
 * to banner accruing income into chained half-open `(prevEnd, thisEnd]` windows.
 * Every income source needed its own occurrence counter and every counter had to
 * tile — `(a,b] + (b,c] === (a,c]` — or totals drifted with how many banners the
 * user planned. That requirement produced a long run of drift bugs against the
 * source spreadsheet. Do not reintroduce per-window accumulation.
 *
 * This engine does what the sheet does. Income for a banner is an ABSOLUTE
 * cumulative total from today to one date per row, that banner's own end unless
 * the row's "Count to" says otherwise (countedAt; see
 * ./utils/cumulativeIncome and ./utils/incomeLedger), computed independently of
 * every other banner. Spend is then subtracted as a running total of what the
 * banners resolving earlier committed — the sheet's `AW42`, a self-join over the
 * banner rows.
 *
 * The consequence worth internalising: **banner order no longer affects income
 * at all.** It only decides who has already spent by the time a given banner is
 * reached. That is why this is still a single forward pass and not something
 * quadratic — it just carries spend rather than income.
 *
 * Returns `BannerResources[]`, positionally aligned with
 * `userPlannedBannerData`. `useBannerProjection` returns the same rows plus
 * what the BACKGROUND banners spent (see utils/backgroundDailyPulls): the
 * daily pulls on banners outside the plan, which take paid carats in the same
 * walk but have no row to show them on. The forecast chart draws those. It
 * also answers which kinds of pull the plan uses at all (`pullSources`), so
 * the rows' first box can leave out the ones it doesn't.
 */

import { useMemo } from "react"
import { countedAt, createIncomeProjection, dailyPullsUntil, isCharged, projectionWalkOrder } from "../utils/incomeProjection"
import { startOfUtcDay, utcDaysBetween } from "../utils/utcDates"
import {
	applyPullStrategy,
	applyStepUpStrategy,
	allocateReservedCopies,
	countedFreePulls,
	plannedBannerTarget,
	plannedPulls,
	plannedSteps,
} from "../utils/bannerHelpers"
import type { PullStrategyResult } from "../utils/bannerHelpers"
import { applyScoutStrategy, isScout } from "../utils/paidBanner"
import { endedBefore } from "../utils/projectionAnchor"
import { rowSpendSettings } from "../utils/rowOptions"
import { addSelectorTickets, isCardSelectable } from "../utils/selectorTickets"
import { backgroundBanners } from "../utils/backgroundDailyPulls"
import type { BackgroundBanner } from "../utils/backgroundDailyPulls"
import type { IncomeProjection, WalkEntry } from "../utils/incomeProjection"
import type { SelectorTicketBucket } from "../utils/selectorTickets"
import {
	effectiveSelections,
	findGuaranteedCard,
	poolFor,
	selectionsForStepUp,
} from "../utils/stepUpSelection"
import { buildEligibleCardCatalogue } from "./useEligibleCardCatalogue"
import { EMPTY_BANNER_RESOURCES } from "./bannerResources"
import type { BannerResources, PullSources } from "./bannerResources"
import type {
	UserStats,
	ClubRank,
	TeamTrialsRank,
	ChampionsMeetingRank,
	LeagueOfHeroesRank,
	UserPlannedBanner,
	AnniversaryEvent,
	UserPlannedPurchase,
	CareerPeriod,
	IncomeLedgerRow,
	BannerUma,
	BannerSupport,
	BannerStepUp,
	SupportCard,
	Uma,
	UserStepUpSelection,
} from "../types"
import type { CalculationConstants } from "../types/constants"

interface BannerResourcesParams {
	userStatsData: UserStats | null
	clubRankData: ClubRank[]
	teamTrialsRankData: TeamTrialsRank[]
	championsMeetingRankData: ChampionsMeetingRank[]
	leagueOfHeroesRankData: LeagueOfHeroesRank[]
	userPlannedBannerData: UserPlannedBanner[]
	anniversaryEventData: AnniversaryEvent[]
	userPlannedPurchaseData: UserPlannedPurchase[]
	incomeLedger: IncomeLedgerRow[]
	/** Null: these stats are somebody else's, so careers count for nothing (PostedIncome). */
	careerPeriods: CareerPeriod[] | null
	/** Admin-editable tunables, already overlaid on DEFAULT_CONSTANTS. */
	constants: CalculationConstants
	/**
	 * The whole banner catalogue, for the daily pulls on banners outside the
	 * plan. Optional: without it (or with both switches off) there are no
	 * background banners and the projection is exactly the rows'.
	 */
	umaBannerData?: BannerUma[]
	supportBannerData?: BannerSupport[]
	/**
	 * The step-up card selections, for a step-up row's reserved copies: they
	 * are copies of its step 5 pick, so that card's date decides which
	 * selectors can pay. Optional: without it a step-up reserve is checked
	 * against no card, which only an unrestricted selector or crystals fund.
	 */
	userStepUpSelectionData?: UserStepUpSelection[]
}

/** What one background banner's daily pulls took. */
export interface BackgroundSpend extends BackgroundBanner {
	/** Pulls taken: its days, or fewer when the paid carats ran out. */
	pulls: number
	/** Paid carats those pulls cost. Never free carats. */
	paidCarats: number
	/**
	 * When a time axis should take the carats off. Its own end date, or the
	 * date the first row the engine measured after charging it is counted to,
	 * whichever is earlier. The chart re-anchors its line to every row's own
	 * numbers, so a drop drawn later than a row that already includes it
	 * would be counted twice.
	 */
	at: Date
}

export interface BannerProjection {
	/** Positionally aligned with `userPlannedBannerData`. */
	rows: BannerResources[]
	backgroundSpends: BackgroundSpend[]
	/** What the rows' "Free/Tickets/Paid" box has to name, for the whole plan. */
	pullSources: PullSources
	/**
	 * The instant all of this was worked out from (projectionAnchor). Anything
	 * drawn beside the rows takes it instead of reading the clock again, so it
	 * starts where they did.
	 */
	now: Date
}

/**
 * One step of the walk: a planned row, or a background banner. Tagged so the
 * loop narrows on `kind` rather than on which fields happen to be present.
 */
type WalkStep =
	| { kind: "row"; entry: WalkEntry }
	| { kind: "background"; banner: BackgroundBanner }

/** Running total of what the banners resolving before this one committed. */
interface SpendTotals {
	freeCarats: number
	paidCarats: number
	umaTickets: number
	supportTickets: number
	ssrCrystals: number
}

/**
 * The walk's start-day key, the same one projectionWalkOrder sorts rows by.
 * Undated starts go last, as they do there.
 */
function startDayKey(step: WalkStep): number {
	const start = step.kind === "row" ? step.entry.startDate : step.banner.startDate
	return start ? startOfUtcDay(start).getTime() : Infinity
}

/**
 * The rows and the background banners in one walk. By start day first, the
 * order the engine charges in. On a shared start day the plan's own rows go
 * first: a banner the player wants gets the paid carats before one they only
 * pull on out of habit. Rows keep projectionWalkOrder's order among
 * themselves; background banners take uma before support, then start instant
 * and id, only so the result never depends on catalogue order.
 */
function mergeWalk(walkOrder: WalkEntry[], background: BackgroundBanner[]): WalkStep[] {
	const rows: WalkStep[] = walkOrder.map((entry) => ({ kind: "row", entry }))
	const extras: WalkStep[] = [...background]
		.sort(
			(a, b) =>
				(a.kind === b.kind ? 0 : a.kind === "uma" ? -1 : 1) ||
				a.startDate.getTime() - b.startDate.getTime() ||
				a.bannerId - b.bannerId
		)
		.map((banner) => ({ kind: "background", banner }))
	// Array.prototype.sort is stable, so equal keys keep the order built above.
	return [...rows, ...extras].sort((a, b) => {
		const byDay = startDayKey(a) - startDayKey(b)
		if (byDay !== 0 && !Number.isNaN(byDay)) return byDay
		return (a.kind === "row" ? 0 : 1) - (b.kind === "row" ? 0 : 1)
	})
}

/**
 * The card a step-up row's reserved copies are of: its first climb's step 5
 * pick, whichever pick the odds strip is about. Read through `effectiveSelections`, like the picker
 * and the row's thumbnail, so an untouched step-up uses its virtual default's
 * pick. A one-item list, so it slots in where a banner's featured cards go.
 *
 * Only built when the row reserves a copy: the default needs the eligible
 * catalogue, which sorts every card in the pool, and most step-up rows reserve
 * none. No pick (or one the catalogue doesn't hold) gives an empty list, which
 * the allocator treats as a data gap: it neither qualifies nor bars a selector.
 */
function stepUpReservedCards(
	stepUp: BannerStepUp,
	reservedCopies: number,
	selections: UserStepUpSelection[],
	umaBannerData: BannerUma[],
	supportBannerData: BannerSupport[]
): (Uma | SupportCard)[] {
	if (reservedCopies <= 0) return []
	const catalogue = buildEligibleCardCatalogue({
		pool: poolFor(stepUp),
		jpCutoffDate: stepUp.jp_cutoff_date,
		umaBannerData,
		supportBannerData,
	})
	const pick = findGuaranteedCard(
		effectiveSelections(selectionsForStepUp(selections, stepUp.id), stepUp, catalogue),
		umaBannerData,
		supportBannerData
	)
	return pick ? [pick.card] : []
}

/** How far past today planPullSources looks for income. Every pass renews monthly. */
const SOURCE_LOOKAHEAD_DAYS = 365

/**
 * Which kinds of pull this plan has any use for (see PullSources). A kind
 * counts when the player is WILLING to spend it and HAS it, now or later:
 *
 * - Willing: the projection settings spend it, or one row's own option does.
 *   A row can only turn a kind on for the plan here, never off, so one row's
 *   "no paid carats" doesn't relabel the others. Step-up rows are skipped:
 *   they ignore these switches and have no such box.
 * - Has: the balance held today, or any income of it. The income is the
 *   engine's own incomeTo, asked at a date past every row, every campaign
 *   purchase and a year of renewals. Tickets and paid carats only grow with
 *   the date (free carats can fall, with Careers on, and are not asked about),
 *   so that one answer is above zero whenever any row's would be. It asks past
 *   the last row on purpose: a pass that first pays out next month is still
 *   a source, and the label must not flip when a later banner is added.
 *
 * So a kind that is false is 0 on every row, and leaving it out hides nothing.
 */
function planPullSources(
	banners: UserPlannedBanner[],
	stats: UserStats,
	walkOrder: WalkEntry[],
	{ today, purchaseCredits, incomeTo }: IncomeProjection
): PullSources {
	const settings = [
		rowSpendSettings({}, stats),
		...banners
			.filter((banner) => plannedBannerTarget(banner).type !== "StepUp")
			.map((banner) => rowSpendSettings(banner, stats)),
	]
	const income = incomeTo(
		new Date(
			Math.max(
				today.getTime() + SOURCE_LOOKAHEAD_DAYS * 24 * 60 * 60 * 1000,
				...walkOrder.map((entry) => entry.endDate.getTime()),
				...purchaseCredits.map((credit) => credit.creditAt.getTime())
			)
		)
	)
	return {
		tickets:
			settings.some((row) => row.spendTickets && row.ticketLimit > 0) &&
			(stats.uma_ticket || 0) + (stats.support_ticket || 0) + income.umaTickets + income.supportTickets > 0,
		paid:
			settings.some((row) => (row.discountedPaidPulls && row.dailyPullLimit > 0) || row.fullPricePaidPulls) &&
			(stats.current_paid_carat || 0) + income.paidCarats > 0,
	}
}

export function projectBannerResources({
	userStatsData,
	clubRankData,
	teamTrialsRankData,
	championsMeetingRankData,
	leagueOfHeroesRankData,
	userPlannedBannerData,
	anniversaryEventData,
	userPlannedPurchaseData,
	incomeLedger,
	careerPeriods,
	constants,
	umaBannerData = [],
	supportBannerData = [],
	userStepUpSelectionData = [],
}: BannerResourcesParams): BannerProjection {
	if (!userStatsData) return { rows: [], backgroundSpends: [], pullSources: { tickets: true, paid: true }, now: new Date() }

	const results: BannerResources[] = userPlannedBannerData.map(
		() => EMPTY_BANNER_RESOURCES
	)

	// The income side (the two anchors, the campaign credits and
	// `incomeTo`) lives in utils/incomeProjection, because the forecast
	// chart reads the very same function. See that module for the model.
	const incomeProjection = createIncomeProjection({
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		anniversaryEventData,
		userPlannedPurchaseData,
		incomeLedger,
		careerPeriods,
		constants,
	})
	const { now, today, purchaseCredits, incomeTo } = incomeProjection

	// Selector tickets are banked UP FRONT rather than credited at their
	// campaign's date — unlike the paid carats from the very same purchase.
	// A selector is not spent at a banner: it takes a card out of the back
	// catalogue, and a card stays there after its banner ends. What still
	// constrains it is its CUTOFF, which is calendar-independent. Carried
	// through the pass so the pool can't be spent twice.
	//
	// Tickets the account already OWNS have no pick anywhere, so they go in
	// with no target and stay usable on any eligible banner. A PURCHASED
	// selector is only usable on the card picked for it, and one with no
	// pick yet is usable on nothing: it is counted rather than banked, so
	// the row can tell the user why a reserved copy went unfunded.
	let umaSelectorTickets: SelectorTicketBucket[] = addSelectorTickets(
		[], null, userStatsData.uma_selector_ticket || 0
	)
	let supportSelectorTickets: SelectorTicketBucket[] = addSelectorTickets(
		[], null, userStatsData.support_selector_ticket || 0
	)
	let unpickedUmaSelectors = 0
	let unpickedSupportSelectors = 0
	for (const credit of purchaseCredits) {
		if (credit.productType === "uma_selector") {
			if (credit.targetCardId === null) {
				unpickedUmaSelectors += credit.quantity
				continue
			}
			umaSelectorTickets = addSelectorTickets(
				umaSelectorTickets, credit.jpCutoff, credit.quantity,
				credit.targetCardId
			)
		} else if (credit.productType === "support_selector") {
			if (credit.targetCardId === null) {
				unpickedSupportSelectors += credit.quantity
				continue
			}
			supportSelectorTickets = addSelectorTickets(
				supportSelectorTickets, credit.jpCutoff, credit.quantity,
				credit.targetCardId
			)
		}
	}

	// Start day, then display position: see projectionWalkOrder.
	const walkOrder = projectionWalkOrder(userPlannedBannerData, now)

	const spent: SpendTotals = {
		freeCarats: 0,
		paidCarats: 0,
		umaTickets: 0,
		supportTickets: 0,
		ssrCrystals: 0,
	}

	// The banners outside the plan whose daily pull the player takes too.
	// Empty unless one of the two switches is on.
	const steps = mergeWalk(
		walkOrder,
		backgroundBanners({
			umaBannerData,
			supportBannerData,
			walkOrder,
			stats: userStatsData,
			today,
			now,
		})
	)
	const backgroundSpends: BackgroundSpend[] = []
	const dailyPullCost = constants.discounted_pull_cost_carats

	for (const step of steps) {
		if (step.kind === "background") {
			// Paid carats only, and only what is there: the same balance a
			// row ending on this date would see, floored at 0 the same way.
			// So a background banner can never push the plan into debt; it
			// takes fewer pulls, down to none, when the paid carats run low.
			const { banner: background } = step
			const paidAvailable = Math.max(
				0,
				(userStatsData.current_paid_carat || 0) +
					incomeTo(background.endDate).paidCarats -
					spent.paidCarats
			)
			const pulls = Math.min(background.days, Math.floor(paidAvailable / dailyPullCost))
			spent.paidCarats += pulls * dailyPullCost
			backgroundSpends.push({
				...background,
				pulls,
				paidCarats: pulls * dailyPullCost,
				// Settled after the walk, once every later row is known.
				at: background.endDate,
			})
			continue
		}

		const { banner, index, endDate, startDate } = step.entry
		const income = incomeTo(countedAt(step.entry))

		const freeCarats =
			(userStatsData.current_carat || 0) + income.freeCarats - spent.freeCarats
		// Paid is floored at 0 (the sheet's MAX(0, ...) on N43) while free is
		// allowed to go negative — an unaffordable plan surfaces as a carat
		// debt on the free balance, which is what the red state reads.
		const paidCarats = Math.max(
			0,
			(userStatsData.current_paid_carat || 0) + income.paidCarats - spent.paidCarats
		)
		const umaTickets =
			(userStatsData.uma_ticket || 0) + income.umaTickets - spent.umaTickets
		const supportTickets =
			(userStatsData.support_ticket || 0) +
			income.supportTickets -
			spent.supportTickets

		// Shards roll into crystals at this checkpoint, not once at the end,
		// so the crystals are spendable on THIS banner's reserved copies.
		const totalShards = (userStatsData.ssr_shards || 0) + income.ssrShards
		const ssrShards = totalShards % constants.shards_per_crystal
		const ssrCrystals =
			(userStatsData.ssr_crystals || 0) +
			income.ssrCrystals +
			Math.floor(totalShards / constants.shards_per_crystal) -
			spent.ssrCrystals

		// Discounted pulls are once per day, capped by the banner's OWN
		// window measured from its start — not from today, so the allowance
		// doesn't shrink under the user while a banner is running. Inclusive
		// calendar days, matching the sheet's DATEDIF(start, end + 1, "D").
		const bannerStart = startDate ?? today
		const windowDays = Math.max(0, utcDaysBetween(bannerStart, endDate) + 1)

		const target = plannedBannerTarget(banner)
		const isUmaBanner = target.type === "Uma"
		// The projection settings' switches with this row's own overrides on top
		// (utils/rowOptions). Ignored on a step-up, which is paid-only.
		const spendSettings = rowSpendSettings(banner, userStatsData)
		// One for each day up to the date the row is counted to (the whole window,
		// unless it says otherwise). A number on the row (daily_pulls_to_use) wins
		// over that date, but never over the window: there is one a day.
		const daysCounted = Math.max(0, utcDaysBetween(bannerStart, dailyPullsUntil(step.entry)) + 1)
		const discountDays = Number.isFinite(spendSettings.dailyPullLimit)
			? Math.min(windowDays, spendSettings.dailyPullLimit)
			: daysCounted
		// What is left of the banner's free pulls, or on a row counted to its
		// start, what is out by then.
		const freePulls = countedFreePulls(banner, now)

		// A step-up is paid-carats-only: no free pulls, no tickets, no daily
		// discount. It runs its own strategy rather than a mode flag through
		// applyPullStrategy — see applyStepUpStrategy for why.
		// A guaranteed scout is paid-only too, at one flat price (paidBanner.ts).
		const scout = target.type === "StepUp" && isScout(target.banner)
		const stepUp =
			target.type !== "StepUp"
				? null
				: scout
				? applyScoutStrategy({
						plannedScouts: plannedSteps(banner),
						bannerCount: target.banner.banner_count,
						paidCarats,
						constants,
				  })
				: applyStepUpStrategy({
						plannedSteps: plannedSteps(banner),
						bannerCount: target.banner.banner_count,
						paidCarats,
						constants,
				  })

		// Both branches produce the same shape so the spend-banking below
		// stays one code path. On a step-up every balance but paid carats
		// passes through untouched, which is exactly what "paid only" means.
		const strategy: PullStrategyResult = stepUp
			? {
					freeCarats,
					paidCarats: stepUp.paidCarats,
					umaTickets,
					supportTickets,
					maxPossiblePulls: 0,
					maxPullBreakdown: {
						freePulls: 0,
						tickets: 0,
						paidPulls: 0,
						freeCaratPulls: 0,
					},
					tenPulls: 0,
			  }
			: applyPullStrategy({
					isUmaBanner,
					plannedPulls: plannedPulls(banner),
					freePulls,
					umaTickets,
					supportTickets,
					freeCarats,
					paidCarats,
					discountDays,
					discountedPaidPulls: spendSettings.discountedPaidPulls,
					fullPricePaidPulls: spendSettings.fullPricePaidPulls,
					// Resolved by rowSpendSettings, which also owns the
					// "missing switch means spend them" rule for a deploy
					// where the API does not send it yet.
					spendTickets: spendSettings.spendTickets,
					ticketLimit: spendSettings.ticketLimit,
					costs: constants,
			  })

		// A selector only has to reach ONE card on the banner — it takes a
		// single card and the user picks which — so the OLDEST featured card
		// sets the bar. Cards with no known release date are skipped, so an
		// unknown neither qualifies a banner nor blocks one.
		//
		// Cards barred from selectors outright (time-limited, not ★3) drop
		// out FIRST, before the date is read: otherwise a banner whose only
		// old featured unit is time-limited reads as selector-fundable off a
		// card no selector can actually grant. Filtering rather than
		// blocking keeps the ONE-card rule intact — barred units sit
		// alongside ordinary ones, and the siblings still qualify the banner.
		const featured =
			target.type === "Uma"
				? target.banner.umas
				: target.type === "Support"
				? target.banner.support_cards
				: target.type === "StepUp" && !scout
				? stepUpReservedCards(
						target.banner,
						banner.reserved_copies,
						userStepUpSelectionData,
						umaBannerData,
						supportBannerData
				  )
				: []
		// Which selector pool and which rule for crystals: an uma step-up
		// reserves an uma (selectors only, like an uma banner), a support
		// step-up a support card.
		const reservesUma =
			target.type === "StepUp" ? poolFor(target.banner) === "uma" : isUmaBanner
		const selectable = featured.filter(isCardSelectable)
		// Only a banner that HAS featured cards, none of them takeable, bars
		// selectors. An empty list is a data gap, not a bar — see
		// ReservedCopiesInput.selectorsBarred.
		const selectorsBarred = featured.length > 0 && selectable.length === 0
		const oldestFeaturedJpDate = selectable.reduce<string | null>(
			(oldest, card) => {
				if (!card.first_jp_date) return oldest
				return !oldest || card.first_jp_date < oldest
					? card.first_jp_date
					: oldest
			},
			null
		)
		const reserved = allocateReservedCopies({
			// On a step-up too, since 2026-10-21 (it was off in v1, while the
			// field still took input, so the odds ignored what the user typed).
			// There the "featured" list is the step 5 pick, from
			// stepUpReservedCards above. A scout names no card, so there is
			// nothing to take a copy of.
			reservedCopies: scout ? 0 : banner.reserved_copies,
			isUmaBanner: reservesUma,
			oldestFeaturedJpDate,
			selectorsBarred,
			// What a PICKED ticket is matched against: it pays only if its
			// card is one of these. Already past the intrinsic gate above.
			selectableFeatured: selectable,
			umaSelectorTickets,
			supportSelectorTickets,
			ssrCrystals,
		})

		results[index] = {
			carats: freeCarats + paidCarats,
			freeCarats,
			paidCarats,
			maxPossiblePulls: strategy.maxPossiblePulls,
			maxPullBreakdown: strategy.maxPullBreakdown,
			tenPulls: strategy.tenPulls,
			umaTickets,
			supportTickets,
			umaSelectorTickets,
			supportSelectorTickets,
			ssrCrystals,
			ssrShards,
			usdSpent: income.usdSpent,
			// What this row's pulls take from the free balance. The forecast
			// chart draws it as the drop at the date the row is counted to.
			freeCaratsSpent: freeCarats - strategy.freeCarats,
			paidCaratsSpent: paidCarats - strategy.paidCarats,
			ticketsSpent: isUmaBanner
				? umaTickets - strategy.umaTickets
				: supportTickets - strategy.supportTickets,
			dailyPullDays: stepUp ? 0 : windowDays,
			dailyPullsAllowed: !stepUp && spendSettings.discountedPaidPulls ? discountDays : 0,
			reservedFunding: reserved.funding,
			unpickedSelectorTickets: reservesUma
				? unpickedUmaSelectors
				: unpickedSupportSelectors,
			...(stepUp && {
				maxPossibleSteps: stepUp.maxPossibleSteps,
				chargeableSteps: stepUp.chargeableSteps,
				stepLabel: stepUp.stepLabel,
			}),
		}

		// A row left out of the projection is shown with what it WOULD cost
		// (the result above is filled in as usual) but commits nothing, so
		// the banners after it see the balances as if it were not planned.
		// Its selectors and crystals stay in the pool for the same reason.
		// So does a row whose banner ended before the balances are from.
		if (!isCharged(step.entry, now)) continue

		// Bank what this banner committed, so the banners after it start from
		// a balance that already accounts for it.
		spent.freeCarats += freeCarats - strategy.freeCarats
		spent.paidCarats += paidCarats - strategy.paidCarats
		spent.umaTickets += umaTickets - strategy.umaTickets
		spent.supportTickets += supportTickets - strategy.supportTickets
		spent.ssrCrystals += ssrCrystals - reserved.ssrCrystals

		// Selector buckets are a pool rather than a scalar, so they carry
		// directly instead of being differenced.
		umaSelectorTickets = reserved.umaSelectorTickets
		supportSelectorTickets = reserved.supportSelectorTickets
	}

	// When each background spend shows on a time axis: no later than the
	// first row measured after it (see BackgroundSpend.at). Read backwards
	// so each step knows the earliest date among the rows that follow it: the
	// one each is COUNTED to, since that is where its numbers include the spend.
	// A row whose banner is already over shows no numbers, so it moves nothing.
	let earliestLaterRow = Infinity
	let spendIndex = backgroundSpends.length - 1
	for (let i = steps.length - 1; i >= 0; i--) {
		const step = steps[i]
		if (step.kind === "row") {
			if (endedBefore(step.entry.endDate, now)) continue
			earliestLaterRow = Math.min(earliestLaterRow, countedAt(step.entry).getTime())
			continue
		}
		const spend = backgroundSpends[spendIndex--]
		if (earliestLaterRow < spend.endDate.getTime()) spend.at = new Date(earliestLaterRow)
	}

	return {
		rows: results,
		backgroundSpends,
		pullSources: planPullSources(userPlannedBannerData, userStatsData, walkOrder, incomeProjection),
		now,
	}
}

/** The projection, memoised on its inputs. */
export function useBannerProjection(params: BannerResourcesParams): BannerProjection {
	const {
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		userPlannedBannerData,
		anniversaryEventData,
		userPlannedPurchaseData,
		incomeLedger,
		careerPeriods,
		constants,
		umaBannerData,
		supportBannerData,
		userStepUpSelectionData,
	} = params
	return useMemo(
		() =>
			projectBannerResources({
				userStatsData,
				clubRankData,
				teamTrialsRankData,
				championsMeetingRankData,
				leagueOfHeroesRankData,
				userPlannedBannerData,
				anniversaryEventData,
				userPlannedPurchaseData,
				incomeLedger,
				careerPeriods,
				constants,
				umaBannerData,
				supportBannerData,
				userStepUpSelectionData,
			}),
		[
			userStatsData,
			clubRankData,
			teamTrialsRankData,
			championsMeetingRankData,
			leagueOfHeroesRankData,
			userPlannedBannerData,
			anniversaryEventData,
			userPlannedPurchaseData,
			incomeLedger,
			careerPeriods,
			constants,
			umaBannerData,
			supportBannerData,
			userStepUpSelectionData,
		]
	)
}

/** The rows alone, for everything that has no use for the background spends. */
export function useBannerResources(params: BannerResourcesParams): BannerResources[] {
	return useBannerProjection(params).rows
}
