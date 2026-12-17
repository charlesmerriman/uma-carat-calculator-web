/**
 * What one read match (utils/gameImport/umadumpTeamTrials.ts) becomes on the
 * page: the Current lineup, a match for the Weekly log, the Ace note's input,
 * the compare window's "last match" row, and the match as the account stores
 * it (`matchPost`).
 *
 * A match speaks in the GAME's ids (an outfit's `card`, a veteran's
 * `trained_chara_id`); the page works in the site's. `MatchBook` is the two
 * lookups that cross over, built once from the catalogue and the Collection.
 *
 * Pure: no React, no fetch, no clock. (`matchPlayedText` writes a time on the
 * reader's own clock, through the site's two date helpers.)
 */

import type { CatalogueUma } from "../types/pvpTeam"
import type { TrialsMatchPost, TrialsRaces } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { formatDate, formatTime } from "./dateFormat"
import type { MatchRunner, TrialsMatch } from "./gameImport/umadumpTeamTrials"
import type { MatchForAce } from "./teamTrialsFindings"
import { RACE_SIZE, emptyRaces, newSlot } from "./teamTrialsLineup"
import { formatPoints } from "./teamTrialsRating"
import type { LoggedMatch } from "./teamTrialsWeeks"

export interface MatchBook {
	/** The catalogue's umas by the game's outfit id. */
	umasByGameId: Map<number, CatalogueUma>
	/** The Collection's imported veterans by the game's id for them (`import_key`). */
	veteransByKey: Map<number, TrainedUma>
}

export function makeMatchBook(umas: CatalogueUma[], veterans: TrainedUma[]): MatchBook {
	return {
		umasByGameId: new Map(umas.flatMap((uma) => (uma.game_id != null ? [[uma.game_id, uma] as const] : []))),
		veteransByKey: new Map(veterans.flatMap((veteran) => (veteran.import_key != null ? [[veteran.import_key, veteran] as const] : []))),
	}
}

/** The Collection's veteran who ran, when she is still in it. */
export function veteranOf(runner: MatchRunner, book: MatchBook): TrainedUma | undefined {
	return runner.trainedCharaId != null ? book.veteransByKey.get(runner.trainedCharaId) : undefined
}

/** "1st", "2nd", "3rd", "4th" ... "12th". */
export function ordinal(place: number): string {
	const tens = place % 100
	if (tens >= 11 && tens <= 13) return `${place}th`
	return `${place}${["th", "st", "nd", "rd"][place % 10] ?? "th"}`
}

/** Her points before the bonuses every line takes. */
export const basePoints = (runner: MatchRunner): number => runner.lines.reduce((sum, line) => sum + line.base, 0)

/**
 * The match's team as a Current lineup: each race's runners in the match's
 * order (the Ace first), on the strategy they ran. A runner who is not in
 * the Collection is placed as a PLAN (her outfit and strategy, no veteran),
 * and `plans` counts them. One whose outfit the catalogue does not know
 * leaves her place empty.
 */
export function lineupFromMatch(match: TrialsMatch, book: MatchBook): { races: TrialsRaces; plans: number } {
	const races = emptyRaces()
	let plans = 0
	for (const race of match.races) {
		race.runners.slice(0, RACE_SIZE).forEach((runner, index) => {
			const uma = book.umasByGameId.get(runner.card)
			if (!uma || !runner.style) return
			const veteran = veteranOf(runner, book)
			// A veteran whose outfit is not the match's is someone else's id reused: leave her a plan.
			const linked = veteran && veteran.uma === uma.id ? veteran.id : null
			if (linked == null) plans += 1
			races[race.key][index] = newSlot(uma.id, runner.style, linked)
		})
	}
	return { races, plans }
}

/** How many of the match's runners are the Collection's own veterans. */
export function knownRunners(match: TrialsMatch, book: MatchBook): number {
	return match.races.flatMap((race) => race.runners).filter((runner) => veteranOf(runner, book)).length
}

/** The match as the Weekly log takes one: its points, races won, and who scored most. */
export function loggedMatch(match: TrialsMatch, book: MatchBook, className: string): LoggedMatch {
	const runners = match.races.flatMap((race) => race.runners)
	const top = runners.reduce<MatchRunner | null>((best, runner) => (!best || runner.total > best.total ? runner : best), null)
	const uma = top ? book.umasByGameId.get(top.card) : undefined
	return { score: match.total, racesWon: match.won, topUma: uma?.id ?? null, topScore: uma && top ? top.total : null, className }
}

/** The API keeps at most this many skill ids a runner, carried or fired. */
const SKILLS_KEPT = 60

/**
 * The match as POST /team-trials/matches stores it: the game's ids only (the
 * server links the uma and the veteran), each runner's points as the game
 * shows them and before bonuses, and the skills she carried and fired.
 * `counted` says the page logged it into its week before the account stored
 * matches, so the server keeps it without counting it again.
 */
export function matchPost(match: TrialsMatch, className: string, counted: boolean): TrialsMatchPost {
	return {
		played_at: new Date(match.playedAt).toISOString(),
		score: match.total,
		victory: match.victory,
		races_won: match.won,
		won_races: match.races.filter((race) => race.won).map((race) => race.key),
		support: match.support,
		class_name: className,
		counted,
		runners: match.races.flatMap((race) =>
			race.runners.map((runner, at) => ({
				race: race.key,
				position: at + 1,
				card: runner.card,
				import_key: runner.trainedCharaId,
				style: runner.style,
				place: runner.place,
				score: runner.total,
				base: basePoints(runner),
				skills: runner.skills.slice(0, SKILLS_KEPT).map((skill): [number, number] => [skill.id, skill.level]),
				fired: [...new Set(runner.fired)].slice(0, SKILLS_KEPT),
			}))
		),
	}
}

/** The match as the Score check's Ace note reads it (utils/teamTrialsFindings.ts `aceNote`). */
export function matchForAce(match: TrialsMatch, book: MatchBook, playedText: string): MatchForAce {
	return {
		playedText,
		races: match.races.map((race) => ({
			race: race.key,
			runners: race.runners.map((runner) => ({ veteran: veteranOf(runner, book)?.id ?? null, base: basePoints(runner) })),
		})),
	}
}

/** What a veteran did in the match, for the compare window: "3rd, 40,778 points", or that she did not run. */
export function lastMatchLine(match: TrialsMatch, veteran: TrainedUma): string {
	const runner = match.races.flatMap((race) => race.runners).find((each) => each.trainedCharaId != null && each.trainedCharaId === veteran.import_key)
	return runner ? `${ordinal(runner.place)}, ${formatPoints(runner.total)} points` : "Did not run"
}

/** When the match was played, for the reader: "2026/12/11, 1:35 AM". The date alone with `dateOnly`. */
export function matchPlayedText(playedAt: number, dateOnly = false): string {
	const iso = new Date(playedAt).toISOString()
	return dateOnly ? formatDate(iso) : `${formatDate(iso)}, ${formatTime(iso)}`
}
