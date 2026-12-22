/**
 * The Team Trials tests' shared pieces: the game's rule tables as the API
 * serves them (a copy of backend/scripts/data/master_snapshot/team_trials.json)
 * and the owner's real team from the match of 2026-12-11, the one the game
 * showed as Team Rank 284,204.
 *
 * Each runner is her evaluation and the three letters her race reads
 * (distance, surface, strategy; 7 is A, 8 is S, 6 is B). Nothing else of her
 * is needed for the sum, and nothing else is kept.
 */

import rulesJson from "./teamTrialsRules.json"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { TeamTrialsRules, TrialsRaceKey, TrialsRaces, TrialsStyle } from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import { newSlot, type TrialsBook } from "../../utils/teamTrialsLineup"
import { trialsRace, type Aptitudes } from "../../utils/teamTrialsRating"

export const RULES = rulesJson as TeamTrialsRules

export const BLANK: Aptitudes = {
	turf: null, dirt: null, short: null, mile: null, medium: null, long: null, front: null, pace: null, late: null, end: null,
}

/** Every letter A: the common case, and the base the fixtures change one letter of. */
export const ALL_A: Aptitudes = {
	turf: 7, dirt: 7, short: 7, mile: 7, medium: 7, long: 7, front: 7, pace: 7, late: 7, end: 7,
}

export function makeUma(id: number, extra: Partial<CatalogueUma> = {}): CatalogueUma {
	return {
		id, name: `Uma ${id}`, image: null, portrait: null, rarity: 3, running_style: null,
		character_id: 1000 + id, game_id: id, is_variant: false, apt: ALL_A, skills: [], ...extra,
	}
}

export function makeVeteran(id: number, uma: number, extra: Partial<TrainedUma> = {}): TrainedUma {
	return {
		id, uma, label: "", apt: ALL_A, skills: [], speed: 1200, stamina: 1000, power: 1000, guts: 600, wit: 900,
		rank_score: 18000, rank_grade: 19, source: "import", import_key: id, missing_from_import: false, memo: "",
		is_borrowed: false, trained_at: null, has_game_data: true, created_at: "", updated_at: "", ...extra,
	}
}

export function makeBook(umas: CatalogueUma[], veterans: TrainedUma[]): TrialsBook {
	return {
		umasById: new Map(umas.map((uma) => [uma.id, uma])),
		veteransById: new Map(veterans.map((veteran) => [veteran.id, veteran])),
	}
}

/** [evaluation, distance letter, surface letter, strategy letter], Ace first. */
type OwnerRunner = [number, number, number, number]

export const OWNER_TEAM: Record<TrialsRaceKey, OwnerRunner[]> = {
	sprint: [[19453, 7, 8, 7], [18773, 7, 7, 7], [17558, 7, 7, 7]],
	mile: [[17898, 7, 7, 7], [19579, 7, 7, 7], [19615, 7, 7, 7]],
	medium: [[17688, 7, 7, 7], [19412, 8, 7, 7], [24089, 7, 7, 8]],
	long: [[17283, 7, 7, 7], [18375, 7, 7, 7], [18304, 7, 7, 7]],
	// The Ace is Oguri Cap (Christmas) with Dirt B: 15,849 of her 17,611 counts.
	dirt: [[17611, 7, 6, 7], [19104, 7, 7, 7], [19575, 7, 8, 7]],
}

/** The game's own figure for that team, read off its Edit Team screen. */
export const OWNER_TEAM_RANK = 284_204

/**
 * The owner's team as a lineup with its book: fifteen umas, fifteen
 * veterans, everyone on Pace (the strategy letter is what counts, and each
 * veteran's Pace letter is set to her real strategy letter).
 */
export function ownerLineup(style: TrialsStyle = "pace"): { races: TrialsRaces; book: TrialsBook } {
	const umas: CatalogueUma[] = []
	const veterans: TrainedUma[] = []
	const races = {} as TrialsRaces
	let id = 0
	for (const key of Object.keys(OWNER_TEAM) as TrialsRaceKey[]) {
		const race = trialsRace(key)
		races[key] = OWNER_TEAM[key].map(([score, distance, surface, styleLetter]) => {
			id += 1
			umas.push(makeUma(id))
			veterans.push(makeVeteran(id, id, { rank_score: score, apt: { ...ALL_A, [race.distance]: distance, [race.surface]: surface, [style]: styleLetter } }))
			return newSlot(id, style, id)
		})
	}
	return { races, book: makeBook(umas, veterans) }
}
