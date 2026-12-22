/**
 * Storing read Team Trials matches on the account: the one way a match file
 * reaches it, for the match window and the page's saves (useTrialsMatchFile.ts)
 * and for the umadump watch, which stores them with no planner open
 * (services/umadumpWatch/TeamTrialsReader.tsx).
 *
 * ONE COUNTING PATH. POST /team-trials/matches stores a match and counts it
 * into its week once, however many times it is sent (see useTrialsMatchFile's
 * header). `counted` is this device's word that a match is in its week
 * already, from before the account stored matches (trialsMatchStore.ts
 * `logged`), so every save must carry it.
 *
 * The device's memory is read when a save is made, never from the render: the
 * watch and an open planner share it.
 */

import { useSaveTrialsMatches } from "../services/teamTrialsQueries"
import { rememberTrialsMatch, trialsMatchMemory } from "../services/trialsMatchStore"
import type { TrialsMatch } from "../utils/gameImport/umadumpTeamTrials"
import { matchPost } from "../utils/teamTrialsMatch"
import { gameClassName } from "../utils/teamTrialsWeeks"

/** The notice after a batch: how many of the matches were new to the account. */
export function addedText(added: number): string {
	if (added === 0) return "No new matches. Those were saved already."
	return added === 1 ? "1 new match saved." : `${added} new matches saved.`
}

export function useStoreTrialsMatches({ owner, className, classNames }: {
	/** The account's handle: whose device memory this is. */
	owner: string
	className: string | null
	classNames: string[]
}) {
	const save = useSaveTrialsMatches()

	/** What the account stores for a read match. */
	const postOf = (played: TrialsMatch) =>
		matchPost(played, gameClassName(className, classNames), trialsMatchMemory(owner).logged.includes(played.playedAt))

	/** Train next reads one match, the newest: a batch of older files leaves a newer one in place. */
	const keepNewest = (matches: TrialsMatch[]) => {
		const kept = trialsMatchMemory(owner).match
		const newest = matches.reduce((best, each) => (each.playedAt > best.playedAt ? each : best))
		if (!kept || newest.playedAt > kept.playedAt) rememberTrialsMatch(owner, { match: newest })
	}

	/** Store matches, notices left to the caller. Resolves to the ones new to the account; rejects when the save failed. */
	const store = async (matches: TrialsMatch[]): Promise<TrialsMatch[]> => {
		const added = new Set(await save.mutateAsync(matches.map(postOf)))
		keepNewest(matches)
		return matches.filter((each) => added.has(each.playedAt))
	}

	return { save, postOf, keepNewest, store }
}
