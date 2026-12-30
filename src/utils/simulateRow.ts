import type { OwnedCopies } from "../hooks/useOwnedCopies"
import type { BannerResources } from "../hooks/bannerResources"
import { buildEligibleCardCatalogue } from "../hooks/useEligibleCardCatalogue"
import type { BannerStepUp, BannerSupport, BannerUma, UserPlannedBanner, UserStepUpSelection } from "../types"
import type { CalculationConstants } from "../types/constants"
import type { GachaPool } from "../types/gachaPool"
import { plannedBannerTarget } from "./bannerHelpers"
import { oddsTarget } from "./oddsDisplay"
import { PULLS_PER_SCOUT, simulatedKind } from "./paidBanner"
import {
	finishRun,
	namedCards,
	poolOutcomes,
	pullOutcomes,
	pullSchedule,
	rollPulls,
	type PullOutcome,
	type PullResult,
	type RunFinish,
	type RunRules,
} from "./pullSimulator"
import { oddsCards, type RateUpTarget } from "./rateUpRates"
import { pullsAlreadyMade } from "./rowOptions"
import { STEPS_PER_ROUND, lastPullOfStep } from "./stepUpLadder"
import {
	SELECTION_SLOTS,
	cardIdOf,
	effectiveSelections,
	findPickedCard,
	findStepFiveCards,
	pickForClimb,
	poolFor,
	selectionsForStepUp,
} from "./stepUpSelection"

/**
 * One made-up run of ANY planned row: an ordinary uma or support banner, a
 * Select Step-Up, or a batch of guaranteed scouts. The planner's Simulate window
 * and anything that runs a whole plan go through here.
 *
 *     const run = rowRun({ plannedBanner, resources, ... })   once a row
 *     if (run) simulateRow(run, random)                       as often as wanted
 *
 * `rowRun` turns a row into plain data: its pulls in the order they are made,
 * each as its list of possible outcomes, and how the run ends. After that the
 * kinds are all alike, so `simulateRow` has no kind in it. It is null for a row
 * with nothing to roll: no banner, no pulls, no featured card, or a paid kind
 * without rules here (`simulatedKind`).
 *
 * To stop a run early ("once she comes"), roll part of `run.pulls` with
 * `rollPulls` and end it with `endRun`: the exchanges are counted from the pulls
 * made. A step-up and a scout can only stop after a whole ten.
 *
 * NO RATE IS TYPED HERE. An ordinary banner's come from its strip
 * (pullSimulator.ts), a paid banner's from the API's constants and the ladder's
 * own shape (stepUpLadder.ts). simulateRow.test.ts runs every kind against the
 * odds strip. Pure: nothing is saved, and `random` is passed in.
 */

/** A card a run can name. */
export interface RunCard {
	id: number
	name: string
	/** 3 = ★3/SSR, 2 = ★2/SR, 1 = ★1/R. */
	rarity: number
}

/** A row ready to roll. */
export interface RowRun {
	/** Every pull in order, as its outcomes. Pulls that are alike share one list. */
	pulls: PullOutcome[][]
	/** The card the odds strip is about, and the second one of a two-card row. Null on a scout, which names no card. */
	first: RunCard | null
	second: RunCard | null
	/** Every card a result's id can be, the two above included. */
	cards: RunCard[]
	/** What the free copies are worked out from. `planned` is the pulls made, so `endRun` sets it. */
	rules: Omit<RunRules, "planned">
}

export interface RowResult {
	/** One result a pull, in order: a card of `RowRun.cards` by id, a card of the pool, or a rarity without a name. */
	pulls: PullResult[]
	/** The copies of the row's own cards and the strip's box, free copies included. Null on a scout. */
	finish: RunFinish | null
}

