import type { CalculationConstants } from "../types/constants"
import { MAX_COPIES, isTargetCopies, pityExchanges } from "./probabilityCalculations"
import type { OddsCards, RateUpCard } from "./rateUpRates"

/**
 * The planner's pull simulator: one run of a row's planned pulls.
 *
 * IT HAS NO ODDS OF ITS OWN. Every named card's chance is the `rate` on the
 * RateUpCard the odds strip already uses (utils/rateUpRates.ts), or its
 * `lastPullRate` on a ten-pull's last pull, and the free copies come from `pityExchanges` and the row's own counts, so a run is one
 * draw from exactly the distribution the strip shows. pullSimulator.test.ts
 * holds both halves: the chances match card by card, and 50,000 runs land in
 * the strip's six boxes as often as it says.
 *
 * WHAT IT DOESN'T SAY. The site has no full card pool for a predicted banner,
 * so an SSR off the rate-up is "other", with no name, and a pull with no SSR in
 * it is nothing at all: no claim about which SR or R it was.
 *
 * Pure, and `random` is passed in: the page hands over Math.random, the tests
 * a seeded one. Nothing here is saved or sent.
 */

/** What one pull gave: a card's id, an SSR (★3) off the rate-up, or nothing to show. */
export type PullResult = number | "other" | "nothing"

export interface PullOutcome {
	result: PullResult
	/** Per-pull chance as a DECIMAL (0.0075, not 0.75). */
	chance: number
}

/**
 * The featured cards a run may name.
 *
 * Every SSR on the rate-up, whichever the row's odds are about, since the
 * banner gives them all. Two exceptions:
 *
 *   - A select banner ("10 Select 2") LISTS ten SSRs and rates up the player's
 *     two. Rolling all ten would give 7.5% featured where only 3% exists, so
 *     only the row's own cards are named and the other pick counts as "other".
 *   - An SR or R is named only when the row's odds are about it.
 */
export function namedCards(
	{ cards, primary, second }: OddsCards,
	picks: number | null | undefined
): RateUpCard[] {
	const chosen = (card: RateUpCard) => card.id === primary?.id || card.id === second?.id
	const ssrs = cards.filter((card) => card.rarity === 3).length
	const isSelect = picks != null && picks < ssrs
	return cards.filter((card) => chosen(card) || (card.rarity === 3 && !isSelect))
}

/**
 * One pull's outcomes, chances summing to 1: each named card at the strip's
 * own rate, the rest of the SSR pool as "other", and everything else.
 * "last" is a ten-pull's last pull, which only moves an SR or an R.
 */
export function pullOutcomes(
	named: RateUpCard[],
	constants: Pick<CalculationConstants, "rate_up_pool_3">,
	pull: "usual" | "last" = "usual"
): PullOutcome[] {
	const chanceOf = (card: RateUpCard) => (pull === "last" ? card.lastPullRate : card.rate)
	const total = (cards: RateUpCard[]) => cards.reduce((sum, card) => sum + chanceOf(card), 0)
	const ssrs = total(named.filter((card) => card.rarity === 3))
	// Never below zero: twenty cards at 3% / 20 sum to a hair over 3%, and an
	// editor's override can name more than the pool holds.
	const other = Math.max(constants.rate_up_pool_3 - ssrs, 0)
	const nothing = Math.max(1 - total(named) - other, 0)
	return [
		...named.map((card): PullOutcome => ({ result: card.id, chance: chanceOf(card) })),
		{ result: "other", chance: other },
		{ result: "nothing", chance: nothing },
	]
}

/** What the ten-pulls in a run change: see `rollPulls`. */
export interface LastPulls {
	/** pullOutcomes(..., "last"). */
	outcomes: PullOutcome[]
	/** The row's real ten-pulls (BannerResources.tenPulls). */
	tenPulls: number
	/** Pulls of this run already rolled. */
	made: number
}

/**
 * Rolls `count` pulls, one random number each. `random` gives 0 up to (not including) 1.
 *
 * A run makes its ten-pulls first, so 100 pulls with three of them end one at
 * pulls 10, 20 and 30. The order changes no total, only which box shows what.
 */
export function rollPulls(
	outcomes: PullOutcome[],
	count: number,
	random: () => number,
	last?: LastPulls
): PullResult[] {
	return Array.from({ length: count }, (_, index) => {
		const pull = (last?.made ?? 0) + index + 1
		const endsTenPull = last && pull % 10 === 0 && pull <= last.tenPulls * 10
		// Walk the list, taking each outcome's slice off the number, until one covers it.
		let left = random()
		for (const { result, chance } of endsTenPull ? last.outcomes : outcomes) {
			left -= chance
			if (left < 0) return result
		}
		// Rounding can leave a sliver past the last slice. It is a miss.
		return "nothing"
	})
}

/** The row's own numbers, the same ones its odds are worked out from. */
export interface RunRules {
	/** Pulls the row plans, all of them rolled. */
	planned: number
	/** Real ten-pulls among them (BannerResources.tenPulls). */
	tenPulls: number
	/** Pulls made before the plan: they move the exchange counter and are never rolled. */
	alreadyMade: number
	/** Funded copies from selectors and crystals. */
	reservedCopies: number
	/** Copies already owned of the row's first and second card. */
	ownedFirst: number
	ownedSecond: number
	/** On a two-card row, the copies the first card is taken to (oddsTarget); null on a one-card row. */
	twoCardTarget: number | null
}

/** Where a card's copies came from. `total` stops at MLB, as the strip does. */
export interface CardFinish {
	owned: number
	pulled: number
	fromExchange: number
	fromReserved: number
	total: number
}

export interface RunFinish {
	first: CardFinish
	/** Null on a one-card row. */
	second: CardFinish | null
	/**
	 * The strip's box this run ended in, 0..MAX_COPIES. Null when the first of
	 * two cards fell short of its target: the strip has no box for that.
	 */
	box: number | null
}

/**
 * Ends a run: hands out the free copies and finds the box.
 *
 * The copies are one pot, the exchanges and the reserved ones together, spent
 * after pulling. A one-card row gives it all to its card. A two-card row takes
 * the first card to its target and gives the rest to the second, as
 * twoCardDistribution does. An owned copy stays with its own card.
 */
export function finishRun(pulledFirst: number, pulledSecond: number, rules: RunRules): RunFinish {
	let exchangesLeft = pityExchanges(rules.planned, rules.alreadyMade)
	let reservedLeft = rules.reservedCopies

	/** Takes a card towards `goal` copies from what is left of the pot. */
	const give = (owned: number, pulled: number, goal: number): CardFinish => {
		const needed = Math.max(goal - owned - pulled, 0)
		const fromExchange = Math.min(exchangesLeft, needed)
		const fromReserved = Math.min(reservedLeft, needed - fromExchange)
		exchangesLeft -= fromExchange
		reservedLeft -= fromReserved
		return {
			owned,
			pulled,
			fromExchange,
			fromReserved,
			total: Math.min(owned + pulled + fromExchange + fromReserved, MAX_COPIES),
		}
	}

	if (rules.twoCardTarget === null) {
		const first = give(rules.ownedFirst, pulledFirst, MAX_COPIES)
		return { first, second: null, box: first.total }
	}
	// The strip's own fallback for a target it can't show (twoCardDistribution).
	const target = isTargetCopies(rules.twoCardTarget) ? rules.twoCardTarget : MAX_COPIES
	const first = give(rules.ownedFirst, pulledFirst, target)
	const second = give(rules.ownedSecond, pulledSecond, MAX_COPIES)
	return { first, second, box: first.total < target ? null : second.total }
}
