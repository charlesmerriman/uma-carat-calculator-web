/**
 * What a training gives with one support card on it (/app/compare's Training
 * table; notes/card-compare-plan-2.md). Pure, so the numbers have plain tests.
 *
 * THE FORMULA, for one stat or for skill points:
 *
 *   (base + the cards' stat bonuses)
 *     x (1 + mood x (1 + mood effects))      Great is 20%, 10% a step
 *     x (1 + training effectiveness)
 *     x (1 + friendship bonus)               one multiplier a card, on its own training only
 *     x (1 + 5% for each card there)
 *     x (1 + the uma's growth)               the page has no uma, so none
 *
 * and ONE round down, at the end. It gives all fifteen numbers read off five
 * real game screens (__tests__/trainingGains.test.ts has them); rounding at
 * each step, or to the nearest, misses. The screens are in Good and Great mood.
 *
 *   Kitasan Black at MLB alone on Speed, URA level 1, Great mood:
 *   11 x 1.26 x 1.15 x 1.25 x 1.05 = 20.9, and the game shows 20.
 *
 * The base numbers come from the API (`trainings`), and every effect of a card
 * is `effectReading`'s, so this can't disagree with the effects table over it.
 */

import type { CardEffectsRow, TrainingScenario } from "../types/encyclopedia"
import type { CompareCell, CompareRow } from "./compareCards"
import { effectReading, unlockIsAssumed } from "./encyclopedia"

export const TRAININGS = ["speed", "stamina", "power", "guts", "wit"] as const
export type Training = (typeof TRAININGS)[number]
/** What a training gives: a stat, or skill points. The API's keys. */
type Gain = Training | "sp"

/** By facility level. As text: they are what a dropdown and the address hold. */
export const FACILITY_LEVELS = ["1", "2", "3", "4", "5"] as const
export type FacilityLevel = (typeof FACILITY_LEVELS)[number]

export const MOODS = ["great", "good", "normal", "bad", "awful"] as const
export type Mood = (typeof MOODS)[number]
export const MOOD_NAMES: Record<Mood, string> = { great: "Great", good: "Good", normal: "Normal", bad: "Bad", awful: "Awful" }
/** In percent. */
export const MOOD_PERCENT: Record<Mood, number> = { great: 20, good: 10, normal: 0, bad: -10, awful: -20 }

/** In the order the game lists them. */
const GAINS: readonly Gain[] = [...TRAININGS, "sp"]
export const GAIN_NAMES: Record<Gain, string> = { speed: "Speed", stamina: "Stamina", power: "Power", guts: "Guts", wit: "Wit", sp: "Skill points" }

// The game's effect types (GET /encyclopedia/card-effects, `types`).
const FRIENDSHIP_BONUS = 1
const MOOD_EFFECT = 2
const TRAINING_EFFECTIVENESS = 8
/** The flat bonus to each gain: Speed Bonus ... Wit Bonus, Skill Point Bonus. */
const GAIN_BONUS: Record<Gain, number> = { speed: 3, stamina: 4, power: 5, guts: 6, wit: 7, sp: 30 }

/** What one card brings to one gain, in the game's own whole numbers. */
export interface CardOnTraining {
	bonus: number
	moodEffect: number
	effectiveness: number
	/** 0 on a training that isn't the card's own. */
	friendship: number
}

/**
 * One gain, as the game shows it. In whole numbers until the one division, so
 * the round-down never trips over a 0.1. The page asks about one card; several,
 * and an uma's growth, are here to be tested against the game's screens.
 */
export function trainingGain(base: number, cards: readonly CardOnTraining[], mood: number, growth = 0): number {
	// Only the friendships there are: a hundred over a hundred for every other card would
	// take the product past what a number holds to the unit. It is exact for up to two.
	const friendships = cards.map((card) => card.friendship).filter((friendship) => friendship > 0)
	const sum = (of: keyof CardOnTraining) => cards.reduce((total, card) => total + card[of], 0)
	const top =
		(base + sum("bonus")) *
		(10_000 + mood * (100 + sum("moodEffect"))) *
		(100 + sum("effectiveness")) *
		friendships.reduce((product, friendship) => product * (100 + friendship), 1) *
		(100 + 5 * cards.length) *
		(100 + growth)
	return Math.floor(top / (10_000 * 100 * 100 ** friendships.length * 100 * 100))
}

