/**
 * A Champions Meeting Finals win and the umas' win rates on a gallery post
 * (notes/gallery-winner-plan.md). Two choices, one without the other.
 * Pure, so every rule has a plain test (src/__tests__/pvpRuns.test.ts).
 *
 * CM Runs are private: either is on a post only because its author tapped. The
 * SERVER decides whether it may be (backend gallery_wins.py, from the log it
 * holds) and says why not in a sentence. What is here only mirrors that rule to
 * know when a button is worth drawing.
 */

import { hasRaced, sameUmasAndStyles, type FinalsWin } from "./pvpRuns"
import type { GalleryPost, GalleryTeamMember, GalleryWin, GalleryWinRates } from "../types/gallery"
import type { PvpRun } from "../types/pvpRun"
import type { PvpTeamMember } from "../types/pvpTeam"

/** "Group A", or "the Finals" for a win whose group was never logged. */
export function winPlace(group: GalleryWin["group"]): string {
	return group ? `Group ${group}` : "the Finals"
}

/** The win a post has on show, in the shape finalsWin reads from the log; null when it shows none. */
export function shownWin(post: Pick<GalleryPost, "win" | "team"> | null | undefined): FinalsWin | null {
	const winner = post?.team.find((member) => member.won === true)
	return post?.win && winner ? { uma: winner.uma, group: post.win.group, lineup: post.team } : null
}

/**
 * Whether to offer `win` on this post: it shows none yet, and its frozen team
 * is the one that won. `win` undefined is an API older than wins: never.
 */
export function canShowWin(post: Pick<GalleryPost, "win" | "team">, win: FinalsWin | null): boolean {
	return post.win === null && win !== null && sameUmasAndStyles(post.team, win.lineup)
}

/** One uma's part of the rates on show, "Won 12 of 20", or null with none for her. Never a percentage: 100% of one race would mislead. */
export function winRateText(rates: GalleryWinRates | null | undefined, uma: number): string | null {
	const own = rates?.umas.find((entry) => entry.uma === uma)
	return rates && own ? `Won ${own.wins} of ${rates.races}` : null
}

/**
 * Whether to offer win rates on this post: it shows none yet, and its frozen
 * team has a logged race. No Finals to wait for. `win_rates` undefined is an
 * API older than them: never.
 */
export function canShowWinRates(post: Pick<GalleryPost, "win_rates" | "team">, runs: PvpRun[] | null): boolean {
	return post.win_rates === null && runs !== null && hasRaced(runs, post.team)
}

/**
 * Whether the post dialog offers win rates for the team about to go up.
 * `runs` null: they are loading, or didn't load, so what the event's post
 * already shows stands in, and an update can't drop it unasked. A League of
 * Heroes has no runs to ask for and never shows any, so it is never offered.
 */
export function offersWinRates(
	members: PvpTeamMember[],
	runs: PvpRun[] | null,
	standing: Pick<GalleryPost, "win_rates" | "team"> | null
): boolean {
	if (standing && standing.win_rates === undefined) return false
	if (runs) return hasRaced(runs, members)
	return Boolean(standing?.win_rates) && sameUmasAndStyles(members, standing?.team ?? [])
}

/**
 * A posted member as a team member: without `won`, which is the post's, never a
 * copy's, and with any parents the post shows as outfits with typed sparks.
 */
export function teamMemberOf(member: GalleryTeamMember): PvpTeamMember {
	const { won: _won, parents = [], ...own } = member
	return { ...own, parents: parents.map(({ position, uma, sparks }) => ({ position, uma, trained_uma: null, sparks })) }
}
