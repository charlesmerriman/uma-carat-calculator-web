/**
 * The Rankings page for everyone (notes/rankings-public-plan.md, the team's board
 * post "Public Release for Rankings"): a reader without early access gets each
 * list cut where "Show all" sits, by the SERVER (backend rankings_public.py),
 * and the page puts "Become a supporter to see more" (kit/SupporterLink.tsx)
 * in the button's place.
 *
 * Whether a tab's lists are cut is the payload's own tag (`isLimited()`), never
 * the account: the server decides. Each tab provides it here once, so the kit
 * pieces with a "Show all" (RankedList, Wall) read it without a prop threaded
 * through every list.
 */

import { createContext, useContext } from "react"

const LimitedContext = createContext(false)

export const RankingsLimited = LimitedContext.Provider

/** Whether the lists under this point were cut by the server for a free reader. */
export function useRankingsLimited(): boolean {
	return useContext(LimitedContext)
}
