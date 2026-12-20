/**
 * Train next, "From your lineup": per race, the slot of the CURRENT lineup
 * that adds the least to Team Rank, and how much more a veteran at the
 * player's own usual level would add there. The owner's words to Daptrius
 * (2026-12-18): "It finds your weakest counted slot and sizes it by what a
 * veteran at your top-15 average eval would add".
 *
 * TEAM RANK AND NOTHING MORE. The gap is a Team Rank figure: evaluation times
 * the three letters' rates. It says nothing about who wins a race (Daptrius,
 * 2026-12-11: rating is not winning), so the tab names no strategy to run
 * and no veteran to swap in (the page names no replacement veteran).
 *
 * "THE PLAYER'S OWN USUAL LEVEL" is the average evaluation of their fifteen
 * best veterans (fewer when they have fewer), counted at A in all three
 * letters. So the gap is "what one more veteran like the ones you already
 * train would add here", never a figure the player has no way to reach. The
 * game's table rates every A at 100%, so the level is that average itself,
 * the same in every race: the tab says it once, above the gaps.
 *
 * THE UMAS LISTED under a gap (`umasFor`) are the catalogue's, never the
 * player's bench, and read ONE of the race's two letters at a time, the
 * player's pick (Daptrius, 2026-12-18: surface and distance "should be
 * separate. Many of the best Umas at a specific distance require aptitude
 * modification"). See `umasFor` for the rest.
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

/** Veterans averaged for the player's usual level. */
export const TOP_VETERANS = 15
/** A slot this close to that level is not called a gap. */
export const GAP_MIN = 1500
/** Umas a gap shows before "Show all". */
export const FITS_SHOWN = 5
/** A, on the game's 1..8. */
const A = 7

const ALL_A: Aptitudes = { turf: A, dirt: A, short: A, mile: A, medium: A, long: A, front: A, pace: A, late: A, end: A }

export interface TrainGap {
	race: TrialsRace
	/** The place in the race, 0 the Ace. */
	index: number
	/** Who is there now, null for an empty place. */
	slot: TrialsSlot | null
	/** What the place adds to Team Rank today, and what it would at the player's usual level. */
	counts: number
	level: number
	gain: number
}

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

/**
 * Each race's weakest counted place, biggest gap first; a race whose weakest
 * place is within `GAP_MIN` of the player's level is left out. Empty with no
 * veteran evaluation to take a level from.
 */
export function trainGaps({ rules, races, perRace, book, veterans }: {
	rules: TeamTrialsRules
	/** The CURRENT lineup. */
	races: TrialsRaces
	perRace: number
	book: TrialsBook
	veterans: TrainedUma[]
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
		gaps.push({ race, index, slot: slots[index] ?? null, counts, level, gain })
	}
	return gaps.sort((a, b) => b.gain - a.gain)
}
