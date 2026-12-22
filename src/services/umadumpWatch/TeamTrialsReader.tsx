/**
 * Team Trials on the umadump watch (notes/team-trials-plan-2.md, "Watching the
 * folder live"; notes/umadump-watch-plan.md): umadump writes one
 * `TT-<stamp>.json` per match, and each new one is stored on the account, on
 * whatever /app page the player has open. The board, its averages, the Weekly
 * log and Train next follow through the queries and the device's memory.
 *
 * The planner may never have been opened, so this loads what a match is read
 * and saved with, through the page's own queries (one cache with it): the
 * rules, the veterans (a file with none of them isn't theirs), the stored list
 * and the class the calculator holds. Not the catalogue: a stored match is the
 * game's ids, which the server links. Storing is hooks/useStoreTrialsMatches.ts,
 * the one counting path the match window uses too.
 *
 * WHICH FILES: utils/teamTrialsWatch.ts, from the names alone, against the
 * stored list. A match just stored counts as on it until the list is read
 * again (a copy of a file has the same stamp under another name).
 *
 * NOTICES name Team Trials: the player may be on any page. The first look
 * stores every stamped file the account lacks and says how many in one notice;
 * later looks name each new match. Catch-up counts each match into its week like any read file, so a match typed in by hand
 * (which leaves no match row) and also in the folder counts twice in that
 * week's tally; the "All new matches" button has always done the same.
 */

import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { useStoreTrialsMatches } from "../../hooks/useStoreTrialsMatches"
import type { TeamTrialsRules, TrialsMatchesPayload } from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import { matchFileTime, readTeamTrialsMatch, type TrialsMatch } from "../../utils/gameImport/umadumpTeamTrials"
import { formatPoints } from "../../utils/teamTrialsRating"
import { namesToOpen, storedMoments } from "../../utils/teamTrialsWatch"
import { accountClassName, gameClassNames } from "../../utils/teamTrialsWeeks"
import { useCalculatorData } from "../CalculatorContext"
import { HttpError } from "../queryClient"
import { teamStadiumFolderOf } from "../replayFolder"
import { teamTrialsKeys, useTeamTrialsMatches, useTeamTrialsRules } from "../teamTrialsQueries"
import { useTrainedUmas } from "../trainedUmaQueries"
import type { ReaderProps, UmadumpReader } from "./reader"
import { tellTabs } from "./tabs"
import type { ReaderReport } from "./watchStatus"

/** How long after a load failed it is tried again: no page is there to offer the button. */
const LOAD_RETRY_MS = 60_000

/** More new matches than this in one look get one notice, not one each. */
const NAMED_AT_MOST = 3

/** "3 Team Trials matches" */
const matchesText = (count: number) => `${count} Team Trials ${count === 1 ? "match" : "matches"}`

const NO_CLASSES: string[] = []

function teamTrialsReader({ rules, veterans, stored, posted, store, report }: {
	rules: TeamTrialsRules
	veterans: TrainedUma[]
	stored: TrialsMatchesPayload["matches"]
	/** Moments stored by this watch, whether or not the list has been read again. */
	posted: Set<number>
	store: (matches: TrialsMatch[]) => Promise<TrialsMatch[]>
	report: ReaderReport
}): UmadumpReader<TrialsMatch> {
	const importKeys = new Set(veterans.flatMap((veteran) => (veteran.import_key != null ? [veteran.import_key] : [])))
	return {
		unsaved: "Your Team Trials matches weren't saved.",
		basis: [...importKeys].sort((a, b) => a - b).join(),
		folderOf: teamStadiumFolderOf,
		wants: (names, settled) => {
			const { saved, floor } = storedMoments(stored)
			for (const moment of posted) saved.add(moment)
			return namesToOpen(names, saved, floor, settled)
		},
		read: async (json, file, account) => {
			const result = await readTeamTrialsMatch(json, importKeys, matchFileTime(file.name, file.lastModified), rules, account)
			return result.ok ? result.match : null
		},
		take: async (matches, { first }) => {
			const added = await store(matches)
			for (const match of matches) posted.add(match.playedAt)
			tellTabs({ kind: "saved", keys: [[...teamTrialsKeys.matches], [...teamTrialsKeys.weeks]] })
			if (added.length === 0) return
			report({ last: { text: added.length === 1 ? `${formatPoints(added[0].total)} points` : matchesText(added.length), at: Date.now() } })
			if (first || added.length > NAMED_AT_MOST) toast.success(`${matchesText(added.length)} saved.`)
			else for (const match of added) toast.success(`Team Trials match saved: ${formatPoints(match.total)} points.`)
		},
	}
}

export function TeamTrialsReader({ owner, onReader, report, onUnauthorized }: ReaderProps) {
	const rules = useTeamTrialsRules()
	const veterans = useTrainedUmas(true)
	const stored = useTeamTrialsMatches(true)
	const { userStatsData, teamTrialsRankData } = useCalculatorData()
	const { store } = useStoreTrialsMatches({
		owner,
		className: accountClassName(teamTrialsRankData, userStatsData),
		classNames: rules.data ? gameClassNames(rules.data) : NO_CLASSES,
	})
	const posted = useRef(new Set<number>())

	// Handed over again on every render, so a look always reads the latest of all of it.
	// Null until the stored list is in: against a list not read yet every file would look new.
	useEffect(() => {
		onReader(
			rules.data && veterans.data && stored.data
				? (teamTrialsReader({ rules: rules.data, veterans: veterans.data, stored: stored.data.matches, posted: posted.current, store, report }) as UmadumpReader)
				: null
		)
	})

	// A first load that failed: ended sign-in stops the watch, anything else is tried again.
	const { isLoadingError: noRules, refetch: readRules } = rules
	const { isLoadingError: noVeterans, refetch: readVeterans } = veterans
	const { isLoadingError: noStored, refetch: readStored } = stored
	const signedOut = [rules.error, veterans.error, stored.error].some((error) => error instanceof HttpError && error.status === 401)
	useEffect(() => {
		if (signedOut) onUnauthorized()
	}, [signedOut, onUnauthorized])
	useEffect(() => {
		if (signedOut || !(noRules || noVeterans || noStored)) return
		const timer = window.setTimeout(() => {
			if (noRules) void readRules()
			if (noVeterans) void readVeterans()
			if (noStored) void readStored()
		}, LOAD_RETRY_MS)
		return () => window.clearTimeout(timer)
	}, [signedOut, noRules, noVeterans, noStored, readRules, readVeterans, readStored])

	return null
}
