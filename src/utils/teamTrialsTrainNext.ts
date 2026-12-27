/**
 * Train next, "From your lineup": the places of the CURRENT lineup to train
 * for first (`trainPlaces`).
 *
 * MATCH AVERAGES FIRST, TEAM RANK WHERE THERE ARE NONE (the team, 2026-12-21).
 * Until then this read Team Rank and nothing more, so it named umas who score
 * well and missed the ones who don't: rating is not scoring. Now:
 *
 *   1. A place whose veteran has PERCENTILE_FLOOR (5) or more stored matches in
 *      that race is judged by her match average, the figure the board shows
 *      (Ace and support bonuses in it). Lowest first across the WHOLE team, so
 *      two can come from one race. The `AVERAGED_SHOWN` lowest are listed.
 *   2. Every other place (empty, a plan, a veteran with under 5 matches) is
 *      judged the old way, by Team Rank, and comes after: each race's weakest
 *      of those places, sized by what a veteran at the player's own usual
 *      level would add there. With no stored matches that is the whole list.
 *
 * Worked example, the lowest two of the averaged shown:
 *
 *   place            who   matches   average   Team Rank   judged by
 *   Sprint, slot 2   A     8         41,300    18,600      average
 *   Medium, slot 2   B     8         45,900    17,600      average
 *   Medium, slot 3   C     6         60,400    16,900      average
 *   Mile, slot 3     D     4         39,000    17,500      Team Rank (under 5 matches)
 *   Dirt, slot 3     -     -         -         0           Team Rank (empty)
 *
 *   The usual level is 19,600. The list: A, B, then Dirt's empty place
 *   (+19,600), then D (+2,100). C has the lowest Team Rank of the averaged
 *   three and is not listed: she scores well. D's 39,000 is the lowest score,
 *   but four matches are too few to lead with.
 *
 * The page still names no strategy to run and no veteran to swap in (the
 * team, 2026-12-11).
 *
 * "THE PLAYER'S OWN USUAL LEVEL" is the average evaluation of their fifteen
 * best veterans (fewer when they have fewer), counted at A in all three
 * letters. So the gap is "what one more veteran like the ones you already
 * train would add here", never a figure the player has no way to reach. The
 * game's table rates every A at 100%, so the level is that average itself,
 * the same in every race: the tab says it once, above the cards, and only
 * when a place judged by Team Rank is among them.
 *
 * THE UMAS LISTED under a place (`umasFor`) are the catalogue's, never the
 * player's bench, and read ONE of the race's two letters at a time, the
 * player's pick (the team, 2026-12-18: surface and distance apart, since
 * many of the best umas at a distance need their aptitude raised). See `umasFor` for the rest.
 *
 * Pure: no React, no fetch, no clock. The rules are a parameter, and so is
 * each uma's Global standing (hooks/useGlobalAvailability.ts reads the clock).
 */

import type { AptitudeKey, CatalogueUma } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsRaces, TrialsSlot } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { passesGlobalFilter, type GlobalAvailability, type GlobalFilter } from "./globalAvailability"
import { slotRating, whereOnTeam, type TrialsBook } from "./teamTrialsLineup"
import { TRIALS_RACES, ratingOf, type Aptitudes, type TrialsRace } from "./teamTrialsRating"
import { PERCENTILE_FLOOR, firesLow, uniqueFirst, type RunnerStats, type SkillFire } from "./teamTrialsStats"

/** Veterans averaged for the player's usual level. */
export const TOP_VETERANS = 15
/** A slot this close to that level is not called a gap. */
export const GAP_MIN = 1500
/** Places judged by match average that are listed: the lowest five, as many as the races' gaps ever were. */
export const AVERAGED_SHOWN = 5
/** Umas a place shows before "Show all". */
export const FITS_SHOWN = 5
/** A, on the game's 1..8. */
const A = 7

const ALL_A: Aptitudes = { turf: A, dirt: A, short: A, mile: A, medium: A, long: A, front: A, pace: A, late: A, end: A }

interface Place {
	race: TrialsRace
	/** The place in the race, 0 the Ace. */
	index: number
	/** Who is there now, null for an empty place. */
	slot: TrialsSlot | null
	/** What the place adds to Team Rank today. */
	counts: number
}

/** A place judged by its veteran's match average. */
export interface AveragedPlace extends Place {
	/** Her figures in this race over the stored matches: PERCENTILE_FLOOR or more of them. */
	stats: RunnerStats
}

/** A place judged by Team Rank. */
export interface TrainGap extends Place {
	stats: null
	/** What the place would add at the player's usual level, and how much more that is. */
	level: number
	gain: number
}

export type TrainPlace = AveragedPlace | TrainGap

/** A slot's figures in its race over the stored matches, null with none (TrialsPlanner's `statsOf`). */
export type StatsOf = (slot: TrialsSlot, race: TrialsRace) => RunnerStats | null

/** The evaluations the usual level averages: the best `TOP_VETERANS` on record. */
function topScores(veterans: TrainedUma[]): number[] {
	const scores = veterans.flatMap((veteran) => (veteran.rank_score != null ? [veteran.rank_score] : []))
	return scores.sort((a, b) => b - a).slice(0, TOP_VETERANS)
}

/** The average evaluation of the player's best `TOP_VETERANS`, or null with none on record. */
export function usualLevel(veterans: TrainedUma[]): number | null {
	const top = topScores(veterans)
	if (top.length === 0) return null
	return Math.round(top.reduce((sum, score) => sum + score, 0) / top.length)
}

/** How many veterans that average is over: `TOP_VETERANS`, or fewer when fewer have an evaluation. */
export function usualCount(veterans: TrainedUma[]): number {
	return topScores(veterans).length
}

