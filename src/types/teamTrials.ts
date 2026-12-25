/**
 * The Team Trials planner (/app/team-trials): the game's rule tables and a
 * player's two lineups.
 *
 * Mirrors backend/calculatorapi/views/team_trials.py; shapes and refusals in
 * backend/docs/api-reference.md ("/team-trials/rules", "/team-trials/lineups").
 * notes/team-trials-plan.md is the plan.
 */

// ── The game's tables (GET /team-trials/rules) ───────────────────────────────

/**
 * One line of the game's score table (`team_stadium_raw_score`). What the
 * condition numbers mean is the game's, read in utils/teamTrialsOffer.ts:
 * type 8 is "a skill fired" (value 1 the skill's rarity, value 2 a unique's
 * level), 7 Strong Start, 9 Good Positioning, 3 a placing, 1 a margin.
 */
export interface TrialsScoreLine {
	id: number
	condition_type: number
	condition_value_1: number
	condition_value_2: number
	score: number
	name: string
	description: string
}

export interface TrialsBonus {
	id: number
	condition_type: number
	condition_value_1: number
	condition_value_2: number
	/** In ten-thousandths: 1000 is 10%. */
	score_rate: number
	name: string
}

/**
 * How much of a veteran's evaluation counts toward Team Rank for one aptitude
 * letter. `proper_type` 1 is the distance, 2 the surface, 3 the strategy;
 * `proper_rank` 1..8 is G..S; `rate` is in ten-thousandths (10000 is all of it).
 */
export interface TrialsEvaluationRate {
	proper_type: number
	proper_rank: number
	rate: number
}

/** One step of the Team Rank ladder, with the name read off its icon ("SS3"). */
export interface TrialsRankStep {
	step: number
	/** 1..12: which frame the emblem wears. */
	group: number
	min: number
	max: number
	carats: number
	name: string
}

export interface TrialsClass {
	team_class: number
	runners_per_race: number
	class_up_range: number
	class_down_range: number
}

export interface TeamTrialsRules {
	scores: TrialsScoreLine[]
	bonuses: TrialsBonus[]
	support_bonus: Array<{ level: number; score_rate: number }>
	evaluation_rates: TrialsEvaluationRate[]
	rank_steps: TrialsRankStep[]
	classes: TrialsClass[]
}

/**
 * GET /team-trials/affinity: what a lineage's affinity is added up from
 * (utils/affinity.ts). `members` are character ids; a saddle's `group` is
 * shared by the same race at another venue, `type` 3 is a single G1 and
 * `grade` its first race's (100 G1). backend/docs/api-reference.md has the rest.
 */
export interface AffinityTables {
	relations: Array<{ type: number; point: number; members: number[] }>
	ranks: Array<{ rank: number; min: number; max: number }>
	saddles: Array<{ id: number; group: number; type: number; grade: number | null }>
}

// ── A lineup ─────────────────────────────────────────────────────────────────

export type TrialsRaceKey = "sprint" | "mile" | "medium" | "long" | "dirt"

/** The four strategies Team Trials runs (no Runaway: it is a Front runner's skill). */
export type TrialsStyle = "front" | "pace" | "late" | "end"

export type TrialsLineupKind = "current" | "goal"

/**
 * One runner's place. An uma and a strategy, and optionally the player's own
 * veteran of that outfit. Without a veteran it is a PLAN: it adds nothing to
 * the current Team Rank.
 *
 * `target_score` is the evaluation to train toward: a plan's, or a stronger
 * runner's. The server clears it on the Current lineup's linked slots.
 *
 * `retrain` is "the same uma, stronger": her veteran stays linked and the Goal
 * counts her target. The server keeps it only on the Goal with a veteran.
 * ALWAYS SENT: the server reads a save with no `retrain` key as an old tab's
 * and works it out from the target (views/team_trials.py).
 *
 * `planned_runner` is the key of the planned runner the slot runs (below), or
 * null. With one, the plan owns her style and target: the server saves the
 * slot's `target_score` null and its style from the plan. ALWAYS SENT, like
 * `retrain`: a save with no `planned_runner` key is an old tab's, and the
 * server carries the old slot's plan over.
 *
 * The server still stores and sends three target letters; the page stopped
 * reading and sending them (utils/teamTrialsLineup.ts normaliseRaces drops them).
 */
export interface TrialsSlot {
	uma: number
	style: TrialsStyle
	trained_uma: number | null
	target_score: number | null
	retrain: boolean
	planned_runner: string | null
}

/** Every race's three places, in order: index 0 is the Ace. An empty place is null. */
export type TrialsRaces = Record<TrialsRaceKey, Array<TrialsSlot | null>>

/** One place on the board. */
export interface TrialsPlace {
	race: TrialsRaceKey
	index: number
}

/** One lineup as the server sends it. */
export interface TrialsLineupPayload {
	kind: TrialsLineupKind
	updated_at: string
	races: TrialsRaces
}

/** One card of a planned runner's deck. `slot` 1..6; 6 is the borrowed card. */
export interface TrialsPlannedCard {
	slot: number
	support_card: number
}

/** One of a planned runner's two parents: an outfit, and optionally the player's own veteran of it. */
export interface TrialsPlannedParent {
	position: 1 | 2
	uma: number
	trained_uma: number | null
	/**
	 * A BORROWED parent's own sparks as the player typed them (utils/typedSparks.ts):
	 * the game's factor ids. Empty on a linked veteran, whose sparks come from
	 * her file. Optional: a parent made before the field, or by a picker that
	 * doesn't set it, has none, and a save without the key keeps what the
	 * server holds for the same outfit in the same place.
	 */
	sparks?: number[]
}

