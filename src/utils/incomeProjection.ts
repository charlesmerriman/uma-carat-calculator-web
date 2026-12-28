/**
 * The projection's income side, shared by everything that reads the engine.
 *
 * WHY THIS IS ITS OWN MODULE
 * --------------------------
 * `incomeTo(end)` used to be a closure inside useBannerResources. The planner
 * rows were its only reader, so that was fine. The carat forecast chart reads
 * it too (the same question asked for every day rather than for every banner),
 * and "the rows and the tiles read one engine" has to hold for the chart as
 * well: a line that disagreed with the rows under it would be worse than no
 * line. So the closure moved here unchanged, and both callers build it through
 * `createIncomeProjection`.
 *
 * Nothing about the model changed in the move. Income is still a pure function
 * of the date asked for, measured from the two anchors (`today` for spans, `now` for
 * reward instants), and the constants still arrive as a parameter.
 */

import { careerExpenses } from "./careerExpenses"
import {
	cumulativeClubRankCarats,
	cumulativeDailyCarats,
	cumulativeDailyCaratPack,
	cumulativeLoginAndGiftCarats,
	cumulativeMiscEarningsCarats,
	cumulativeMonthlyShopTickets,
	cumulativeTeamTrialsCarats,
	cumulativeTrainingPassIncome,
} from "./cumulativeIncome"
import {
	cumulativeEventRewards,
	cumulativeRaceRewards,
	eventRewardEntries,
	parseLedger,
	raceRewardEntries,
} from "./incomeLedger"
import { addsUp, recurringWorking, type IncomeWorking } from "./incomeWorking"
import { endedBefore, projectionAnchor } from "./projectionAnchor"
import { isExcludedFromProjection } from "./rowOptions"
import { startOfUtcDay } from "./utcDates"
import { plannedBannerTimeline, plannedCountDate } from "./bannerHelpers"
import { purchaseCarats } from "./campaignPurchases"
import type {
	UserStats,
	ClubRank,
	TeamTrialsRank,
	ChampionsMeetingRank,
	LeagueOfHeroesRank,
	UserPlannedBanner,
	AnniversaryEvent,
	CareerPeriod,
	UserPlannedPurchase,
	IncomeLedgerRow,
	ParsedLedgerRow,
} from "../types"
import type { CalculationConstants } from "../types/constants"

export interface IncomeProjectionParams {
	userStatsData: UserStats
	clubRankData: ClubRank[]
	teamTrialsRankData: TeamTrialsRank[]
	championsMeetingRankData: ChampionsMeetingRank[]
	leagueOfHeroesRankData: LeagueOfHeroesRank[]
	anniversaryEventData: AnniversaryEvent[]
	userPlannedPurchaseData: UserPlannedPurchase[]
	incomeLedger: IncomeLedgerRow[]
	/**
	 * When a career costs half the TP or its races pay more (utils/careerExpenses.ts).
	 * Null: these stats are somebody else's, so careers count for nothing (PostedIncome).
	 */
	careerPeriods: CareerPeriod[] | null
	constants: CalculationConstants
	/**
	 * The live instant, from which projectionAnchor works out where the projection
	 * starts. Optional and defaulted to the clock: a caller only passes it so that
	 * two readers agree on it, and may pass another projection's `now`.
	 */
	now?: Date
}

/** One campaign purchase, resolved to the instant its carats are credited. */
export interface PurchaseCredit {
	creditAt: Date
	/** What was bought, as the breakdown lists it: "2.5th Anniversary: 7500 Carat Pack". */
	name: string
	productType: string
	jpCutoff: string | null
	/** The card picked for a selector on the Selectors page, if any. */
	targetCardId: number | null
	paidCarats: number
	freeCarats: number
	usd: number
	quantity: number
}

/** Everything earned between today and one end date, before any spending. */
export interface IncomeTotals {
	freeCarats: number
	paidCarats: number
	usdSpent: number
	umaTickets: number
	supportTickets: number
	ssrShards: number
	ssrCrystals: number
}

