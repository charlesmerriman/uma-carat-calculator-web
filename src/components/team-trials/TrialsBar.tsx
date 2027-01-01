/**
 * The page's control band, under the PvP header: the site's own, the same box
 * as the event picker's on /app/pvp (pvpTabs.ts), following the theme. The
 * lineup choice (Current, Goal) at the left once the planner is up; the class
 * the page follows, the save state and the umadump button (components/umadump/) in the middle.
 *
 * From `md` it pins, and once the header has scrolled away the page tabs show
 * at its right end (owner, 2026-12-22). Their room is kept free at rest, so
 * nothing in the band moves. On a phone it is one row and scrolls away.
 *
 * It is one height at every load state, and teamTrials.css knows it: the
 * scroll padding keyed off `data-trials-band` lands a scrolled-to row below it.
 */

import { useRootMark } from "../../hooks/useRootMark"
import type { TrialsSaveMode } from "../../hooks/useTrialsLineups"
import type { PvpTeamsSaveState } from "../../services/PvpTeamsContext"
import type { TrialsLineupKind } from "../../types/teamTrials"
import { PVP_BAND, PVP_BAND_ROW, PVP_TABS_SLOT, setPvpTabsSlot } from "../pvp/pvpTabs"
import { SaveStatus } from "../pvp/SaveStatus"
import { UmadumpButton } from "../umadump/UmadumpButton"

/** `short` is what shows under `lg`; the full label stays the button's name. */
const LINEUPS: Array<{ key: TrialsLineupKind; label: string; short: string }> = [
	{ key: "current", label: "Current Lineup", short: "Current" },
	{ key: "goal", label: "Goal Lineup", short: "Goal" },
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

export function TrialsBar({ which, onWhich, className, runners, saveState, saveMode = "account", hasLineup = false }: {
	/** The lineup on the board, and its toggle. Left out while the page loads. */
	which?: TrialsLineupKind
	onWhich?: (kind: TrialsLineupKind) => void
	/** The class the page follows ("Class 6"), and what it fields ("three runners a race"). */
	className?: string | null
	runners?: string
	saveState?: PvpTeamsSaveState
	/** Where the lineups are kept: a guest's chip reads "On this device". */
	saveMode?: TrialsSaveMode
	hasLineup?: boolean
}) {
	useRootMark("data-has-trials-band", true)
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
					{saveState && <SaveStatus mode={saveMode} saveState={saveState} hasTeam={hasLineup} />}
					{/* A <button>, never a <div>: this is a <p>. Draws nothing for a guest (a watched match is stored on an account). */}
					<UmadumpButton reader="teamTrials" />
				</p>
				<div ref={setPvpTabsSlot} data-screen-tabs-slot="" className={PVP_TABS_SLOT} />
			</div>
		</div>
	)
}
