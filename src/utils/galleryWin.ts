/**
 * A Champions Meeting Finals win on a gallery post (notes/gallery-winner-plan.md).
 * Pure, so every rule has a plain test (src/__tests__/pvpRuns.test.ts).
 *
 * CM Runs are private: a win is on a post only because its author tapped. The
 * SERVER decides whether it may be (backend gallery_wins.py, from the log it
 * holds) and says why not in a sentence. What is here only mirrors that rule to
 * know when a button is worth drawing.
 */

import { sameUmasAndStyles, type FinalsWin } from "./pvpRuns"
import type { GalleryPost, GalleryTeamMember, GalleryWin } from "../types/gallery"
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

/** A posted member as a team member: without `won`, which is the post's, never a copy's. */
export function teamMemberOf(member: GalleryTeamMember): PvpTeamMember {
	const own = { ...member }
	delete own.won
	return own
}
