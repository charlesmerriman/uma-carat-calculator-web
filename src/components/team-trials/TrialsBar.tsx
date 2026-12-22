/**
 * The page's control band, under the PvP header: the site's own, the same box
 * as the event picker's on /app/pvp (pvpTabs.ts), following the theme. The
 * lineup choice (Current, Goal) at the left once the planner is up; the class
 * the page follows, the save state and the match folder watch in the middle.
 *
 * From `md` it pins, and once the header has scrolled away the page tabs show
 * at its right end (owner, 2026-12-22). Their room is kept free at rest, so
 * nothing in the band moves. On a phone it is one row and scrolls away.
 *
 * It is one height at every load state, and teamTrials.css knows it: the
 * scroll padding keyed off `data-trials-band` lands a scrolled-to row below it.
 */

import { FolderKey, FolderSync } from "lucide-react"
import type { PvpTeamsSaveState } from "../../services/PvpTeamsContext"
import type { UmadumpWatch } from "../../services/umadumpWatch/watchStore"
import type { TrialsLineupKind } from "../../types/teamTrials"
import { PVP_BAND, PVP_BAND_ROW, PVP_TABS_SLOT, setPvpTabsSlot } from "../pvp/pvpTabs"
import { SaveStatus } from "../pvp/SaveStatus"

/** `short` is what shows under `lg`; the full label stays the button's name. */
const LINEUPS: Array<{ key: TrialsLineupKind; label: string; short: string }> = [
	{ key: "current", label: "Current lineup", short: "Current" },
	{ key: "goal", label: "Goal lineup", short: "Goal" },
]

/**
 * One half of the lineup choice. The chosen one is a light tint with a thin
 * edge, never a solid fill: it picks what this page shows, and a solid pill
 * read as the same kind of control as the page tabs (owner, 2026-12-22).
 */
function lineupButton(on: boolean): string {
	return `px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors first:rounded-l-[0.5rem] last:rounded-r-[0.5rem] lg:px-3.5 ${
		on
			? "bg-brand/16 text-gray-50 inset-ring inset-ring-brand/55"
			: "text-gray-300 hover:text-gray-100"
	}`
}

/**
 * The umadump watch (services/umadumpWatch/), started and stopped here and
 * running on every /app page, as one small button,
 * in the save state's look: "Watch match folder" to start, a dot and
 * "Watching" while it runs (a press stops it), "Resume watching" when the
 * browser dropped the grant (asking again needs the press), with a "Stop"
 * beside it so a player who is done needn't grant it again to forget it.
 * The watched folder's name is the tooltip, and in each button's accessible
 * name. Not drawn where the browser can't read a folder. A narrow window says
 * "Watch" and "Resume" alone.
 *
 * The pair sits in a <span>, never a <div>: the band's middle is a <p>.
 */
function WatchControl({ watch }: { watch: UmadumpWatch }) {
	if (!watch.supported) return null
	const look = "flex min-h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-edge px-2 text-xs font-medium text-gray-300 hover:border-gray-500 hover:text-gray-100"
	const folder = watch.folderName ?? "match folder"
	const stopLabel = `Stop watching ${folder}`
	if (watch.state === "watching") {
		return (
			<button type="button" className={look} aria-label={stopLabel} title={folder} onClick={watch.stop}>
				<span className="size-2 rounded-full bg-status-running" aria-hidden="true" />
				Watching
			</button>
		)
	}
	if (watch.state === "needs-grant") {
		return (
			<span className="flex items-center gap-1">
				<button type="button" className={look} aria-label={`Resume watching ${folder}`} title={folder} onClick={watch.regrant}>
					<FolderKey className="h-4 w-4" aria-hidden="true" />
					<span>
						Resume<span className="max-lg:hidden"> watching</span>
					</span>
				</button>
				<button type="button" className={look} aria-label={stopLabel} title={folder} onClick={watch.stop}>
					Stop
				</button>
			</span>
		)
	}
	return (
		<button type="button" className={look} aria-label="Watch match folder" onClick={watch.start}>
			<FolderSync className="h-4 w-4" aria-hidden="true" />
			<span>
				Watch<span className="max-md:hidden"> match folder</span>
			</span>
		</button>
	)
}

export function TrialsBar({ which, onWhich, className, runners, saveState, hasLineup = false, watch }: {
	/** The lineup on the board, and its toggle. Left out while the page loads. */
	which?: TrialsLineupKind
	onWhich?: (kind: TrialsLineupKind) => void
	/** The class the page follows ("Class 6"), and what it fields ("three runners a race"). */
	className?: string | null
	runners?: string
	saveState?: PvpTeamsSaveState
	hasLineup?: boolean
	/** The match folder watch. Left out while the page loads. */
	watch?: UmadumpWatch
}) {
	return (
		// Where it sticks: under the navbar's pinned row (and the phone layout's
		// wordmark row while that is back) where the document scrolls, at the
		// scroller's top in the desktop shell. As ScreenHeader's own anchor.
		<div
			data-popup-top-bar=""
			data-trials-band=""
			className={`${PVP_BAND} md:top-[calc(var(--navbar-h,4.125rem)_+_var(--navbar-reveal,0px))] app-shell:top-0`}
		>
			<div className={PVP_BAND_ROW}>
				{which && onWhich && (
					<div
						className="inline-flex shrink-0 rounded-[0.6rem] border border-edge bg-(--card-fill) max-md:min-h-10 md:col-start-1 md:justify-self-start"
						role="group"
						aria-label="Lineup"
					>
						{LINEUPS.map(({ key, label, short }) => (
							<button key={key} type="button" aria-label={label} aria-pressed={which === key} className={lineupButton(which === key)} onClick={() => onWhich(key)}>
								<span className="lg:hidden">{short}</span>
								<span className="max-lg:hidden">{label}</span>
							</button>
						))}
					</div>
				)}
				<p className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-gray-400 max-md:ml-auto max-md:gap-x-2 md:col-start-2 md:flex-nowrap md:justify-center md:whitespace-nowrap">
					{runners && (
						<span>
							{className && <b className="font-semibold text-gray-200">{className}</b>}
							{/* A narrow band names the class alone. */}
							<span className={className ? "max-lg:hidden" : undefined}>
								{className ? " · " : ""}
								{runners}
							</span>
						</span>
					)}
					{saveState && <SaveStatus mode="account" saveState={saveState} hasTeam={hasLineup} />}
					{watch && <WatchControl watch={watch} />}
				</p>
				<div ref={setPvpTabsSlot} data-screen-tabs-slot="" className={PVP_TABS_SLOT} />
			</div>
		</div>
	)
}
