/**
 * CAREERS: the carats a player's daily training runs spend on TP refills, and
 * the carats their races win.
 *
 * TP is the game's energy. Starting a career costs 30, its first spark reroll 30
 * more, and 10 carats buy 30. Some races pay carats. So a player who runs careers
 * every day spends and earns every day, and which one wins depends on how many
 * they run and on what the game is giving that week.
 *
 * ONE DAY, WORKED OUT
 * -------------------
 * 8 careers a day, 12 races in each, 1 reroll, on the site's default constants:
 *
 *                                  ordinary day     half TP, double rewards
 *   TP for careers                 8 x 30 = 240     8 x 15 = 120
 *   TP for rerolls (never halved)  8 x 30 = 240     240
 *   less the free TP of a day      480 - 144 = 336  360 - 144 = 216
 *   carats spent, 10 per 30 TP     112              72
 *   races that can pay             8 x 11 = 88      88
 *   races that pay, 5% of them     4.4              4.4
 *   carats won                     4.4 x 5 = 22     4.4 x 10 = 44
 *   the day                        -90              -28
 *
 * TP comes back by itself, 1 every 10 minutes, and pays for a day's careers
 * before any carat does: 3 careers a day with no reroll cost nothing.
 *
 * "Races per career" is the total the game shows at the end of one, so the
 * debut is in it and comes back out: it never pays (`UNPAID_RACES`). No more
 * than 20 races pay in a day (`averagePaidRaces`). Every figure in the table is
 * a constant from the API.
 *
 * WHICH DAYS
 * ----------
 * A day is the game's daily reset, 15:00 UTC. The first one counted is the
 * first on or after the moment the balances are from: opened at 14:00 today
 * counts, at 16:00 today is already in them. Each reset asks two questions, is
 * it inside a half-TP period and is it inside a reward period, so two periods
 * of a kind that overlap count once. If their values differ, the player gets
 * the better one.
 *
 * WHAT CHANGES FOR GOOD
 * ---------------------
 * Three changes start on a day the API dates and never end. The same player,
 * who typed 3 rerolls and buys both packs, on an ordinary day:
 *
 *                                       spent    won    the day
 *   today: 1 reroll is the most         112      22     -90
 *   3 rerolls allowed, no Reroll Pack   592      22     -570
 *   the same with the Reroll Pack       32       22     -10
 *   and the Daily Carat Pack's step     32       44     +12
 *
 * The first reroll of a career costs TP, like the career. The second and third
 * cost 30 carats each: 8 careers x 2 x 30 = 480 on top of the 112. The Reroll
 * Pack makes every one free, which leaves 240 - 144 = 96 TP to buy. The Daily
 * Carat Pack's step goes ON TOP of the day's: ordinary pays double, double pays
 * triple, triple pays quadruple.
 *
 * AN AVERAGE, NOT A RECEIPT. A day of 112 carats is 11.2 refills: some days 11
 * and some 12. The wins are an average too. Each kind of day is rounded once, on
 * its whole count, so the same date always gives the same whole number.
 *
 * It can be negative, the one income source that can. It still depends on
 * nothing but the date, which is the rule the projection rests on.
 */

import type { UserStats } from "../types"
import type { CareerPeriod } from "../types/careers"
import type { CalculationConstants } from "../types/constants"
import { countLabel } from "./plural"

const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = 24 * MS_PER_HOUR
/** The game's daily reset, as in utils/freePulls.ts. */
const RESET_HOUR_UTC = 15

/** Races of a career that never pay whatever they give: the debut (the team, 2026-12-27). */
const UNPAID_RACES = 1

/** What a day of careers is worked out from, as the projection reads it. */
export interface CareerSettings {
	careersPerDay: number
	racesPerCareer: number
	/** As typed. How many count depends on the day (`kindOfDay`). */
	rerollsPerCareer: number
	rerollPack: boolean
	dailyCaratPack: boolean
}

/**
 * The player's careers, or null when there are none to count: careers closed to
 * this visitor (`careerPeriods` is null, hooks/useCareersAccess.ts), switched
 * off, no careers typed yet, or an API older than the setting. The one answer to
 * "does Careers count".
 */
export function careerSettings(stats: UserStats, careerPeriods: CareerPeriod[] | null): CareerSettings | null {
	if (careerPeriods === null) return null
	const careersPerDay = Math.max(0, stats.careers_per_day ?? 0)
	if (stats.careers_enabled !== true || careersPerDay === 0) return null
	return {
		careersPerDay,
		racesPerCareer: Math.max(0, stats.races_per_career ?? 0),
		rerollsPerCareer: Math.max(0, stats.rerolls_per_career ?? 0),
		rerollPack: stats.reroll_pack === true,
		dailyCaratPack: stats.daily_carat === true,
	}
}

/**
 * How many of `races` pay on an average day, when each pays with a chance of
 * `percent` and no more than `max` can.
 *
 * Every possible number of wins times its chance, with the wins past `max`
 * counted as `max`. The limit only bites a player racing about 200 times a day:
 *
 *   races   average   with no limit
 *      88     4.40        4.4
 *     290    14.36       14.5
 *     435    18.96       21.75
 */