/**
 * One part of a projection's income (Admin mode's "where a number comes
 * from", notes/admin-mode-plan.md PR 16). `recurring` parts are worked out
 * by formula over the days (utils/cumulativeIncome.ts); `dated` parts are
 * read from the ledger, and list their `entries`.
 */
export interface IncomePart {
	key: string
	kind: "recurring" | "dated"
	freeCarats: number
	paidCarats: number
	umaTickets: number
	supportTickets: number
	ssrShards: number
	ssrCrystals: number
	/** A dated part's rows: what each ledger row (or campaign purchase) adds. */
	entries?: IncomeEntry[]
	/** A recurring part's "count x amount", present only when it adds up to the part exactly (utils/incomeWorking.ts). */
	working?: IncomeWorking
}

export interface IncomeEntry {
	name: string
	at: Date
	/** The ledger row's kind ("event", "champions_meeting", ...), or "purchase". */
	kind: string
	/** Which kind of event, on an event row (IncomeLedgerRow.event_kind). Named by utils/incomeLabels.ts. */
	eventKind: string | null
	sourceId: number | null
	freeCarats: number
	/** A campaign purchase's own carats: nothing else dated pays any. */
	paidCarats: number
	umaTickets: number
	supportTickets: number
	ssrShards: number
	/** Only an event pays whole crystals. */
	ssrCrystals: number
}

export interface IncomeBreakdown {
	/** Exactly what `incomeTo` answers for the same end date. */
	totals: IncomeTotals
	parts: IncomePart[]
}

export interface IncomeProjection {
	/** The three anchors (utils/projectionAnchor.ts). */
	now: Date
	today: Date
	racesFrom: Date
	purchaseCredits: PurchaseCredit[]
	incomeTo: (end: Date) => IncomeTotals
	/** `incomeTo`'s answer with its parts, for the trace card only: it lists entries, so it costs more. */
	incomeBreakdownTo: (end: Date) => IncomeBreakdown
}

/**
 * The same projection, keeping each answer by its end date. Income to a date is
 * a pure function of the date and the settings, so an answer holds for as long
 * as the projection does: a setting or a new `now` makes another projection,
 * and that one starts empty. Never keep answers longer than that. Rewards are
 * filtered by the exact instant, so an old one can be wrong an hour later.
 */
export function rememberIncome(projection: IncomeProjection): IncomeProjection {
	const remember = <Answer>(ask: (end: Date) => Answer) => {
		const answers = new Map<number, Answer>()
		return (end: Date): Answer => {
			const key = end.getTime()
			const known = answers.get(key)
			if (known !== undefined) return known
			const answer = ask(end)
			answers.set(key, answer)
			return answer
		}
	}
	return {
		...projection,
		incomeTo: remember(projection.incomeTo),
		incomeBreakdownTo: remember(projection.incomeBreakdownTo),
	}
}

