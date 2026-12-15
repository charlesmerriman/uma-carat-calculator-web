/**
 * The switch at the left of the bar under the navbar, on both of the PvP
 * place's pages: Events (the Champions Meeting and League of Heroes guides,
 * /app/pvp) and Team Trials (/app/team-trials).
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
import { BAR_PILLS, TEAM_TRIALS_PATH, barPill, useTeamTrialsOpen } from "./pvpSwitchParts"

export function PvpSwitch({ page, tight = false, className = "" }: {
	page: "events" | "team-trials"
	/** Drops the two icons on a tablet (md to lg), where the Events bar has no room to spare. */
	tight?: boolean
	className?: string
}) {
	const open = useTeamTrialsOpen()
	if (!open) return null
	const icon = `h-4 w-4 ${tight ? "md:max-lg:hidden" : ""}`
	return (
		<nav className={`${BAR_PILLS} ${className}`} aria-label="PvP">
			<Link to="/app/pvp" aria-current={page === "events" ? "page" : undefined} className={barPill(page === "events")}>
				<Swords className={icon} aria-hidden="true" />
				Events
			</Link>
			<Link to={TEAM_TRIALS_PATH} aria-current={page === "team-trials" ? "page" : undefined} className={barPill(page === "team-trials")}>
				<Flag className={icon} aria-hidden="true" />
				Team Trials
			</Link>
		</nav>
	)
}