/** A list keeps "global" first, then "soon", then (under "All") "jp". */
const STANDING_ORDER: Record<GlobalAvailability, number> = { global: 0, soon: 1, jp: 2 }

/**
 * The umas listed under a gap: those whose own starting letter in `letter`
 * (one of the race's two, `raceLetters`) is A or better, that the player's
 * Global filter keeps (`DEFAULT_GLOBAL_FILTER`: out on Global or due within
 * six months), one outfit per character, and never a character already on
 * the team.
 *
 * In order: that letter, best first (S before A); then out on Global before
 * coming soon; then by name. Never by the race's other letter, not even as a
 * tie-break: that would read both again. A character with several outfits
 * shows the first in that order, so the filter is applied before an outfit
 * stands for her (a JP-only outfit never hides one that is out).
 */
export function umasFor({ letter, umas, races, book, filter, standing }: {
	/** One of the race's two letters (`raceLetters`). */
	letter: AptitudeKey
	/** The catalogue's umas. */
	umas: CatalogueUma[]
	/** The CURRENT lineup. */
	races: TrialsRaces
	book: TrialsBook
	filter: GlobalFilter
	/** Each uma's standing on Global today (hooks/useGlobalAvailability.ts `uma`). */
	standing: (uma: CatalogueUma) => GlobalAvailability
}): CatalogueUma[] {
	const rows = umas.flatMap((uma) => {
		const value = uma.apt[letter] ?? 0
		if (value < A) return []
		const where = standing(uma)
		return passesGlobalFilter(filter, where) ? [{ uma, value, where: STANDING_ORDER[where] }] : []
	})
	rows.sort((a, b) => b.value - a.value || a.where - b.where || a.uma.name.localeCompare(b.uma.name))
	const seen = new Set<number>()
	const out: CatalogueUma[] = []
	for (const { uma } of rows) {
		const character = uma.character_id ?? -uma.id
		if (seen.has(character) || whereOnTeam(races, uma.id, book)) continue
		seen.add(character)
		out.push(uma)
	}
	return out
}

/** Her figures in the race, when they are over enough matches to judge the place by. */
function judgedBy(slot: TrialsSlot | null, race: TrialsRace, statsOf: StatsOf | null): RunnerStats | null {
	const stats = slot && statsOf ? statsOf(slot, race) : null
	return stats && stats.matches >= PERCENTILE_FLOOR ? stats : null
}

/** The `AVERAGED_SHOWN` lowest match averages on the team, lowest first; equal ones keep the board's order. */
function averagedPlaces({ rules, races, perRace, book, statsOf }: {
	rules: TeamTrialsRules
	races: TrialsRaces
	perRace: number
	book: TrialsBook
	statsOf: StatsOf | null
}): AveragedPlace[] {
	const places = TRIALS_RACES.flatMap((race) =>
		races[race.key].slice(0, perRace).flatMap((slot, index) => {
			const stats = judgedBy(slot, race, statsOf)
			return stats ? [{ race, index, slot, counts: slotRating(rules, slot, race, book), stats }] : []
		})
	)
	return places.sort((a, b) => a.stats.average - b.stats.average).slice(0, AVERAGED_SHOWN)
}

/**
 * The places to train for (the header comment): the lowest match averages,
 * then the Team Rank gaps of the places that have none. `statsOf` null (no
 * matches stored, or the read failed) gives the gaps alone.
 */
export function trainPlaces(input: {
	rules: TeamTrialsRules
	/** The CURRENT lineup. */
	races: TrialsRaces
	perRace: number
	book: TrialsBook
	veterans: TrainedUma[]
	statsOf: StatsOf | null
}): TrainPlace[] {
	return [...averagedPlaces(input), ...trainGaps(input)]
}

/**
 * The skills to look at on an averaged card: those that fire in under half
 * her matches (`firesLow`, the race page's red lines), the least fired first,
 * with her own unique above them when it is one of them (`uniqueFirst`).
 */
export function failingSkills(fires: readonly SkillFire[] | undefined): SkillFire[] {
	// Shares compared by cross-multiplying, as skillFires does: no division.
	return (fires ?? []).filter(firesLow).sort((a, b) => uniqueFirst(a, b) || a.fired * b.of - b.fired * a.of)
}

/**
 * Each race's weakest counted place by Team Rank, biggest gap first; a race
 * whose weakest place is within `GAP_MIN` of the player's level is left out.
 * A place judged by its match average (`statsOf`) is not looked at here.
 * Empty with no veteran evaluation to take a level from.
 */
export function trainGaps({ rules, races, perRace, book, veterans, statsOf = null }: {
	rules: TeamTrialsRules
	/** The CURRENT lineup. */
	races: TrialsRaces
	perRace: number
	book: TrialsBook
	veterans: TrainedUma[]
	statsOf?: StatsOf | null
}): TrainGap[] {
	const average = usualLevel(veterans)
	if (average === null) return []
	const gaps: TrainGap[] = []
	for (const race of TRIALS_RACES) {
		const slots = races[race.key].slice(0, perRace)
		// The first of equals, so an all-empty race names its Ace's place.
		let index = 0
		let counts = Infinity
		slots.forEach((slot, at) => {
			if (judgedBy(slot, race, statsOf)) return
			const here = slotRating(rules, slot, race, book)
			if (here < counts) {
				counts = here
				index = at
			}
		})
		if (!Number.isFinite(counts)) continue
		// Every strategy's A rate is the same, so the level does not depend on which she would run.
		const level = ratingOf(rules, average, ALL_A, race, "pace")
		const gain = level - counts
		if (gain < GAP_MIN) continue
		gaps.push({ race, index, slot: slots[index] ?? null, counts, stats: null, level, gain })
	}
	return gaps.sort((a, b) => b.gain - a.gain)
}