export function createIncomeProjection({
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
	now: clock,
}: IncomeProjectionParams): IncomeProjection {
	// Two anchors, and they are NOT interchangeable — the sheet keeps them
	// apart too. `today` (its $AG$3, TODAY) measures spans, so every estimate
	// on a given calendar day is identical no matter when the page is opened.
	// `now` (its $AG$2, NOW) filters reward instants: an event that already
	// opened today has paid out, and its carats are in the balance the user
	// typed in.
	const { now, today, racesFrom } = projectionAnchor(userStatsData, clock)

	const ledger = parseLedger(incomeLedger)
	const careers = careerExpenses(userStatsData, constants, careerPeriods, now)

	const clubRank = clubRankData.find((r) => r.id === userStatsData.club_rank)
	const teamTrialsRank = teamTrialsRankData.find(
		(r) => r.id === userStatsData.team_trials_rank
	)
	const championsMeetingRank = championsMeetingRankData.find(
		(r) => r.id === userStatsData.champions_meeting_rank
	)
	const leagueOfHeroesRank = leagueOfHeroesRankData.find(
		(r) => r.id === userStatsData.league_of_heroes_rank
	)

	// Campaign purchases, resolved to the instant they are credited: the
	// campaign's MAIN part start — the anniversary itself, not the Part 1
	// run-up that opens the campaign, because that is when the packs go on
	// sale. Its SELECTOR TICKETS are the exception and are banked up front by
	// useBannerResources; see the note there.
	const productsById = new Map(
		anniversaryEventData.flatMap((event) =>
			event.products.map((product) => [product.id, { product, event }] as const)
		)
	)
	const purchaseCredits: PurchaseCredit[] = userStatsData.include_purchases_in_projection
		? userPlannedPurchaseData.flatMap((purchase) => {
				const entry = productsById.get(purchase.product)
				// The part it goes on sale with (an anniversary's 1500 pack: Part 3),
				// else the main part, else the opening for an old payload.
				const startDate = entry?.product.opens_at ?? entry?.event.main_start_date ?? entry?.event.start_date
				if (!entry || !startDate) return []
				const quantity = Math.max(0, purchase.quantity)
				if (quantity === 0) return []
				const { product } = entry
				// The pack's own carats are paid; the webstore bonus on top is
				// granted as FREE carats. Split here rather than folding the
				// multiplier into paidCarats, or the bonus would silently
				// enlarge the balance a step-up is allowed to spend.
				const { paidCarats, freeCarats } = purchaseCarats(
					product, quantity, userStatsData.webstore_bonus
				)
				return [{
					creditAt: new Date(startDate),
					name: `${entry.event.name}: ${quantity > 1 ? `${quantity}x ` : ""}${product.name}`,
					productType: product.product_type,
					jpCutoff: product.jp_cutoff_date,
					// The card picked for a selector on the Selectors page. The
					// serializer sends at most one of the two (a check constraint
					// guarantees it), and neither for a carat pack.
					targetCardId: purchase.target_uma ?? purchase.target_support ?? null,
					paidCarats,
					freeCarats,
					usd: product.usd_cost * quantity,
					quantity,
				}]
			})
		: []

	/**
	 * Everything the user will have earned between today and `end`, before
	 * any spending. A pure function of `end` — nothing about the rest of the
	 * plan reaches it, which is the property the whole rewrite is for.
	 */
	/**
	 * Each part's value, computed ONCE, for incomeTo's totals and the
	 * breakdown alike: there is one calculation of every number.
	 */
	const partsTo = (end: Date) => {
		const events = cumulativeEventRewards(ledger, now, end)
		// Valued per event, not count x rank amount: what a rank pays
		// depends on the event's number (raceRewardAmount).
		const cmRewards = cumulativeRaceRewards(
			ledger, "champions_meeting", racesFrom, end,
			championsMeetingRank
		)
		const lohRewards = cumulativeRaceRewards(
			ledger, "league_of_heroes", racesFrom, end,
			leagueOfHeroesRank
		)
		const pack = userStatsData.daily_carat
			? cumulativeDailyCaratPack(today, end, constants)
			: { freeCarats: 0, paidCarats: 0 }
		const pass = cumulativeTrainingPassIncome(
			today, end, userStatsData.training_pass, constants
		)
		const shop = userStatsData.monthly_shop_tickets
			? cumulativeMonthlyShopTickets(today, end, constants, {
					uma: userStatsData.shop_uma_tickets_bought,
					support: userStatsData.shop_support_tickets_bought,
			  })
			: { umaTickets: 0, supportTickets: 0 }

		// One pass over the campaign credits: free carats, paid carats and
		// USD all come off the same rows and share the same window test, so
		// splitting them across two loops would only invite the two filters
		// to drift apart.
		let purchaseFree = 0
		let purchasePaid = 0
		let purchaseUsd = 0
		for (const credit of purchaseCredits) {
			if (!creditInWindow(credit, end)) continue
			purchaseFree += credit.freeCarats
			purchasePaid += credit.paidCarats
			purchaseUsd += credit.usd
		}

		const daily = cumulativeDailyCarats(today, end, constants)
		const teamTrials = cumulativeTeamTrialsCarats(today, end, teamTrialsRank?.income_amount ?? 0)
		const club = cumulativeClubRankCarats(today, end, clubRank?.income_amount ?? 0)
		const loginAndGifts = cumulativeLoginAndGiftCarats(today, end, constants)
		const misc = userStatsData.misc_earnings
			? cumulativeMiscEarningsCarats(
					today, end, constants, userStatsData.custom_misc_earnings_monthly
			  )
			: 0
		// The one part that can be negative: TP refills against race carats.
		const careerCarats = careers.caratsTo(end)

		// The same terms in the same order as always: the floating-point sum is
		// unchanged to the last bit.
		const freeCarats =
			events.carats +
			cmRewards.carats +
			lohRewards.carats +
			daily +
			teamTrials +
			club +
			loginAndGifts +
			misc +
			pack.freeCarats +
			pass.freeCarats +
			purchaseFree +
			careerCarats

		// A campaign pack's own carats are PAID — they were bought, so they
		// land in the balance that funds discounted pulls and step-ups. Its
		// webstore bonus is free and is summed into `freeCarats` above.
		// Credited at an absolute instant, never per-window.
		const paidCarats = pack.paidCarats + pass.paidCarats + purchasePaid

		const umaTickets =
			events.umaTickets +
			cmRewards.umaTickets +
			lohRewards.umaTickets +
			shop.umaTickets +
			pass.umaTickets
		const supportTickets =
			events.supportTickets +
			cmRewards.supportTickets +
			lohRewards.supportTickets +
			shop.supportTickets +
			pass.supportTickets

		const ssrShards =
			events.ssrShards + cmRewards.ssrShards + lohRewards.ssrShards + pass.ssrShards

		const totals: IncomeTotals = {
			freeCarats,
			paidCarats,
			usdSpent: purchaseUsd,
			umaTickets,
			supportTickets,
			ssrShards,
			ssrCrystals: events.ssrCrystals,
		}
		const none = { freeCarats: 0, paidCarats: 0, umaTickets: 0, supportTickets: 0, ssrShards: 0, ssrCrystals: 0 }
		const parts: IncomePart[] = [
			{ ...none, key: "daily", kind: "recurring", freeCarats: daily },
			{ ...none, key: "team_trials", kind: "recurring", freeCarats: teamTrials },
			{ ...none, key: "club_rank", kind: "recurring", freeCarats: club },
			{ ...none, key: "login_and_gifts", kind: "recurring", freeCarats: loginAndGifts },
			{ ...none, key: "misc_earnings", kind: "recurring", freeCarats: misc },
			{ ...none, key: "careers", kind: "recurring", freeCarats: careerCarats },
			{ ...none, key: "daily_carat_pack", kind: "recurring", freeCarats: pack.freeCarats, paidCarats: pack.paidCarats },
			{ ...none, key: "training_pass", kind: "recurring", freeCarats: pass.freeCarats, paidCarats: pass.paidCarats,
				umaTickets: pass.umaTickets, supportTickets: pass.supportTickets, ssrShards: pass.ssrShards },
			{ ...none, key: "shop_tickets", kind: "recurring", umaTickets: shop.umaTickets, supportTickets: shop.supportTickets },
			{ ...none, key: "events", kind: "dated", freeCarats: events.carats, umaTickets: events.umaTickets,
				supportTickets: events.supportTickets, ssrShards: events.ssrShards, ssrCrystals: events.ssrCrystals },
			{ ...none, key: "champions_meeting", kind: "dated", freeCarats: cmRewards.carats, umaTickets: cmRewards.umaTickets,
				supportTickets: cmRewards.supportTickets, ssrShards: cmRewards.ssrShards },
			{ ...none, key: "league_of_heroes", kind: "dated", freeCarats: lohRewards.carats, umaTickets: lohRewards.umaTickets,
				supportTickets: lohRewards.supportTickets, ssrShards: lohRewards.ssrShards },
			{ ...none, key: "purchases", kind: "dated", freeCarats: purchaseFree, paidCarats: purchasePaid },
		]
		return { totals, parts }
	}

	const creditInWindow = (credit: PurchaseCredit, end: Date) => credit.creditAt >= now && credit.creditAt <= end

	const incomeTo = (end: Date): IncomeTotals => partsTo(end).totals

	const incomeBreakdownTo = (end: Date): IncomeBreakdown => {
		const { totals, parts } = partsTo(end)
		const ledgerEntry = (row: ParsedLedgerRow) => ({
			name: row.name, at: row.parsedDate, kind: row.kind, eventKind: row.event_kind ?? null, sourceId: row.source_id, paidCarats: 0, ssrCrystals: 0,
		})
		const entries: Record<string, IncomePart["entries"]> = {
			events: eventRewardEntries(ledger, now, end).map(({ row, carats, itemsCount }) => ({
				...ledgerEntry(row), freeCarats: carats, umaTickets: itemsCount ? row.uma_tickets : 0,
				supportTickets: itemsCount ? row.support_tickets : 0, ssrShards: itemsCount ? row.ssr_shards : 0,
				ssrCrystals: itemsCount ? row.ssr_crystals : 0,
			})),
			champions_meeting: raceRewardEntries(ledger, "champions_meeting", racesFrom, end, championsMeetingRank).map(({ row, paid }) => ({
				...ledgerEntry(row), freeCarats: paid.carats, umaTickets: paid.umaTickets,
				supportTickets: paid.supportTickets, ssrShards: paid.ssrShards,
			})),
			league_of_heroes: raceRewardEntries(ledger, "league_of_heroes", racesFrom, end, leagueOfHeroesRank).map(({ row, paid }) => ({
				...ledgerEntry(row), freeCarats: paid.carats, umaTickets: paid.umaTickets,
				supportTickets: paid.supportTickets, ssrShards: paid.ssrShards,
			})),
			purchases: purchaseCredits.filter((credit) => creditInWindow(credit, end)).map((credit) => ({
				name: credit.name, at: credit.creditAt, kind: "purchase", eventKind: null, sourceId: null,
				freeCarats: credit.freeCarats, paidCarats: credit.paidCarats, umaTickets: 0, supportTickets: 0, ssrShards: 0, ssrCrystals: 0,
			})),
		}
		// Each recurring part's working, from the engine's own counts and rates,
		// kept only where it comes to the part exactly: never a sum that disagrees.
		const working = recurringWorking(today, end, constants, {
			teamTrialsPerWeek: teamTrialsRank?.income_amount ?? 0,
			clubRankPerMonth: clubRank?.income_amount ?? 0,
			dailyCaratPack: Boolean(userStatsData.daily_carat),
			trainingPass: Boolean(userStatsData.training_pass),
			monthlyShopTickets: Boolean(userStatsData.monthly_shop_tickets),
			shopUmaTickets: userStatsData.shop_uma_tickets_bought,
			shopSupportTickets: userStatsData.shop_support_tickets_bought,
			miscEarnings: Boolean(userStatsData.misc_earnings),
			customMiscEarningsMonthly: userStatsData.custom_misc_earnings_monthly,
			careerStretches: careers.stretchesTo(end),
		})
		return {
			totals,
			parts: parts.map((part) => {
				const listed = entries[part.key] ? { ...part, entries: entries[part.key] } : part
				const sum = working[part.key]
				return sum && addsUp(sum, part) ? { ...listed, working: sum } : listed
			}),
		}
	}

	return { now, today, racesFrom, purchaseCredits, incomeTo, incomeBreakdownTo }
}

