/**
 * Train next's "From your last match": one read match as a list of the
 * player's runners, lowest scorer first, each with the base points she did
 * NOT take and why (notes/team-trials-plan.md, "What a match file adds to
 * Train next").
 *
 * Only what the file states. Per runner: her points in three piles (placing,
 * skills, start and position); her unique, if it did not fire; the gold and
 * white skills she carries that did not fire, by name; a Good Positioning
 * line she missed and who was ahead; a missed Strong Start.
 *
 * WHICH LINE IS WHICH comes from the game's own score table (the rules'
 * `condition_type`: 8 a skill fired, 7 Strong Start, 9 Good Positioning),
 * never from a line's name. What a missed line would have been worth is the
 * table's figure for it, BEFORE the bonuses every line takes.
 *
 * "Did not fire" is this one match. Whether a skill COULD have fired on the
 * day is not judged here (a gated add-on in the plan).
 *
 * Pure: no React, no fetch, no clock.
 */

import type { CatalogueSkill, CatalogueUma } from "../types/pvpTeam"
import type { TeamTrialsRules } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import type { AheadOfHer, MatchRunner, TrialsMatch } from "./gameImport/umadumpTeamTrials"
import { veteranOf, type MatchBook } from "./teamTrialsMatch"
import { skillPoints } from "./teamTrialsOffer"
import { styleLabel, trialsRace, type TrialsRace } from "./teamTrialsRating"

// The score table's condition types (types/teamTrials.ts `TrialsScoreLine`).
const LINE_SKILL = 8
const LINE_START = 7
const LINE_POSITION = 9
/** Good Positioning's `condition_value_1`. */
const PHASES = [
	{ key: "mid", value: 1, label: "mid-race" },
	{ key: "late", value: 2, label: "late-race" },
] as const

const RARITY_WHITE = 1
const isUnique = (rarity: number) => rarity >= 3 && rarity <= 5

export type ReviewLineKind = "unique" | "gold" | "white" | "position" | "start"

/** One thing she did not take. */
export interface ReviewLine {
	kind: ReviewLineKind
	title: string
	note: string
	/** What it would have added, before bonuses. */
	points: number
}

export interface ReviewRow {
	race: TrialsRace
	/** Her place in the race's three: 0 is the Ace. */
	index: number
	runner: MatchRunner
	uma: CatalogueUma | undefined
	/** Her veteran, when she is still in the Collection. */
	veteran: TrainedUma | undefined
	/** Her base points in three piles; together they are her sheet before bonuses. */
	placing: number
	skills: number
	startAndPosition: number
	/** How many of her skills fired, of how many she carries. Null without a replay. */
	fired: number | null
	owned: number
	left: ReviewLine[]
}

export interface ReviewBook extends MatchBook {
	rules: TeamTrialsRules
	/** The catalogue's skills by the game's id. */
	skillsByGameId: Map<number, CatalogueSkill>
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

function aheadNote(ahead: AheadOfHer, runner: MatchRunner, book: ReviewBook): string {
	if (ahead === null || !runner.style) return ""
	const style = styleLabel(runner.style)
	if (ahead === "other") return `Behind a ${style} runner who isn't yours`
	return `Behind ${book.umasByGameId.get(ahead)?.name ?? "a team-mate"}, your own ${style} runner`
}

function reviewRunner(runner: MatchRunner, race: TrialsRace, index: number, hasReplay: boolean, book: ReviewBook): ReviewRow {
	const { rules } = book
	const lineOf = new Map(rules.scores.map((line) => [line.id, line]))
	const sumOf = (types: number[]) =>
		runner.lines.filter((line) => types.includes(lineOf.get(line.id)?.condition_type ?? -1)).reduce((sum, line) => sum + line.base, 0)
	const base = runner.lines.reduce((sum, line) => sum + line.base, 0)
	const skills = sumOf([LINE_SKILL])
	const startAndPosition = sumOf([LINE_START, LINE_POSITION])

	const left: ReviewLine[] = []
	if (hasReplay) {
		const fired = new Set(runner.fired)
		// Her skills that did not fire, as the catalogue knows them. One it does not know cannot be named or sized.
		const missed = runner.skills.flatMap((owned) => {
			const skill = fired.has(owned.id) ? undefined : book.skillsByGameId.get(owned.id)
			return skill ? [{ skill, level: owned.level }] : []
		})
		for (const { skill, level } of missed.filter((each) => isUnique(each.skill.rarity))) {
			left.push({ kind: "unique", title: `${skill.name} did not fire`, note: `Her unique, level ${level}`, points: skillPoints(rules, skill.rarity, level) })
		}
		// Gold and evolved together (the game scores them alike), then white.
		const groups = [
			{ kind: "gold" as const, word: "gold", rows: missed.filter((each) => !isUnique(each.skill.rarity) && each.skill.rarity !== RARITY_WHITE) },
			{ kind: "white" as const, word: "white", rows: missed.filter((each) => each.skill.rarity === RARITY_WHITE) },
		]
		for (const { kind, word, rows } of groups) {
			if (rows.length === 0) continue
			left.push({
				kind,
				title: `${rows.length} ${word} ${plural(rows.length, "skill", "skills")} did not fire`,
				note: rows.map((each) => each.skill.name).join(" · "),
				points: rows.reduce((sum, each) => sum + skillPoints(rules, each.skill.rarity, each.level), 0),
			})
		}
	}
	for (const phase of PHASES) {
		const line = rules.scores.find((each) => each.condition_type === LINE_POSITION && each.condition_value_1 === phase.value)
		if (!line || runner.lines.some((each) => each.id === line.id)) continue
		left.push({ kind: "position", title: `No Good Positioning, ${phase.label}`, note: aheadNote(runner.ahead[phase.key], runner, book), points: line.score })
	}
	const start = rules.scores.find((each) => each.condition_type === LINE_START)
	if (start && !runner.lines.some((each) => each.id === start.id)) {
		left.push({
			kind: "start", title: "No Strong Start",
			note: runner.startDelay != null ? `Left the gate ${runner.startDelay.toFixed(3)} s late` : "",
			points: start.score,
		})
	}

	const owned = new Set(runner.skills.map((skill) => skill.id))
	return {
		race, index, runner,
		uma: book.umasByGameId.get(runner.card),
		veteran: veteranOf(runner, book),
		placing: base - skills - startAndPosition,
		skills,
		startAndPosition,
		fired: hasReplay ? new Set(runner.fired.filter((id) => owned.has(id))).size : null,
		owned: runner.skills.length,
		left,
	}
}

/** Every one of the player's runners in the match, the lowest scorer first. */
export function matchReview(match: TrialsMatch, book: ReviewBook): ReviewRow[] {
	return match.races
		.flatMap((race) => race.runners.map((runner, index) => reviewRunner(runner, trialsRace(race.key), index, race.replay, book)))
		.sort((a, b) => a.runner.total - b.runner.total)
}

/**
 * The one runner who wears the MVP medal: the most points as the game shows
 * them (`runner.total`, the sum of her score lines). Exactly one, so a tie
 * goes to the last of the tied rows, the one the lowest-first list shows
 * highest. A match where nobody scored marks nobody.
 */
export function topScorer(rows: ReviewRow[]): ReviewRow | null {
	let best: ReviewRow | null = null
	for (const row of rows) if (row.runner.total > 0 && (!best || row.runner.total >= best.runner.total)) best = row
	return best
}
