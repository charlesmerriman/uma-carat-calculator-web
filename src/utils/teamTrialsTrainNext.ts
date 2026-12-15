/**
 * Train next, "By letters": per race, the slot of the CURRENT lineup that
 * adds the least to Team Rank, and how much more a veteran at the player's
 * own usual level would add there.
 *
 * TEAM RANK AND NOTHING MORE. The gap is a Team Rank figure: evaluation times
 * the three letters' rates. It says nothing about who wins a race, and the
 * tab says so once (Daptrius, 2026-12-11: rating is not winning). For the same
 * reason all four strategies are listed, with the ones her race-mates already
 * run marked as a fact; none is left out as if doubling up were a mistake.
 *
 * "THE PLAYER'S OWN USUAL LEVEL" is the average evaluation of their fifteen
 * best veterans (fewer when they have fewer), counted at A in all three
 * letters. So the gap is "what one more veteran like the ones you already
 * train would add here", never a figure the player has no way to reach.
 *
 * THE UMAS LISTED start at A or better in the race's distance and surface on
 * their own (the catalogue's starting letters), one outfit per character, and
 * never a character already on the team. They are the catalogue's facts, not
 * a pick from the player's bench.
 *
 * Pure: no React, no fetch. The rules are a parameter.
 */

import type { CatalogueUma } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsRaces, TrialsSlot, TrialsStyle } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { slotRating, whereOnTeam, type TrialsBook } from "./teamTrialsLineup"
import { TRIALS_RACES, TRIALS_STYLES, ratingOf, type Aptitudes, type TrialsRace } from "./teamTrialsRating"

/** Veterans averaged for the player's usual level. */
export const TOP_VETERANS = 15
/** A slot this close to that level is not called a gap. */
export const GAP_MIN = 1500
/** Umas listed under a gap. */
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
	/** All four strategies; `taken` when another of the race's runners is on it. */
	styles: Array<{ key: TrialsStyle; label: string; taken: boolean }>
	/** Umas that start at A in both letters, and how many more there are. */
	fits: CatalogueUma[]
	moreFits: number
}

/** The average evaluation of the player's best `TOP_VETERANS`, or null with none on record. */
export function usualLevel(veterans: TrainedUma[]): number | null {
	const scores = veterans.flatMap((veteran) => (veteran.rank_score != null ? [veteran.rank_score] : []))
	if (scores.length === 0) return null
	const top = scores.sort((a, b) => b - a).slice(0, TOP_VETERANS)
	return Math.round(top.reduce((sum, score) => sum + score, 0) / top.length)
}

/** Umas whose own letters start at A in the race's distance and surface, one per character, none on the team. */
function fitsFor(race: TrialsRace, races: TrialsRaces, umas: CatalogueUma[], book: TrialsBook): CatalogueUma[] {
	const seen = new Set<number>()
	const out: CatalogueUma[] = []
	for (const uma of umas) {
		if ((uma.apt[race.distance] ?? 0) < A || (uma.apt[race.surface] ?? 0) < A) continue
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
export function trainGaps({ rules, races, perRace, book, veterans, umas }: {
	rules: TeamTrialsRules
	/** The CURRENT lineup. */
	races: TrialsRaces
	perRace: number
	book: TrialsBook
	veterans: TrainedUma[]
	umas: CatalogueUma[]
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
		const taken = new Set(slots.flatMap((slot, at) => (slot && at !== index ? [slot.style] : [])))
		const fits = fitsFor(race, races, umas, book)
		gaps.push({
			race, index, slot: slots[index] ?? null, counts, level, gain,
			styles: TRIALS_STYLES.map((style) => ({ key: style.key, label: style.label, taken: taken.has(style.key) })),
			fits: fits.slice(0, FITS_SHOWN),
			moreFits: Math.max(0, fits.length - FITS_SHOWN),
		})
	}
	return gaps.sort((a, b) => b.gain - a.gain)
}
