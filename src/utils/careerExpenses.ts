/**
 * CAREERS: the carats a player's daily training runs spend on TP refills, and
 * the carats their races win.
 *
 * TP is the game's energy. Starting a career costs 30, a spark reroll 30 more,
 * and 10 carats buy 30. Some races pay carats. So a player who runs careers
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
 * than 20 races pay in a day (`averagePaidRaces`). Every figure in the table is a constant from the API.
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
 * AN AVERAGE, NOT A RECEIPT. A day of 112 carats is 11.2 refills: some days 11
 * and some 12. The wins are an average too. Each kind of
 * day is rounded once, on its whole count, so the same date always gives the
 * same whole number.
 *
 * It can be negative, the one income source that can. It still depends on
 * nothing but the date, which is the rule the projection rests on.
 */

import type { UserStats } from "../types"
import type { CareerPeriod } from "../types/careers"
import type { CalculationConstants } from "../types/constants"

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
	rerollsPerCareer: number
}

/**
 * The player's careers, or null when there are none to count: careers closed to
 * this visitor (`careerPeriods` is null, hooks/useCareersAccess.ts), switched
 * off, no careers typed yet, or an API older than the setting. The one answer to
 * "does Careers count".
 *
 * Rerolls are capped HERE, at what the game allows today, for the same reason
 * as the shop tickets (shopTicketsPerMonth): the saved count is left alone.
 */
export function careerSettings(
	stats: UserStats,
	k: CalculationConstants,
	careerPeriods: CareerPeriod[] | null
): CareerSettings | null {
	if (careerPeriods === null) return null
	const careersPerDay = Math.max(0, stats.careers_per_day ?? 0)
	if (stats.careers_enabled !== true || careersPerDay === 0) return null
	return {
		careersPerDay,
		racesPerCareer: Math.max(0, stats.races_per_career ?? 0),
		rerollsPerCareer: Math.min(Math.max(0, stats.rerolls_per_career ?? 0), k.career_max_rerolls),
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

/** What the game is giving on a day: a career's TP, and race carats as a percentage of the usual. */
export interface CareerDayKind {
	careerTp: number
	rewardPercent: number
}

export interface CareerDay {
	spent: number
	won: number
	/** `won - spent`. Not rounded: a stretch of days rounds once. */
	net: number
}

export const ordinaryDay = (k: CalculationConstants): CareerDayKind => ({ careerTp: k.career_tp, rewardPercent: 100 })

/** One day's carats. The tile's figures and the projection both come from here. */
export function careerDay(settings: CareerSettings, k: CalculationConstants, kind: CareerDayKind): CareerDay {
	const { careersPerDay, racesPerCareer, rerollsPerCareer } = settings
	const tp = careersPerDay * (kind.careerTp + rerollsPerCareer * k.reroll_tp)
	const toBuy = Math.max(0, tp - k.career_free_tp_per_day)
	const spent = (toBuy * k.refill_carats) / k.tp_per_refill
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
	const settings = careerSettings(stats, k, careerPeriods)
	if (!settings || careerPeriods === null) return { stretchesTo: () => [], caratsTo: () => 0 }

	const first = firstReset(now.getTime())
	const periods = careerPeriods
		.map(({ kind, value, start, end }) => ({
			kind, value, from: firstReset(Date.parse(start)), to: lastReset(Date.parse(end)),
		}))
		// Not one that is over, or a date that can't be read.
		.filter((period) => period.to >= first && period.to >= period.from)

	// The days on which something starts or stops, and what each run of days
	// between two of them is like.
	const cuts = [...new Set([first, ...periods.flatMap(({ from, to }) => [Math.max(first, from), to + 1])])].sort((a, b) => a - b)
	const usual = ordinaryDay(k)
	const runs = cuts.map((from, index) => {
		const kind = { ...usual }
		for (const period of periods) {
			if (from < period.from || from > period.to) continue
			if (period.kind === "tp") kind.careerTp = Math.min(kind.careerTp, period.value)
			else kind.rewardPercent = Math.max(kind.rewardPercent, period.value)
		}
		return { from, until: cuts[index + 1] ?? Infinity, kind }
	})

	const stretchesTo = (end: Date): CareerStretch[] => {
		const last = lastReset(end.getTime())
		const byKind = new Map<string, CareerDayKind & { days: number }>()
		for (const { from, until, kind } of runs) {
			const days = Math.min(until, last + 1) - from
			if (days <= 0) continue
			const key = `${kind.careerTp}/${kind.rewardPercent}`
			byKind.set(key, { ...kind, days: days + (byKind.get(key)?.days ?? 0) })
		}
		return [...byKind.values()]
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
const REWARD_WORDS: Record<number, string> = { 200: "double", 300: "triple" }

/** A kind of day in words, one and many, for the working: "ordinary day", "days at half TP with double rewards". */
export function careerDayName({ careerTp, rewardPercent }: CareerDayKind, k: CalculationConstants): [string, string] {
	const tp = careerTp === k.career_tp ? "" : ` at ${TP_WORDS[k.career_tp / careerTp] ?? careerTp} TP`
	const rewards = rewardPercent === 100 ? "" : ` with ${REWARD_WORDS[rewardPercent] ?? `${rewardPercent}%`} rewards`
	return tp || rewards ? [`day${tp}${rewards}`, `days${tp}${rewards}`] : ["ordinary day", "ordinary days"]
}
