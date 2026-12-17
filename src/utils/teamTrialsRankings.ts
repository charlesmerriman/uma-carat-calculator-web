/**
 * The Rankings page's Team Trials tab, worked out from GET
 * /rankings/team-trials (types/rankingsTabs.ts): which list a view reads, the
 * hero's figures, a race's strategy bar. Pure functions, so the tab and the
 * pinned window draw the same thing.
 *
 * Every figure is the server's share. The one count is `needs`: how many
 * more saved lineups a list waits for (the server's floor).
 */

import type {
	TeamTrialsRankingsPayload,
	TrialsCardRow,
	TrialsRankingsRace,
	TrialsScoreRow,
	TrialsShareRow,
	TrialsSkillRow,
	TrialsUmaTraining,
} from "../types/rankingsTabs"
import type { TrialsRaceKey, TrialsStyle } from "../types/teamTrials"
import { TRIALS_RACES, TRIALS_STYLES, trialsRace } from "./teamTrialsRating"

/** What the tab's lens picks: every race together, or one. */
export type TrialsRankingsView = "all" | TrialsRaceKey

export const TRIALS_RANKINGS_VIEWS: ReadonlyArray<{ id: TrialsRankingsView; label: string }> = [
	{ id: "all", label: "All races" },
	...TRIALS_RACES.map((race) => ({ id: race.key, label: race.label })),
]

/** One race's figures, or undefined for a payload without it. */
export function raceOf(payload: TeamTrialsRankingsPayload, key: TrialsRaceKey): TrialsRankingsRace | undefined {
	return payload.by_race.find((race) => race.race === key)
}

/** How many more lineups the view's list waits for; 0 when it is listed. */
export function needsOf(payload: TeamTrialsRankingsPayload, view: TrialsRankingsView): number {
	if (payload.needs > 0 || view === "all") return payload.needs
	return raceOf(payload, view)?.needs ?? 0
}

/** "Opens at 30 saved lineups. 12 to go.", and for one race, lineups with a runner in it. */
export function needsLine(payload: TeamTrialsRankingsPayload, view: TrialsRankingsView): string {
	const needs = needsOf(payload, view)
	const whole = payload.needs > 0 || view === "all"
	const what = whole ? "saved lineups" : `lineups with a ${trialsRace(view as TrialsRaceKey).label} runner`
	return `Opens at ${payload.floor} ${what}. ${needs.toLocaleString("en-US")} to go.`
}

/** The view's most-run list, and last week's order of it for rank movement. */
export function mostRun(payload: TeamTrialsRankingsPayload, view: TrialsRankingsView): { rows: TrialsShareRow[]; previous: (number | null)[] | undefined } {
	if (view === "all") return { rows: payload.umas, previous: payload.previous?.umas }
	return { rows: raceOf(payload, view)?.umas ?? [], previous: payload.previous?.[view] }
}

/**
 * Where the most-run uma runs: her share of each race's lineups, the three
 * largest, each with her share as that race's Ace when she is one. Only the
 * races that list her (a free reader's race lists are the top ten).
 */
export function whereSheRuns(payload: TeamTrialsRankingsPayload, uma: number): Array<{ race: TrialsRaceKey; share: number; ace: number | null }> {
	return payload.by_race
		.flatMap((race) => {
			const row = race.umas.find((entry) => entry.uma === uma)
			return row ? [{ race: race.race, share: row.share, ace: race.aces.find((entry) => entry.uma === uma)?.share ?? null }] : []
		})
		.sort((a, b) => b.share - a.share)
		.slice(0, 3)
}

/** A race's strategies in the game's order, each with its share of the race's runners (0 when nobody runs it). */
export function styleShares(race: TrialsRankingsRace): Array<{ style: TrialsStyle; label: string; share: number }> {
	return TRIALS_STYLES.map((style) => ({ style: style.key, label: style.label, share: race.styles[style.key] ?? 0 }))
}

/** The strategy most of a race's runners are on, or null under the floor. */
export function topStyle(race: TrialsRankingsRace): { style: TrialsStyle; label: string; share: number } | null {
	const shares = styleShares(race).filter((entry) => entry.share > 0)
	return shares.reduce<(typeof shares)[number] | null>((best, entry) => (best && best.share >= entry.share ? best : entry), null)
}

/** Each listed race's most common Ace, in the game's race order. */
export function topAces(payload: TeamTrialsRankingsPayload): Array<{ race: TrialsRaceKey; uma: number; share: number }> {
	return payload.by_race.flatMap((race) => (race.aces.length > 0 ? [{ race: race.race, uma: race.aces[0].uma, share: race.aces[0].share }] : []))
}

/** Across every player, as a view reads it: one race's figures, or every race's together. */
export function sitewideOf(payload: TeamTrialsRankingsPayload, view: TrialsRankingsView): { skills: TrialsSkillRow[]; cards: TrialsCardRow[]; parents: TrialsShareRow[] } {
	const source = view === "all" ? payload : raceOf(payload, view)
	return { skills: source?.skills ?? [], cards: source?.cards ?? [], parents: source?.parents ?? [] }
}

/** A race's average scores as the server orders them: the ranked rows (10 runs and up), then the thinner ones. */
export function scoresOf(payload: TeamTrialsRankingsPayload, race: TrialsRaceKey): { ranked: TrialsScoreRow[]; thin: TrialsScoreRow[] } {
	const rows = raceOf(payload, race)?.scores ?? []
	return { ranked: rows.filter((row) => row.ranked), thin: rows.filter((row) => !row.ranked) }
}

/** Each race's best average score, in the game's race order: its first row, ranked before thin. */
export function topScorers(payload: TeamTrialsRankingsPayload): Array<{ race: TrialsRaceKey; row: TrialsScoreRow }> {
	return payload.by_race.flatMap((race) => (race.scores?.[0] ? [{ race: race.race, row: race.scores[0] }] : []))
}

/** An uma's own deck and parents, or undefined when none of her veterans has either. */
export function trainingOf(payload: TeamTrialsRankingsPayload, uma: number): TrialsUmaTraining | undefined {
	return payload.by_uma?.find((row) => row.uma === uma)
}

/**
 * An uma's deck and parents as an opened row draws them: only what the
 * catalogue can draw, or undefined (the row doesn't open) when that leaves
 * nothing.
 */
export function drawnTraining(
	training: TrialsUmaTraining | undefined,
	catalogue: { cardsById: ReadonlyMap<number, unknown>; umasById: ReadonlyMap<number, unknown> },
): Pick<TrialsUmaTraining, "cards" | "parents"> | undefined {
	const cards = training?.cards.filter((row) => catalogue.cardsById.has(row.card)) ?? []
	const parents = training?.parents.filter((row) => catalogue.umasById.has(row.uma)) ?? []
	return cards.length > 0 || parents.length > 0 ? { cards, parents } : undefined
}
