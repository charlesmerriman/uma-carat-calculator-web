/**
 * The switch between the PvP place's two pages: Events (the Champions Meeting
 * and League of Heroes guides, /app/pvp) and Team Trials (/app/team-trials).
 * It sits at the left of a bar of its own under the navbar: `PvpSwitchBar` on
 * Events, above the event picker, and the Team Trials page's `TrialsBar`,
 * which adds the lineup toggle beside it. Both bars are one box (`PVP_BAR`),
 * so the switch does not move when it is used.
 *
 * It shared the event picker's bar at first (web #631). That bar had no room
 * for it: "Show past events" wrapped and a tablet lost Next (web #643), and
 * the owner asked for a bar of its own (2026-12-15).
 *
 * Drawn only for a reader who can open Team Trials, so nobody is offered a
 * page that would turn them away. While Team Trials is in early access that
 * is `account.early_access` (supporters, staff, and accounts granted it);
 * opening the page to everyone removes the check here and nowhere else
 * (notes/team-trials-plan.md, PR 6).
 *
 * Links, not buttons: each side is its own page with its own address.
 */

import { Link } from "react-router-dom"
import { Flag, Swords } from "lucide-react"
import { BAR_PILLS, PVP_BAR, PVP_BAR_ROW, TEAM_TRIALS_PATH, barPill, useTeamTrialsOpen } from "./pvpSwitchParts"

export function PvpSwitch({ page, className = "" }: { page: "events" | "team-trials"; className?: string }) {
	const open = useTeamTrialsOpen()
	if (!open) return null
	return (
		<nav className={`${BAR_PILLS} ${className}`} aria-label="PvP">
			<Link to="/app/pvp" aria-current={page === "events" ? "page" : undefined} className={barPill(page === "events")}>
				<Swords className="h-4 w-4" aria-hidden="true" />
				Events
			</Link>
			<Link to={TEAM_TRIALS_PATH} aria-current={page === "team-trials" ? "page" : undefined} className={barPill(page === "team-trials")}>
				<Flag className="h-4 w-4" aria-hidden="true" />
				Team Trials
			</Link>
		</nav>
	)
}

/**
 * The Events page's bar for the switch, above the event picker. Nothing at
 * all for a reader who gets no switch, so their page is as it was. It scrolls
 * away with the page; the event picker under it is what pins.
 */
export function PvpSwitchBar() {
	const open = useTeamTrialsOpen()
	if (!open) return null
	return (
		<div className={PVP_BAR}>
			<div className={PVP_BAR_ROW}>
				<PvpSwitch page="events" className="md:col-start-1 md:justify-self-start" />
			</div>
		</div>
	)
}