export function averagePaidRaces(races: number, percent: number, max: number): number {
	const mean = (races * percent) / 100
	// Too few races to reach the limit, or a sure thing: nothing to add up.
	if (races <= max) return mean
	const chance = percent / 100
	if (chance >= 1) return max
	let atMostSoFar = 0
	let average = 0
	// The chance of exactly `wins`, each from the one before it.
	let exactly = (1 - chance) ** races
	for (let wins = 0; wins < max; wins++) {
		average += wins * exactly
		atMostSoFar += exactly
		exactly *= ((races - wins) / (wins + 1)) * (chance / (1 - chance))
	}
	return average + max * Math.max(0, 1 - atMostSoFar)
}

/** What the game gives this player on a day. */
export interface CareerDayKind {
	careerTp: number
	/** Race carats, as a percentage of the usual. */
	rewardPercent: number
	/** The rerolls paid for in each career: what the player typed, up to what the game allows, or 0 with the Reroll Pack. */
	rerolls: number
}

export interface CareerDay {
	spent: number
	won: number
	/** `won - spent`. Not rounded: a stretch of days rounds once. */
	net: number
}

/** What a day is like for this player, from the periods and changes it is inside. */
function kindOfDay(settings: CareerSettings, k: CalculationConstants, running: ReadonlyArray<Pick<CareerPeriod, "kind" | "value">>): CareerDayKind {
	let careerTp = k.career_tp
	let rewardPercent = 100
	let packStep = 0
	let mostRerolls = k.career_max_rerolls
	let freeRerolls = false
	for (const { kind, value } of running) {
		// Named one by one, so a kind this version doesn't know counts for nothing.
		if (kind === "tp") careerTp = Math.min(careerTp, value)
		else if (kind === "rewards") rewardPercent = Math.max(rewardPercent, value)
		else if (kind === "max_rerolls") mostRerolls = Math.max(mostRerolls, value)
		else if (kind === "reroll_pack") freeRerolls = settings.rerollPack
		else if (kind === "daily_pack_rewards" && settings.dailyCaratPack) packStep = value
	}
	return {
		careerTp,
		rewardPercent: rewardPercent + packStep,
		// Capped here and not where it is saved, like the shop tickets (shopTicketsPerMonth).
		rerolls: freeRerolls ? 0 : Math.min(settings.rerollsPerCareer, mostRerolls),
	}
}

/** One day's carats. The tile's figures and the projection both come from here. */
export function careerDay(settings: CareerSettings, k: CalculationConstants, kind: CareerDayKind): CareerDay {
	const { careersPerDay, racesPerCareer } = settings
	// A career's first reroll takes TP, the others carats.
	const tp = careersPerDay * (kind.careerTp + Math.min(kind.rerolls, 1) * k.reroll_tp)
	const toBuy = Math.max(0, tp - k.career_free_tp_per_day)
	const spent = (toBuy * k.refill_carats) / k.tp_per_refill + careersPerDay * Math.max(0, kind.rerolls - 1) * k.extra_reroll_carats
	const races = careersPerDay * Math.max(0, racesPerCareer - UNPAID_RACES)
	const won = (averagePaidRaces(races, k.race_carats_percent, k.race_carats_daily_max) * k.race_carats * kind.rewardPercent) / 100
	return { spent, won, net: won - spent }
}

/** All the days of one kind up to a date. */
export interface CareerStretch extends CareerDayKind, CareerDay {
	days: number
	/** `days x net`, rounded once. */
	carats: number
}

/**
 * `days` of a daily amount, as whole carats. Shared with Admin mode's working
 * (incomeWorking.ts), so the two can't round differently.
 *
 * toFixed clears the float noise of the odds first, like `ceilToTen`: 4.4 wins
 * can arrive as 4.3999999999999995. `+ 0` turns a -0 into 0.
 */
export const wholeCarats = (days: number, each: number): number => Math.round(Number((days * each).toFixed(6))) + 0

export interface CareerExpenses {
	/** The kinds of day from the balances to `end`, each with its count. Empty when Careers is off. */
	stretchesTo: (end: Date) => CareerStretch[]
	/** What they come to. Negative when the refills cost more than the races win. */
	caratsTo: (end: Date) => number
}

/** The number of the last reset at or before an instant, counting whole days from a fixed one. */
const lastReset = (at: number): number => Math.floor((at - RESET_HOUR_UTC * MS_PER_HOUR) / MS_PER_DAY)
/** The number of the first reset at or after an instant. */
const firstReset = (at: number): number => Math.ceil((at - RESET_HOUR_UTC * MS_PER_HOUR) / MS_PER_DAY)

/** The changes that never end and have started by the first reset still to come at `now`. */
const changesInForce = (careerPeriods: CareerPeriod[], now: Date): CareerPeriod[] =>
	careerPeriods.filter(({ start, end }) => end === null && firstReset(Date.parse(start)) <= firstReset(now.getTime()))

