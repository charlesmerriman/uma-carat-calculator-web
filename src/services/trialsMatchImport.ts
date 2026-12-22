/**
 * The Collection's import, when a Team Trials match file is among the files
 * picked (notes/team-trials-plan.md, PR 9: "the import fills the lineup").
 *
 * The veteran export cannot say who is on the team, so the match file does:
 * after the veterans are saved, the newest match sets the Current lineup, so
 * its runners are found in the Collection it was just imported into. The
 * lineup it replaced is remembered on the device, which is what the board's
 * one notice ("Lineup filled from your match of ...") offers to Undo, and the
 * match is kept for Train next.
 *
 * Not a hook: the import panel calls it from its Save, with the veterans the
 * import just returned.
 */

import type { QueryClient } from "@tanstack/react-query"
import type { CatalogueUma } from "../types/pvpTeam"
import type { TrialsLineupsPayload } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { readTeamTrialsMatch } from "../utils/gameImport/umadumpTeamTrials"
import { normaliseRaces } from "../utils/teamTrialsLineup"
import { lineupFromMatch, makeMatchBook } from "../utils/teamTrialsMatch"
import { knownAccountId } from "./gameAccount"
import { fetchTeamTrialsLineups, fetchTeamTrialsRules, RULES_STALE_MS, saveTeamTrialsLineup, teamTrialsKeys } from "./teamTrialsQueries"
import { rememberTrialsMatch } from "./trialsMatchStore"

/** A match file as the import panel holds it until Save. */
export interface PickedMatchFile {
	name: string
	/** `matchFileTime` of the file. */
	playedAt: number
	json: unknown
}

export type MatchImportResult = { ok: true; playedAt: number; plans: number } | { ok: false; error: string }

/**
 * Set the Current lineup from one match file. Throws (an HttpError with the
 * API's own sentence) when the game's tables or the lineup could not be read,
 * or the lineup could not be saved; a file that
 * is not the player's match comes back as `ok: false`.
 */
export async function fillLineupFromMatch({ client, owner, file, umas, veterans }: {
	client: QueryClient
	/** The account's handle: whose device memory the match goes in. */
	owner: string
	file: PickedMatchFile
	umas: CatalogueUma[]
	/** The Collection as it stands now, the veterans just imported included. */
	veterans: TrainedUma[]
}): Promise<MatchImportResult> {
	const book = makeMatchBook(umas, veterans)
	// The match's Victory line reads its points from the game's score table. Same cache entry as the page's own.
	const rules = await client.fetchQuery({ queryKey: teamTrialsKeys.rules, queryFn: fetchTeamTrialsRules, staleTime: RULES_STALE_MS })
	const read = await readTeamTrialsMatch(file.json, new Set(book.veteransByKey.keys()), file.playedAt, rules, await knownAccountId(client))
	if (!read.ok) return read
	const { races, plans } = lineupFromMatch(read.match, book)

	// What is there now, so Undo has something to put back.
	const before = await client.fetchQuery({ queryKey: teamTrialsKeys.lineups, queryFn: fetchTeamTrialsLineups, staleTime: Infinity })
	const saved = await saveTeamTrialsLineup("current", races)
	// The Team Trials page reads its lineups from this cache when it opens.
	client.setQueryData<TrialsLineupsPayload>(teamTrialsKeys.lineups, (lineups) => ({ goal: lineups?.goal ?? before.goal, current: saved }))
	rememberTrialsMatch(owner, {
		match: read.match,
		filled: { playedAt: read.match.playedAt, previous: normaliseRaces(before.current?.races), result: normaliseRaces(saved.races) },
	})
	return { ok: true, playedAt: read.match.playedAt, plans }
}