/** One planned banner in the order the projection charges it. */
export interface WalkEntry {
	banner: UserPlannedBanner
	/** Its position in `userPlannedBannerData`, which every result is keyed by. */
	index: number
	/** The banner's own window. The charge order and "has it ended" read these. */
	endDate: Date
	startDate: Date | null
	/**
	 * Set only on a row counted to another date than its banner's end
	 * (UserPlannedBanner.count_to). `chosen` is that date. `at` is the instant
	 * its balances are measured at: `chosen`, or now once that has passed, so a
	 * running banner counted to its start shows what the player holds today.
	 * Read `at` through countedAt() and `chosen` through dailyPullsUntil().
	 */
	counted?: { chosen: Date; at: Date }
}

/** The instant a row's balances are measured at. The one answer for the rows, the chart and the breakdown. */
export const countedAt = (entry: WalkEntry): Date => entry.counted?.at ?? entry.endDate

/**
 * The last day a row left on automatic takes a daily paid pull. The chosen date
 * even once it has passed: moved up to today it would grow by a pull every day.
 */
export const dailyPullsUntil = (entry: WalkEntry): Date => entry.counted?.chosen ?? entry.endDate

/**
 * Whether a row's pulls are taken off the balances the rows after it see. The
 * one rule for everything that subtracts a row's spending: the engine, the
 * chart, the breakdown and the daily pulls outside the plan.
 *
 * Not a row left out of the projection, and not one whose banner was over
 * before `now`, the instant the balances are from: those pulls are already out
 * of them. 200 pulls on a banner that ended Dec 10, opened Dec 22:
 *
 *   no date set, or Dec 14:  costs nothing, the balance is from after it
 *   Dec 7 set:               costs 30,000, the balance is from before it
 *
 * It is the BANNER'S end that decides, never the date the row is counted to.
 */
