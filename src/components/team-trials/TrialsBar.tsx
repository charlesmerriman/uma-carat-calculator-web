/**
 * The bar under the navbar: the site's own, as on /app/pvp, following the
 * theme. The PvP switch at the left; the lineup toggle (Current, Goal) in the
 * middle once the planner is up; the class the page follows, the save state
 * and the match folder watch at the right.
 */

import type { ReactNode } from "react"
import { FolderKey, FolderSync } from "lucide-react"
import type { TrialsFolderWatch } from "../../hooks/useTrialsFolderWatch"
import type { TrialsSaveMode } from "../../hooks/useTrialsLineups"
import type { PvpTeamsSaveState } from "../../services/PvpTeamsContext"
import type { TrialsLineupKind } from "../../types/teamTrials"
import { PvpSwitch } from "../pvp/PvpSwitch"
import { BAR_PILLS, PVP_BAR, PVP_BAR_ROW, barPill } from "../pvp/pvpSwitchParts"
import { SaveStatus } from "../pvp/SaveStatus"

const LINEUPS: Array<{ key: TrialsLineupKind; label: string }> = [
	{ key: "current", label: "Current lineup" },
	{ key: "goal", label: "Goal lineup" },
]

/**
 * The match folder watch (hooks/useTrialsFolderWatch.ts) as one small button,
 * in the save state's look: "Watch match folder" to start, a dot and
 * "Watching" while it runs (a press stops it), "Resume watching" when the
 * browser dropped the grant (asking again needs the press). Not drawn where
 * the browser can't read a folder.
 */
function WatchControl({ watch }: { watch: TrialsFolderWatch }) {
	if (!watch.supported) return null
	const look = "flex min-h-7 items-center gap-1.5 rounded-md border border-edge px-2 text-xs font-medium text-gray-300 hover:border-gray-500 hover:text-gray-100"
	if (watch.state === "watching") {
		return (
			<button type="button" className={look} aria-label="Stop watching match folder" title="Stop watching" onClick={watch.stop}>
				<span className="size-2 rounded-full bg-status-running" aria-hidden="true" />
				Watching
			</button>
		)
	}
	const regrant = watch.state === "needs-grant"
	const Icon = regrant ? FolderKey : FolderSync
	return (
		<button type="button" className={look} onClick={regrant ? watch.regrant : watch.start}>
			<Icon className="h-4 w-4" aria-hidden="true" />
			{regrant ? "Resume watching" : "Watch match folder"}
		</button>
	)
}

export function TrialsBar({ which, onWhich, classText, saveState, saveMode = "account", hasLineup = false, watch }: {
	/** The lineup on the board, and its toggle. Left out while the page loads. */
	which?: TrialsLineupKind
	onWhich?: (kind: TrialsLineupKind) => void
	classText?: ReactNode
	saveState?: PvpTeamsSaveState
	/** Where the lineups are kept: a guest's chip reads "On this device". */
	saveMode?: TrialsSaveMode
	hasLineup?: boolean
	/** The match folder watch. Left out while the page loads, and for a guest (no stored matches). */
	watch?: TrialsFolderWatch
}) {
	return (
		<div data-popup-top-bar="" className={`${PVP_BAR} border-b md:shadow-[0_8px_24px_rgba(0,0,0,0.22)]`}>
			<div className={PVP_BAR_ROW}>
				<PvpSwitch page="team-trials" className="md:col-start-1 md:justify-self-start" />
				{which && onWhich && (
					<div className={`${BAR_PILLS} md:col-start-2`} role="group" aria-label="Lineup">
						{LINEUPS.map(({ key, label }) => (
							<button key={key} type="button" aria-pressed={which === key} className={barPill(which === key)} onClick={() => onWhich(key)}>
								{label}
							</button>
						))}
					</div>
				)}
				<p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-400 md:col-start-3 md:justify-self-end md:pr-2">
					{classText}
					{saveState && <SaveStatus mode={saveMode} saveState={saveState} hasTeam={hasLineup} />}
					{watch && <WatchControl watch={watch} />}
				</p>
			</div>
		</div>
	)
}