/** One of the page's columns: `row` is the card's effects, `type` its training ("friend" and "group" have none). */
export interface TrainedCard {
	row: CardEffectsRow | undefined
	/** 0 to 4. */
	limitBreak: number
	/** Whether the unique effect counts. */
	unique: boolean
	type: string | null
}

export interface TrainingChoice {
	training: Training
	level: FacilityLevel
	mood: Mood
}

type Unique = NonNullable<CardEffectsRow["unique"]>

/**
 * A unique effect as it is on this training. Some depend on nothing but the
 * training: 5% per facility level, a bonus on Friendship Training only. The
 * API says which (`training`), so those are worked out: "up to 25%" would be a
 * number a level 1 training never gives.
 */
function uniqueOnTraining(unique: Unique, own: boolean, level: number): Unique {
	const values = { ...unique.values }
	let varies = unique.varies ?? []
	for (const [type, { rule, value }] of Object.entries(unique.training ?? {})) {
		// The card is alone here, so "per card on the training" is once.
		const amount = { level: value * level, card: value, friendship: own ? value : 0, off_type: own ? 0 : value }[rule]
		// A rule newer than this page: left as the most it gives.
		if (amount === undefined) continue
		values[type] = amount
		// Off its type it still waits for the Friendship Gauge.
		if (rule !== "off_type" || own) varies = varies.filter((varying) => String(varying) !== type)
	}
	return { ...unique, values, varies }
}

/** `unique` with every part that depends on something at nothing. */
const atLeast = (unique: Unique): Unique => ({
	...unique,
	values: Object.fromEntries(Object.entries(unique.values).filter(([type]) => !unique.varies?.includes(Number(type)))),
})

function gainWith({ row, limitBreak, unique, type }: TrainedCard, gain: Gain, base: number, { training, level, mood }: TrainingChoice): CompareCell | null {
	if (!row) return null
	const own = type === training
	const there = unique && row.unique ? uniqueOnTraining(row.unique, own, Number(level)) : null
	const give = (counted: Unique | null) => {
		const read = (effect: number) => effectReading({ ...row, unique: counted }, effect, limitBreak)?.value ?? 0
		const card = {
			bonus: read(GAIN_BONUS[gain]), moodEffect: read(MOOD_EFFECT), effectiveness: read(TRAINING_EFFECTIVENESS),
			friendship: own ? read(FRIENDSHIP_BONUS) : 0,
		}
		return trainingGain(base, [card], MOOD_PERCENT[mood])
	}
	// "Up to" only where the condition changes the number. The higher of the two, since a
	// Mood Effect works against you in a bad mood.
	const [met, unmet] = [give(there), give(there && atLeast(there))]
	return {
		text: String(Math.max(met, unmet)),
		upTo: met !== unmet,
		unsure: Boolean(there?.conditional && there.level <= (row.caps[limitBreak] ?? 0)),
		// Only where the unique not being there would change what is written.
		estimated: there !== null && unlockIsAssumed(row, limitBreak) && [met, unmet].some((value) => value !== give(null)),
	}
}

/** A row for each thing the training gives, a cell per card. */
export function trainingRows(scenario: TrainingScenario, cards: readonly TrainedCard[], choice: TrainingChoice): CompareRow[] {
	const gains = scenario.trainings[choice.training] ?? {}
	return GAINS.flatMap((gain) => {
		const base = gains[gain]?.[Number(choice.level) - 1]
		return base === undefined ? [] : [{ key: gain, label: GAIN_NAMES[gain], cells: cards.map((card) => gainWith(card, gain, base, choice)) }]
	})
}

/** The scenario being played on Global at `now`: the last one to have come out. The API sends them in release order. */
export function runningScenario(scenarios: readonly TrainingScenario[], now: Date): TrainingScenario {
	return scenarios.filter(({ start }) => start === null || new Date(start) <= now).at(-1) ?? scenarios[0]
}
