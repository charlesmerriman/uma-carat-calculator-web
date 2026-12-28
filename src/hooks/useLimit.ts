/**
 * The limits a pledge raises (backend benefits.LIMITS), for whoever is looking.
 * The server decides and refuses what goes over; this only lets the page stop
 * where the save would, and say the right number.
 *
 * A LIMIT ONLY EVER STOPS WHAT IS NEW OR LONGER. After a pledge ends, a person
 * can hold more than their number: 40 plans that all still open and save, a
 * note of 1,600 characters. So a list is never cut to the limit, and a text box
 * takes the longer of the limit and the text it opened with.
 *
 * Reads the context directly, like useOshiIds: planner rows are drawn on their
 * own in tests, without the sign-in machinery.
 */

import { useContext } from "react"
import { AuthContext } from "../services/AuthContext"
import type { AccountLimits } from "../types/account"

/**
 * A guest's limits, and what everybody has until /account answers. The server's
 * free numbers, so never more than a save accepts.
 */
export const FREE_LIMITS: AccountLimits = {
	note_length: 1000,
	pvp_note_length: 1000,
	comment_length: 500,
	plans: 5
}

export interface Limit {
	limit: number
	/** The most any account gets: the same as `limit` when there is no more, or it isn't known. */
	highest: number
	/** Whether we know who is looking: a guest, or an account that has loaded. */
	isKnown: boolean
	/** Whether a pledge, or a higher one, would raise it. */
	canGetMore: boolean
}

export function useLimit(name: keyof AccountLimits): Limit {
	const auth = useContext(AuthContext)
	const account = auth?.account ?? null
	const limit = account?.limits?.[name] ?? FREE_LIMITS[name]
	const highest = account?.highest_limits?.[name] ?? limit
	// Not while the account is loading or failed to: that would offer Patreon to a supporter.
	const isGuest = account === null && auth?.status === "anonymous"
	return { limit, highest, isKnown: account !== null || isGuest, canGetMore: isGuest || highest > limit }
}
