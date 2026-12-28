/**
 * A player's veterans: umas they finished training (the Collection page).
 *
 * Mirrors backend/calculatorapi/views/trained_uma.py; shapes and refusals in
 * backend/docs/api-reference.md ("/trained-umas"). Account only.
 */

import type { AptitudeKey } from "./pvpTeam"

export type StatKey = "speed" | "stamina" | "power" | "guts" | "wit"

export interface VeteranSkill {
	skill: number
	/** 1 for most skills; a unique skill levels up. */
	level: number
}

/** What a hand entry sends (POST) and an edit may send (PATCH). */
export interface VeteranInput extends Record<StatKey, number> {
	uma: number
	label: string
	/** The game's 1..8 (G..S), null when not known. */
	apt: Record<AptitudeKey, number | null>
	skills: VeteranSkill[]
	/** The evaluation score the game shows on her; a hand entry may type it. */
	rank_score?: number | null
	/** The site's own note; left out by a page whose API has no notes. */
	note?: string
}

export interface TrainedUma extends VeteranInput {
	id: number
	rank_score: number | null
	/** The game's grade number for that score (utils/veteranGrade.ts reads it); null for a hand entry. */
	rank_grade: number | null
	/**
	 * "import": read from the game's export. "lookup": found by Partner ID, the
	 * player's own or a friend's. "manual": typed in. The first two carry the
	 * game's numbers, which stay fixed: ask utils/trainedUmas.ts hasGameNumbers,
	 * never `source === "import"`, unless "came from the file" is what you mean.
	 */
	source: "import" | "lookup" | "manual"
	import_key: number | null
	/** Kept by a re-import only because a logged CM run links it. */
	missing_from_import: boolean
	/** The player's own note on her, from the game. Shown only to them. */
	memo: string
	/**
	 * The site's own note on her, written here (never by an import, which owns
	 * the memo above). Shown only to her owner. Absent from an API older than
	 * the field, which is how the page knows to hide the field.
	 */
	note?: string
	/**
	 * The lock the player put on her in the game (`is_locked` in the export),
	 * which the game calls a favorite; false for a hand entry. The Team Trials
	 * parent picker filters on it. Absent from an API older than the field.
	 */
	is_locked?: boolean
	/**
	 * The icon the player gave that favorite: the game's asset number, 1 to 15
	 * (team-trials/gameArt.ts favoriteIconSrc). Null when she is no favorite;
	 * absent from an API older than the field, when a favorite shows a plain mark.
	 */
	favorite_icon?: number | null
	/**
	 * How many spark upgrades her file lists, her parents' included, so the
	 * umadump watch can tell the game raised one. Absent from an API older than the field.
	 */
	spark_upgrades?: number
	/** Another player's veteran (a rental), from the game. */
	is_borrowed: boolean
	/**
	 * The strategy she was trained on, the game's 1..4 (Front, Pace, Late,
	 * End), from an import; null for a hand entry. Team Trials starts her on
	 * it. Absent from an API older than the field.
	 */
	running_style?: number | null
	/** When the game says she finished training (ISO), null for a hand entry. The list's order. */
	trained_at: string | null
	/** Whether the raw game object is kept (GET /trained-umas/<id> sends it as `game_data`). */
	has_game_data: boolean
	created_at: string
	updated_at: string
}

/** What a spark is, by the colour a player knows it by (backend models/spark.py). */
export type SparkKind = "stat" | "aptitude" | "unique" | "skill" | "race" | "scenario" | "carnival"

export interface SparkName {
	name: string
	kind: SparkKind
	/** 1..3. */
	stars: number
}

/**
 * GET /trained-umas/sparks: every veteran's sparks as they are now, upgrades and
 * all. A veteran is three lists of ids, hers and each of her two parents'; one
 * with no game file is absent, which is "not known" and not "none".
 */
export interface VeteranSparks {
	sparks: Record<string, SparkName>
	veterans: Record<string, number[][]>
}

/** One veteran as GET /trained-umas/<id> sends her: the list's fields plus her game data. */
export interface VeteranDetail extends TrainedUma {
	/** The game's whole object for her, null for a hand entry. Read only through utils/veteranGameData.ts. */
	game_data: Record<string, unknown> | null
	/** Her sparks' and her lineage's names, keyed by the game's id. Absent from an API older than the field. */
	sparks?: Record<string, SparkName>
}
