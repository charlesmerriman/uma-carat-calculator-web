/**
 * What the PvP bar's switch (PvpSwitch.tsx) shares with the pages that draw
 * it: who sees it, where it goes and the pill look. Apart from the component
 * because a component file exports components only (fast refresh).
 */

import { useAccount } from "../../services/AuthContext"

export const TEAM_TRIALS_PATH = "/app/team-trials"

/**
 * The planner's one gate on the web. `false` since it opened to everyone
 * (notes/team-trials-plan.md, PR 6): guests and free accounts get the page,
 * its switch on the PvP bar and its Rankings tab. `true` puts all three back
 * behind early access in one line; the API has the same switch for its own
 * routes (views/team_trials.py EARLY_ACCESS_ONLY), and the two move together.
 */
export const TEAM_TRIALS_EARLY_ACCESS_ONLY: boolean = false

/** Whether this reader may open the Team Trials planner. */
export function useTeamTrialsOpen(): boolean {
	const { account } = useAccount()
	return !TEAM_TRIALS_EARLY_ACCESS_ONLY || Boolean(account?.early_access)
}

/** The pill pair the bar's switches share: the site's own look, following the theme. */
export const BAR_PILLS = "inline-flex rounded-full border border-edge bg-(--card-fill) p-[3px] shadow-(--card-shadow)"
const PILL =
	"inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-bold transition-colors"

export function barPill(on: boolean): string {
	return `${PILL} ${on ? "bg-brand text-gray-900" : "text-gray-300 hover:text-gray-100"}`
}
