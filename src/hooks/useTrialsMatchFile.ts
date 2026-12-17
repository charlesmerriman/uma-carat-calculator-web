/**
 * Everything the Team Trials page does with a read match file
 * (notes/team-trials-plan.md, PR 9; notes/team-trials-plan-2.md, PR 8), in
 * one place so the planner only draws:
 *
 *   what the device remembers   the last match, the lineup it filled, the
 *                               matches it logged before the account stored
 *                               matches (services/trialsMatchStore.ts)
 *   what is worked out from it  the review's rows, the Ace note's input, and
 *                               whether the "Lineup filled from your match"
 *                               notice still applies
 *   what a Save does            `apply`: fill the Current lineup, store the
 *                               match on the account, keep it for Train next
 *   what a batch Save does      `applyMany`: store every match read, and keep
 *                               the newest for Train next; the lineup is left
 *   what the folder watch does  `storeWatched`: the same as a batch, with its
 *                               own notices (hooks/useTrialsFolderWatch.ts)
 *
 * ONE COUNTING PATH. A match from a file reaches the Weekly log only through
 * POST /team-trials/matches: the server counts a match it has not seen into
 * its week (matches + 1, best raised if beaten) and answers the changed weeks,
 * which `useSaveTrialsMatches` writes into the log's cache. The page never
 * also PUTs the week for it, or the match would count twice. The typed "Add a
 * match" (WeeklyLog) leaves no match row, so it keeps its own week PUT.
 *
 * A match this device logged into its week BEFORE matches were stored is in
 * the device's `logged` list; it is sent with `counted: true`, so the server
 * stores it without counting it again. The list no longer grows.
 *
 * The lineup goes through the page's own `onLineup` (its auto-save), so a
 * match file is just another way to make the edits a player could make by hand.
 */

import { useMemo } from "react"
import { toast } from "sonner"
import { failureText } from "../services/galleryQueries"
import { useSaveTrialsMatches } from "../services/teamTrialsQueries"
import { rememberTrialsMatch, useTrialsMatchMemory, type MatchFill } from "../services/trialsMatchStore"
import type { CatalogueSkill, CatalogueUma } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsLineupKind, TrialsRaces } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import type { TrialsMatch } from "../utils/gameImport/umadumpTeamTrials"
import type { MatchForAce } from "../utils/teamTrialsFindings"
import { sameRaces } from "../utils/teamTrialsLineup"
import { lineupFromMatch, makeMatchBook, matchForAce, matchPlayedText, matchPost, type MatchBook } from "../utils/teamTrialsMatch"
import { matchReview, type ReviewRow } from "../utils/teamTrialsReview"
import { gameClassName } from "../utils/teamTrialsWeeks"

export interface MatchFileState {
	matchBook: MatchBook
	/** The last match kept for Train next, or null. */
	match: TrialsMatch | null
	/** Its review, lowest scorer first; null without a match. */
	review: ReviewRow[] | null
	forAce: MatchForAce | null
	/** The match that filled the Current lineup, while the board still holds what it wrote. */
	filled: MatchFill | null
	/** The matches this device logged before the account stored matches, by when they were played. */
	logged: number[]
	saving: boolean
	apply: (choice: { match: TrialsMatch; lineup: boolean; log: boolean; review: boolean }) => void
	/** Store many read matches at once. The lineup is not changed. */
	applyMany: (matches: TrialsMatch[]) => void
	/**
	 * The folder watch's store: as `applyMany`, but it leaves the notices to
	 * the caller. Resolves to the matches new to the account; rejects when the
	 * save failed.
	 */
	storeWatched: (matches: TrialsMatch[]) => Promise<TrialsMatch[]>
	/** Put back the lineup the match replaced. */
	undoFill: () => void
}

/** The toast after a batch: how many of the matches were new to the account. */
export function addedText(added: number): string {
	if (added === 0) return "No new matches. Those were saved already."
	return added === 1 ? "1 new match saved." : `${added} new matches saved.`
}

export function useTrialsMatchFile({ owner, rules, umas, veterans, skillsById, current, className, classNames, onLineup }: {
	/** The account's handle: whose memory this is. */
	owner: string
	rules: TeamTrialsRules
	umas: CatalogueUma[]
	veterans: TrainedUma[]
	skillsById: Map<number, CatalogueSkill>
	current: TrialsRaces
	className: string | null
	classNames: string[]
	onLineup: (kind: TrialsLineupKind, races: TrialsRaces) => void
}): MatchFileState {
	const memory = useTrialsMatchMemory(owner)
	const saveMatches = useSaveTrialsMatches()

	const matchBook = useMemo(() => makeMatchBook(umas, veterans), [umas, veterans])
	const skillsByGameId = useMemo(
		() => new Map([...skillsById.values()].flatMap((skill) => (skill.game_id != null ? [[skill.game_id, skill] as const] : []))),
		[skillsById]
	)
	const { match, filled } = memory
	const review = useMemo(() => (match ? matchReview(match, { ...matchBook, rules, skillsByGameId }) : null), [match, matchBook, rules, skillsByGameId])
	const forAce = useMemo(() => (match ? matchForAce(match, matchBook, matchPlayedText(match.playedAt, true)) : null), [match, matchBook])

	// What the account stores for a read match. `counted` is the device's word
	// that this match is in its week already (the header comment).
	const postOf = (played: TrialsMatch) => matchPost(played, gameClassName(className, classNames), memory.logged.includes(played.playedAt))

	const apply: MatchFileState["apply"] = (choice) => {
		const played = choice.match
		if (choice.lineup) {
			const { races } = lineupFromMatch(played, matchBook)
			onLineup("current", races)
			rememberTrialsMatch(owner, { filled: { playedAt: played.playedAt, previous: current, result: races } })
		}
		if (choice.review) rememberTrialsMatch(owner, { match: played })
		// With the log tick off nothing is posted: the match is neither counted nor stored.
		if (choice.log) {
			saveMatches.mutate([postOf(played)], {
				onError: (error) => toast.error(failureText(error, "The match wasn't added to your weekly log.")),
			})
		}
	}

	/** Train next reads one match, the newest: a batch of older files leaves a newer one in place. */
	const keepNewest = (matches: TrialsMatch[]) => {
		const newest = matches.reduce((best, each) => (each.playedAt > best.playedAt ? each : best))
		if (!match || newest.playedAt > match.playedAt) rememberTrialsMatch(owner, { match: newest })
	}

	const applyMany: MatchFileState["applyMany"] = (matches) => {
		if (matches.length === 0) return
		saveMatches.mutate(matches.map(postOf), {
			onSuccess: (added) => toast.success(addedText(added.length)),
			onError: (error) => toast.error(failureText(error, "Your matches weren't saved.")),
		})
		keepNewest(matches)
	}

	const storeWatched: MatchFileState["storeWatched"] = async (matches) => {
		if (matches.length === 0) return []
		const added = new Set(await saveMatches.mutateAsync(matches.map(postOf)))
		keepNewest(matches)
		return matches.filter((each) => added.has(each.playedAt))
	}

	return {
		matchBook,
		match,
		review,
		forAce,
		filled: filled && sameRaces(current, filled.result) ? filled : null,
		logged: memory.logged,
		saving: saveMatches.isPending,
		apply,
		applyMany,
		storeWatched,
		undoFill: () => {
			if (!filled) return
			onLineup("current", filled.previous)
			rememberTrialsMatch(owner, { filled: null })
		},
	}
}
