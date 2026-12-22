/**
 * Which files in the watched Team Trials folder to open
 * (services/umadumpWatch/TeamTrialsReader.tsx), worked out from their names alone, so a
 * poll opens only what it has to.
 *
 * A file counts only with umadump's stamp in its name (`TT-YYYYMMDD_HHMMSS…`):
 * the stamp is the match's address on the account (`played_at`), and a file
 * without one has no stable address (umadumpTeamTrials.ts `hasMatchStamp`).
 *
 * A stamped file is skipped when:
 *   - the account has a match played at that moment (the stored list), or
 *   - this visit has settled it already (`done`: posted, or read and found
 *     not to be one of the player's matches), or
 *   - the stored list is cut at the API's cap (MATCHES_LISTED, 500) and the
 *     file is no newer than the oldest match on it (`floor`): an old file
 *     the list no longer shows is taken as stored, or a big folder would be
 *     posted again on every visit. The server would only dedupe it, but each
 *     one costs a 400 KB read and a request.
 *
 * One name per moment: a copy of a file (`TT-…_344 (1).json`) has the same
 * stamp, and the API refuses a list holding one match twice, which would
 * leave every later match stuck behind that refusal.
 *
 * What is left is opened oldest first, so a catch-up counts a week's
 * matches in the order they were played (the POST sorts the same way).
 */

import { hasMatchStamp, matchFileTime } from "./gameImport/umadumpTeamTrials"

/** The API's cap on the stored list (backend `MATCHES_LISTED`). */
export const MATCHES_LISTED = 500

/**
 * What the stored list says is on the account: every `played_at` it holds
 * (ms), and the floor described above (-Infinity while the list is whole).
 */
export function storedMoments(stored: ReadonlyArray<{ played_at: string }>): { saved: Set<number>; floor: number } {
	const saved = new Set(stored.map((match) => new Date(match.played_at).getTime()))
	const floor = stored.length >= MATCHES_LISTED ? Math.min(...saved) : -Infinity
	return { saved, floor }
}

/** The stamped names to open, oldest match first, one per moment (the shortest name, the original over its copies). */
export function namesToOpen(names: readonly string[], saved: ReadonlySet<number>, floor: number, done: Pick<ReadonlySet<string>, "has">): string[] {
	const seen = new Set<number>()
	return names
		.filter((name) => hasMatchStamp(name) && !done.has(name))
		.map((name) => ({ name, at: matchFileTime(name, 0) }))
		.filter(({ at }) => at > floor && !saved.has(at))
		.sort((a, b) => a.at - b.at || a.name.length - b.name.length || a.name.localeCompare(b.name))
		.filter(({ at }) => !seen.has(at) && Boolean(seen.add(at)))
		.map(({ name }) => name)
}