/**
 * An uma the player plans for one race (notes/team-trials-plan-2.md, PR 5):
 * the race page's bench. One list per account and race, shared by both
 * lineups; a slot points at one by `key`.
 *
 * `key` is a UUID the PAGE makes (crypto.randomUUID), and a PUT to it is an
 * upsert, so a plan made and slotted in one gesture needs no server id.
 * `race` and `uma` are fixed once made. A PUT replaces the plan WHOLE, cards
 * and parents included: always send back the ones loaded.
 */
export interface TrialsPlannedRunner {
	key: string
	race: TrialsRaceKey
	uma: number
	style: TrialsStyle
	target_score: number | null
	/** Her place on the race's bench. A new plan goes to the foot. */
	order: number
	updated_at: string
	cards: TrialsPlannedCard[]
	parents: TrialsPlannedParent[]
	/**
	 * The player's own note on this uma. Absent from an API older than the
	 * field; a PUT without it keeps the stored note, so an old tab can't wipe it.
	 */
	note?: string
}

/** What a plan PUT sends (the server owns `key` from the path, `order` and `updated_at`). */
export type TrialsPlannedRunnerInput = Pick<
	TrialsPlannedRunner,
	"race" | "uma" | "style" | "target_score" | "cards" | "parents" | "note"
>

/**
 * GET /team-trials/lineups: a kind never saved is null, and every planned
 * runner on the account. `planned_runners` is read as optional: a cache
 * written before the field, or a test, may not have it.
 */
export interface TrialsLineupsPayload {
	current: TrialsLineupPayload | null
	goal: TrialsLineupPayload | null
	planned_runners?: TrialsPlannedRunner[]
}

/** How a finished week left the player's class. Blank while the week runs, or when nobody said. */
export type TrialsWeekEnd = "" | "up" | "stayed" | "down"

/**
 * One week of the log: the BEST match of that week, since only a week's best
 * counts toward the class. `week_start` is the Monday the week opened on
 * ("2026-12-14"); the week itself turns at 15:00 UTC that day.
 */
export interface TrialsWeek {
	week_start: string
	class_name: string
	best_score: number
	/** Of the match's five races. Null when it was not written down. */
	races_won: number | null
	matches: number
	/** The trainee (an uma id) who scored most in that match, and her points. */
	top_uma: number | null
	top_score: number | null
	ended: TrialsWeekEnd
	updated_at: string
	/**
	 * The player's note on the week. Absent from an API older than the field;
	 * a save without it keeps the stored note.
	 */
	note?: string
}

/** What a save sends: the row whole, bar the two fields the server owns. */
export type TrialsWeekInput = Omit<TrialsWeek, "week_start" | "updated_at">

/** GET /team-trials/weeks: the running week's Monday, and every logged week, newest first. */
export interface TrialsWeeksPayload {
	this_week: string
	weeks: TrialsWeek[]
}

/**
 * A runner in a stored match (GET /team-trials/matches). `import_key` is the
 * game's id for the veteran, with `card` the statistics' key; `uma` and `trained_uma` are
 * the server's links, null when the site has no such row. `score` is hers as
 * the game shows it, `base` before bonuses.
 */
export interface StoredRunner {
	race: TrialsRaceKey
	/** 1 is the Ace. */
	position: number
	/** The outfit's game id. */
	card: number
	uma: number | null
	trained_uma: number | null
	import_key: number | null
	style: TrialsStyle | ""
	place: number
	score: number
	base: number
}

/** A match the account stored from a match file. `score` is the game's total, Victory included. */
export interface StoredMatch {
	id: number
	/** ISO moment: the match's address. */
	played_at: string
	week_start: string
	score: number
	victory: number
	races_won: number
	won_races: TrialsRaceKey[]
	support: number
	class_name: string
	/** In the game's race order, Ace first. */
	runners: StoredRunner[]
}

/** GET /team-trials/matches: the newest 500, newest first. */
export interface TrialsMatchesPayload {
	matches: StoredMatch[]
}

/**
 * GET /team-trials/matches/skills: how often each veteran's skills fired, by
 * veteran (`card` is her outfit's game id) and race, over the same newest 500 matches as the list. Each skill
 * is `[game id, fired, of]`: `of` the matches she carried it in, `fired` how
 * many of those it fired in. A match with no readable replay is left out.
 */
export interface TrialsSkillTally {
	runners: Array<{ import_key: number; card: number; race: TrialsRaceKey; skills: Array<[number, number, number]> }>
}

/** One match as a POST sends it (utils/teamTrialsMatch.ts `matchPost`). */
export interface TrialsMatchPost {
	played_at: string
	score: number
	victory: number
	races_won: number
	won_races: TrialsRaceKey[]
	support: number
	class_name: string
	/** The page logged it into its week before: store it, don't count it again. */
	counted: boolean
	runners: Array<{
		race: TrialsRaceKey
		position: number
		card: number
		import_key: number | null
		style: TrialsStyle | null
		place: number
		score: number
		base: number
		skills: Array<[number, number]>
		fired: number[]
	}>
}

/**
 * POST /team-trials/matches: each match in the order sent, and the week rows
 * the save changed. An account keeps its newest 1,000: once full, a match older
 * than those is not stored (`id` null, `new` false).
 */
export interface TrialsMatchesSaved {
	matches: Array<{ id: number | null; played_at: string; new: boolean }>
	weeks: TrialsWeek[]
}
