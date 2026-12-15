/**
 * Everything the Team Trials page does with a read match file
 * (notes/team-trials-plan.md, PR 9), in one place so the planner only draws:
 *
 *   what the device remembers   the last match, the lineup it filled, the
 *                               matches already logged (services/trialsMatchStore.ts)
 *   what is worked out from it  the review's rows, the Ace note's input, and
 *                               whether the "Lineup filled from your match"
 *                               notice still applies
 *   what a Save does            `apply`: fill the Current lineup, add the
 *                               match to the Weekly log, keep it for Train next
 *
 * The lineup goes through the page's own `onLineup` (its auto-save), and the
 * log through the same mutation "Add a match" uses, so a match file is just
 * another way to make the edits a player could make by hand.
 */

import { useMemo } from "react"
import { toast } from "sonner"
import { failureText } from "../services/galleryQueries"
import { useSaveTrialsWeek } from "../services/teamTrialsQueries"
import { rememberTrialsMatch, useTrialsMatchMemory, type MatchFill } from "../services/trialsMatchStore"
import type { CatalogueSkill, CatalogueUma } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsLineupKind, TrialsRaces, TrialsWeeksPayload } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import type { TrialsMatch } from "../utils/gameImport/umadumpTeamTrials"
import type { MatchForAce } from "../utils/teamTrialsFindings"
import { sameRaces } from "../utils/teamTrialsLineup"
import { lineupFromMatch, loggedMatch, makeMatchBook, matchForAce, matchPlayedText, type MatchBook } from "../utils/teamTrialsMatch"
import { matchReview, type ReviewRow } from "../utils/teamTrialsReview"
import { addMatch, gameClassName, weekStart } from "../utils/teamTrialsWeeks"

export interface MatchFileState {
	matchBook: MatchBook
	/** The last match kept for Train next, or null. */
	match: TrialsMatch | null
	/** Its review, lowest scorer first; null without a match. */
	review: ReviewRow[] | null
	forAce: MatchForAce | null
	/** The match that filled the Current lineup, while the board still holds what it wrote. */
	filled: MatchFill | null
	/** The matches this device already added to the Weekly log. */
	logged: number[]
	saving: boolean
	apply: (choice: { match: TrialsMatch; lineup: boolean; log: boolean; review: boolean }) => void
	/** Put back the lineup the match replaced. */
	undoFill: () => void
}

export function useTrialsMatchFile({ owner, rules, umas, veterans, skillsById, current, className, classNames, log, onLineup }: {
	/** The account's handle: whose memory this is. */
	owner: string
	rules: TeamTrialsRules
	umas: CatalogueUma[]
	veterans: TrainedUma[]
	skillsById: Map<number, CatalogueSkill>
	current: TrialsRaces
	className: string | null
	classNames: string[]
	log: TrialsWeeksPayload | null
	onLineup: (kind: TrialsLineupKind, races: TrialsRaces) => void
}): MatchFileState {
	const memory = useTrialsMatchMemory(owner)
	const saveWeek = useSaveTrialsWeek()

	const matchBook = useMemo(() => makeMatchBook(umas, veterans), [umas, veterans])
	const skillsByGameId = useMemo(
		() => new Map([...skillsById.values()].flatMap((skill) => (skill.game_id != null ? [[skill.game_id, skill] as const] : []))),
		[skillsById]
	)
	const { match, filled } = memory
	const review = useMemo(() => (match ? matchReview(match, { ...matchBook, rules, skillsByGameId }) : null), [match, matchBook, rules, skillsByGameId])
	const forAce = useMemo(() => (match ? matchForAce(match, matchBook, matchPlayedText(match.playedAt, true)) : null), [match, matchBook])

	const apply: MatchFileState["apply"] = (choice) => {
		const played = choice.match
		if (choice.lineup) {
			const { races } = lineupFromMatch(played, matchBook)
			onLineup("current", races)
			rememberTrialsMatch(owner, { filled: { playedAt: played.playedAt, previous: current, result: races } })
		}
		if (choice.review) rememberTrialsMatch(owner, { match: played })
		if (choice.log) {
			const week = weekStart(new Date(played.playedAt))
			const row = log?.weeks.find((entry) => entry.week_start === week) ?? null
			saveWeek.mutate(
				{ week, row: addMatch(row, loggedMatch(played, matchBook, gameClassName(className, classNames))) },
				{
					// Remembered only once the server has it, so a refused save can be tried again.
					onSuccess: () => rememberTrialsMatch(owner, { logged: played.playedAt }),
					onError: (error) => toast.error(failureText(error, "The match wasn't added to your weekly log.")),
				}
			)
		}
	}

	return {
		matchBook,
		match,
		review,
		forAce,
		filled: filled && sameRaces(current, filled.result) ? filled : null,
		logged: memory.logged,
		saving: saveWeek.isPending,
		apply,
		undoFill: () => {
			if (!filled) return
			onLineup("current", filled.previous)
			rememberTrialsMatch(owner, { filled: null })
		},
	}
}