export const isCharged = (entry: Pick<WalkEntry, "banner" | "endDate">, now: Date): boolean =>
	!isExcludedFromProjection(entry.banner) && !endedBefore(entry.endDate, now)

/**
 * THE ORDER. Income does not depend on it — only spend attribution does, so
 * this decides which banner is charged first when two compete for the same
 * carats.
 *
 * Keyed on the banner's START day, which is the sheet's AH44. The sheet
 * implements the tiebreak by nudging duplicate start dates forward a day each
 * (`AH42 + count of earlier rows sharing that start`); sorting by (start day,
 * display position) is the same ordering without the artifact that a nudged
 * banner can collide with one genuinely starting the next day. A banner with
 * no resolvable end date is left out, and keeps its zeroed slot.
 *
 * The order is the banners' real starts whatever date each row is counted to.
 * `now` only settles a counted date that has passed; pass the projection's own.
 */
export function projectionWalkOrder(userPlannedBannerData: UserPlannedBanner[], now: Date = new Date()): WalkEntry[] {
	return userPlannedBannerData
		.map((banner, index) => {
			const timeline = plannedBannerTimeline(banner)
			const endDate = timeline?.end_date ? new Date(timeline.end_date) : null
			const startDate = timeline?.start_date ? new Date(timeline.start_date) : null
			const chosen = plannedCountDate(banner)
			if (!endDate || !chosen) return { banner, index, endDate, startDate }
			// Never before now, and the end wins over that: a banner that has
			// ended stays in the past, where nothing draws it.
			const at = new Date(Math.min(endDate.getTime(), Math.max(now.getTime(), chosen.getTime())))
			return { banner, index, endDate, startDate, counted: { chosen, at } }
		})
		.filter((entry): entry is WalkEntry => entry.endDate !== null)
		.sort((a, b) => {
			const aStart = a.startDate ? startOfUtcDay(a.startDate).getTime() : Infinity
			const bStart = b.startDate ? startOfUtcDay(b.startDate).getTime() : Infinity
			if (aStart !== bStart) return aStart - bStart
			return a.index - b.index
		})
}