export interface RowRunInput {
	plannedBanner: UserPlannedBanner
	/** The row's own projection (useBannerResources): its ten-pulls, or the steps or scouts it is charged for. */
	resources: Pick<BannerResources, "tenPulls" | "chargeableSteps">
	/** `bannerRowFigures().fundedReservedCopies`: what the strip counts. */
	fundedReservedCopies: number
	ownedCopies: Pick<OwnedCopies, "of">
	constants: CalculationConstants
	/** An ordinary banner's full pool (GET /gacha-pools). Without it only the featured cards have names. */
	pool?: GachaPool | null
	/** The account's step-up picks, and the catalogue they are from. */
	userStepUpSelectionData: UserStepUpSelection[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
}

export function rowRun(input: RowRunInput): RowRun | null {
	const target = plannedBannerTarget(input.plannedBanner)
	if (target.type === "Empty") return null
	if (target.type !== "StepUp") return ordinaryRun(target, input)
	// Steps or scouts, already held to what is sold.
	const bought = input.resources.chargeableSteps ?? 0
	if (bought <= 0) return null
	switch (simulatedKind(target.banner)) {
		case "step_up":
			return stepUpRun(target.banner, bought, input)
		case "scout":
			return scoutRun(bought, input.constants)
		// A new paid kind adds its name to simulatedKind and its own function here.
		default:
			return null
	}
}

/** One whole run of a row. */
export function simulateRow(run: RowRun, random: () => number): RowResult {
	const pulls = rollPulls(run.pulls, random)
	return { pulls, finish: endRun(run, pulls) }
}

/** Ends a run after these pulls: the free copies, and the strip's box. Null on a row about no card. */
export function endRun(run: RowRun, results: PullResult[]): RunFinish | null {
	const { first, second, rules } = run
	if (!first) return null
	const countOf = (card: RunCard | null) => (card ? results.filter((result) => result === card.id).length : 0)
	return finishRun(countOf(first), countOf(second), { ...rules, planned: results.length })
}

// ── Ordinary banners ──────────────────────────────────────────────────────────

function ordinaryRun(target: RateUpTarget, input: RowRunInput): RowRun | null {
	const { plannedBanner, constants, pool, ownedCopies } = input
	const planned = plannedBanner.number_of_pulls
	const chosen = oddsCards(target, plannedBanner, constants)
	const { primary, second } = chosen
	if (!primary || planned <= 0) return null

	const picks = target.banner.rate_up_picks
	const cards = namedCards(chosen, picks)
	const outcomes = (pull: "usual" | "last") =>
		pool ? poolOutcomes(chosen, picks, pool, pull) : pullOutcomes(cards, constants, pull)
	return {
		pulls: pullSchedule(planned, input.resources.tenPulls, outcomes("usual"), outcomes("last")),
		first: primary,
		second,
		cards,
		rules: {
			alreadyMade: pullsAlreadyMade(plannedBanner),
			reservedCopies: input.fundedReservedCopies,
			ownedFirst: ownedCopies.of(target.type, primary.id),
			ownedSecond: second ? ownedCopies.of(target.type, second.id) : 0,
			twoCardTarget: second ? oddsTarget(plannedBanner).copies : null,
		},
	}
}

// ── Paid banners ──────────────────────────────────────────────────────────────

/** `count` ten-pulls that share their first nine and differ only in the last. */
function tenPulls(count: number, size: number, usual: PullOutcome[], lastOf: (one: number) => PullOutcome[]): PullOutcome[][] {
	return Array.from({ length: count }, (_, index) => [
		...Array.from({ length: size - 1 }, () => usual),
		lastOf(index + 1),
	]).flat()
}

/**
 * A pull that isn't guaranteed a ★3 or SSR, on a paid banner: `top` is its ★3s
 * or SSRs, the rest of their 3% has no name, and neither does an SR or an R. All
 * nine step-ups and all 194 scouts in JP's own file are 79 / 18 / 3 (2026-12-28).
 *
 * "last" is the end of a ten-pull with nothing better promised: SR or better,
 * so the SRs take the Rs' share (the strip's rule, rateUpRates.ts lastPullRate).
 */
function paidOutcomes(top: PullOutcome[], constants: CalculationConstants, pull: "usual" | "last" = "usual"): PullOutcome[] {
	const named = top.reduce((sum, { chance }) => sum + chance, 0)
	const ssr = Math.max(constants.rate_up_pool_3, named)
	const sr = pull === "last" ? 1 - ssr : constants.total_rate_2
	return [
		...top,
		{ result: "other", chance: ssr - named },
		{ result: "sr", chance: sr },
		{ result: "r", chance: 1 - ssr - sr },
		// Under one in a billion is ten 0.3%s not adding up to 3% in binary, not a chance.
	].filter(({ chance }) => chance > 1e-9) as PullOutcome[]
}

/** What a step-up's run is about when none of its ten are in the catalogue. */
const UNNAMED_PICK: RunCard = { id: 0, name: "Your pick", rarity: 3 }

/**
 * A Select Step-Up: ten pulls a step, each at the pool's odds, where the only
 * ★3s or SSRs are the player's ten (`step_up_target_rate` each, the game's file
 * lists no other). The tenth is one of the ten on steps 3 and 4, and that
 * climb's pick on step 5.
 *
 * WHICH CARD THE RUN IS ABOUT, AND WHAT IT IS CERTAIN OF, FOLLOWS THE STRIP
 * (BannerRow, certainCopiesOf): the picture the player chose, else the first
 * climb's pick. With no pick at all the strip counts every step 5 as the chased
 * card, so the run is about the first of the ten and every step 5 gives it.
 */
function stepUpRun(stepUp: BannerStepUp, steps: number, input: RowRunInput): RowRun {
	const { constants, umaBannerData, supportBannerData, plannedBanner } = input
	// The ten newest until the player picks their own, as everywhere (effectiveSelections).
	const selections = effectiveSelections(
		selectionsForStepUp(input.userStepUpSelectionData, stepUp.id),
		stepUp,
		buildEligibleCardCatalogue({
			pool: poolFor(stepUp),
			jpCutoffDate: stepUp.jp_cutoff_date,
			umaBannerData,
			supportBannerData,
		})
	)
	const known = selections.flatMap((selection): RunCard[] => {
		const found = findPickedCard(selection, umaBannerData, supportBannerData)
		return found ? [{ id: found.card.id, name: found.card.name, rarity: 3 }] : []
	})
	const ten = known.length > 0 ? known : [UNNAMED_PICK]

	const stepFive = findStepFiveCards(selections, stepUp, umaBannerData, supportBannerData)
	const about = stepFive.find((card) => card.id === plannedBanner.primary_card) ?? stepFive[0]
	const first = ten.find((card) => card.id === about?.id) ?? ten[0]
	const firstPick = pickForClimb(selections, 1)

	/** Each of the ten at one chance, and the slots nobody filled as a ★3 or SSR without a name. */
	const anyOfTheTen = (chance: number): PullOutcome[] => [
		...ten.map((card): PullOutcome => ({ result: card.id, chance })),
		...(ten.length < SELECTION_SLOTS ? [{ result: "other" as const, chance: (SELECTION_SLOTS - ten.length) * chance }] : []),
	]
	const pickOf = (climb: number): PullResult => {
		if (!about) return first.id
		const pick = pickForClimb(selections, climb)
		const id = pick && cardIdOf(pick)
		return id !== null && ten.some((card) => card.id === id) ? id : "other"
	}

	const pool = anyOfTheTen(constants.step_up_target_rate)
	const usual = paidOutcomes(pool, constants)
	const srOrBetter = paidOutcomes(pool, constants, "last")
	const slot = anyOfTheTen(1 / SELECTION_SLOTS)
	return {
		pulls: tenPulls(steps, constants.step_up_pulls_per_step, usual, (step) => {
			const last = lastPullOfStep(step)
			if (last === "pool") return srOrBetter
			return last === "slot" ? slot : [{ result: pickOf(step / STEPS_PER_ROUND), chance: 1 }]
		}),
		first,
		second: null,
		cards: ten,
		rules: {
			exchanges: false,
			alreadyMade: 0,
			// Copies of the first climb's pick, so of this card only when it is that one.
			reservedCopies: !about || !firstPick || cardIdOf(firstPick) === first.id ? input.fundedReservedCopies : 0,
			// The step-up strip doesn't count copies the player owns.
			ownedFirst: 0,
			ownedSecond: 0,
			twoCardTarget: null,
		},
	}
}

/**
 * A batch of guaranteed scouts: each a ten-pull whose last pull is a ★3 or SSR.
 *
 * No card has a name. The row says how many of the batch the player buys and
 * never which, and each scout has a pool of its own.
 */
function scoutRun(scouts: number, constants: CalculationConstants): RowRun {
	return {
		pulls: tenPulls(scouts, PULLS_PER_SCOUT, paidOutcomes([], constants), () => [{ result: "other", chance: 1 }]),
		first: null,
		second: null,
		cards: [],
		rules: { exchanges: false, alreadyMade: 0, reservedCopies: 0, ownedFirst: 0, ownedSecond: 0, twoCardTarget: null },
	}
}