/** A day at `now` with no period on. The tile's own figures. */
export const ordinaryDay = (settings: CareerSettings, k: CalculationConstants, careerPeriods: CareerPeriod[], now: Date): CareerDayKind =>
	kindOfDay(settings, k, changesInForce(careerPeriods, now))

/** The most rerolls these periods allow in a career. Given every period, the most there will be: what the box takes. */
export const mostRerolls = (k: CalculationConstants, careerPeriods: CareerPeriod[]): number =>
	Math.max(k.career_max_rerolls, ...careerPeriods.filter(({ kind }) => kind === "max_rerolls").map(({ value }) => value))

/**
 * How many of the typed rerolls count at `now`, and the day more of them do.
 * Null when they all count already.
 */
export function rerollsWaiting(typed: number, k: CalculationConstants, careerPeriods: CareerPeriod[], now: Date): { counted: number; from: string } | null {
	const counted = mostRerolls(k, changesInForce(careerPeriods, now))
	const rise = careerPeriods.find(({ kind, value }) => kind === "max_rerolls" && value > counted)
	return rise && typed > counted ? { counted, from: rise.start } : null
}

/** The day the Reroll Pack goes on sale, or null with no date for it. */
export const rerollPackStart = (careerPeriods: CareerPeriod[]): string | null =>
	careerPeriods.find(({ kind }) => kind === "reroll_pack")?.start ?? null

/**
 * A player's careers from `now` (the projection's instant, projectionAnchor) to
 * any later date.
 *
 * The calendar is cut ONCE, into runs of days that are all of one kind, so
 * asking for another date only adds up a few runs: the forecast chart asks for
 * every day of the plan.
 */
export function careerExpenses(
	stats: UserStats,
	k: CalculationConstants,
	careerPeriods: CareerPeriod[] | null,
	now: Date
): CareerExpenses {
	const settings = careerSettings(stats, careerPeriods)
	if (!settings || careerPeriods === null) return { stretchesTo: () => [], caratsTo: () => 0 }

	const first = firstReset(now.getTime())
	const periods = careerPeriods
		.map(({ kind, value, start, end }) => ({
			kind, value, from: firstReset(Date.parse(start)), to: end === null ? Infinity : lastReset(Date.parse(end)),
		}))
		// Not one that is over, or a date that can't be read. A change that never
		// ends and has already started is in the first run.
		.filter((period) => period.to >= first && period.to >= period.from)

	// The days on which something starts or stops, and what each run of days
	// between two of them is like.
	const cuts = [...new Set([first, ...periods.flatMap(({ from, to }) => [Math.max(first, from), to + 1])])].sort((a, b) => a - b)
	const runs = cuts.map((from, index) => ({
		from,
		until: cuts[index + 1] ?? Infinity,
		kind: kindOfDay(settings, k, periods.filter((period) => from >= period.from && from <= period.to)),
	}))

	const stretchesTo = (end: Date): CareerStretch[] => {
		const last = lastReset(end.getTime())
		const byKind = new Map<string, CareerDayKind & { days: number }>()
		for (const { from, until, kind } of runs) {
			const days = Math.min(until, last + 1) - from
			if (days <= 0) continue
			const key = `${kind.careerTp}/${kind.rewardPercent}/${kind.rerolls}`
			byKind.set(key, { ...kind, days: days + (byKind.get(key)?.days ?? 0) })
		}
		return [...byKind.values()]
			// Alike but for the rerolls: in the order they come.
			.sort((a, b) => b.careerTp - a.careerTp || a.rewardPercent - b.rewardPercent)
			.map((kind) => {
				const day = careerDay(settings, k, kind)
				return { ...kind, ...day, carats: wholeCarats(kind.days, day.net) }
			})
	}

	return {
		stretchesTo,
		caratsTo: (end) => stretchesTo(end).reduce((sum, stretch) => sum + stretch.carats, 0),
	}
}

/** A career's TP on a cheap day, by how many times smaller it is than usual. */
const TP_WORDS: Record<number, string> = { 2: "half", 3: "1/3" }
const REWARD_WORDS: Record<number, string> = { 200: "double", 300: "triple", 400: "quadruple" }

/**
 * A kind of day in words, one and many, for the working: "ordinary day", "days
 * at half TP with double rewards". `sayRerolls` adds them, for a player whose
 * days differ by how many they pay for: "ordinary days with 3 rerolls".
 */
export function careerDayName({ careerTp, rewardPercent, rerolls }: CareerDayKind, k: CalculationConstants, sayRerolls = false): [string, string] {
	const tp = careerTp === k.career_tp ? "" : ` at ${TP_WORDS[k.career_tp / careerTp] ?? careerTp} TP`
	const extras = [
		...(rewardPercent === 100 ? [] : [`${REWARD_WORDS[rewardPercent] ?? `${rewardPercent}%`} rewards`]),
		...(sayRerolls ? [rerolls === 0 ? "free rerolls" : countLabel(rerolls, "reroll")] : []),
	]
	const ordinary = tp || rewardPercent !== 100 ? "" : "ordinary "
	const rest = tp + (extras.length > 0 ? ` with ${extras.join(" and ")}` : "")
	return [`${ordinary}day${rest}`, `${ordinary}days${rest}`]
}
