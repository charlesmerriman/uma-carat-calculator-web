/**
 * GET /rankings/pull-plans (backend views/rankings.py): the admin
 * analytics' banner tables and demand by month, half-daily. Shares, never a
 * count of planners or pulls (backend rankings_shares.pull_plan_shares).
 */

import type { LimitedTag } from "./rankingsTabs"

export type PlannedBannerType = "uma" | "support" | "step_up"

export interface PlannedBannerRank {
	type: PlannedBannerType
	/** A step-up's figures are ladder STEPS and a guaranteed scout's are scouts, never pulls; a Stamp Banner's are pulls (rules file step-up.md). */
	unit: "pulls" | "steps" | "scouts"
	id: number
	name: string
	/** The banner's window, predicted until the game announces it. */
	start_date: string | null
	end_date: string | null
	predicted: boolean
	status: "upcoming" | "running" | "ended"
	/** Its planners, of everyone with a plan: 0 to 1. */
	share: number
	average: number
	/** The middle planner's figure: the "typical" column. */
	median: number
	/**
	 * How planners spread their pulls (steps on a step-up): `shares[i]` plan
	 * from `edges[i]` up to the next edge, the last open. Null for a banner
	 * with no sane row.
	 */
	spread?: { edges: number[]; shares: number[] } | null
	/** The three running or upcoming banners most often in the same plans: `share` of this banner's planners. */
	also?: Array<{ type: PlannedBannerType; id: number; name: string; share: number }>
}

export interface DemandMonth {
	/** "2026-11", or "Later" for everything past the listed months and anything undated. */
	month: string
	/** This month's share of every planned pull. */
	share: number
}

export interface PullPlanRankingsPayload extends LimitedTag {
	generated_at: string
	/**
	 * Every banner anyone plans; for a limited answer, the first 20 under the
	 * reader's ?type= &sort= &ended= (the server's pull_plan_rows), in order.
	 */
	banners: PlannedBannerRank[]
	demand: DemandMonth[]
	/**
	 * "<type>-<id>" by planners at the start of the week, for rank movement (api
	 * #193). A limited answer's is already filtered to the reader's type and
	 * holds only the rows sent, null elsewhere.
	 */
	previous?: { generated_at: string; banners: (string | null)[] } | null
	/**
	 * A limited answer only: what the band reads from every banner. `ahead`,
	 * banners not ended; `most_planned`, the one ahead planned most; `leader`,
	 * the largest share under the filters (nothing draws it since the rows lost their bars).
	 */
	band?: { ahead: number; most_planned: PlannedBannerRank | null; leader: number }
}
