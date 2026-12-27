/**
 * The ledger every projection reads: the served rows, less the race events the
 * player is skipping, with the Champions Meeting results they logged in CM Runs
 * in place of the finish they picked (utils/raceParticipation,
 * utils/raceResults). CalculatorProvider calls it once and hands the answer to
 * everyone, so the planner rows, the tiles, the chart, the breakdown, the uncap
 * panel and the Timeline's "Your rewards" can't disagree about either.
 *
 * WHOSE RUNS: the signed-in player's, and only on their main resources. A plan
 * with separate resources (`mainResources` false) is another game account's, and
 * CM Runs belongs to the main one. "Your max" on a plan someone shared or
 * posted reads it too (PlanRows): that is the viewer's own projection of those
 * rows. An author's posted income never does (PostedIncome).
 *
 * WHEN IT ASKS: only while a meeting that has started still pays after the date
 * the balances are from, which on most days is never. Until the answer comes,
 * and if it fails, the picked finish counts. Runs another page already fetched
 * are used without asking.
 */

import { useContext, useMemo } from "react"
import { AuthContext } from "../services/AuthContext"
import { usePvpRunHistory } from "../services/pvpRunQueries"
import { projectionAnchor } from "../utils/projectionAnchor"
import { withoutSkippedRaces } from "../utils/raceParticipation"
import { countsStartedMeeting, withLoggedResults } from "../utils/raceResults"
import type { CalculationConstants, ChampionsMeetingRank, UserStats } from "../types"
import type { IncomeLedgerRow } from "../types/ledger"

export function useProjectionLedger(
	fullLedger: IncomeLedgerRow[],
	stats: UserStats | null,
	mainResources: boolean,
	constants: CalculationConstants,
	ranks: readonly ChampionsMeetingRank[]
): IncomeLedgerRow[] {
	const signedIn = useContext(AuthContext)?.isLoggedIn ?? false
	const skipped = stats?.skipped_race_events
	const entered = useMemo(() => withoutSkippedRaces(fullLedger, skipped), [fullLedger, skipped])

	const now = new Date()
	const readsRuns = signedIn && mainResources && stats !== null
	const history = usePvpRunHistory(readsRuns && countsStartedMeeting(entered, projectionAnchor(stats, now).racesFrom, now))
	const runs = readsRuns ? history.data : undefined
	return useMemo(
		() => (runs ? withLoggedResults(entered, runs, constants, ranks, new Date()) : entered),
		[entered, runs, constants, ranks]
	)
}
