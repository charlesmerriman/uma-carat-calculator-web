/**
 * How many characters a note in the planner may hold for whoever is looking at
 * it: a planned banner's, a campaign's. The server decides (`account.limits`,
 * backend benefits.LIMITS) and refuses a longer one; this only lets the box
 * stop where the save would.
 *
 * Reads the context directly, like useOshiIds: planner rows are drawn on their
 * own in tests, without the sign-in machinery.
 */

import { useContext } from "react"
import { AuthContext } from "../services/AuthContext"

/**
 * A guest's limit, and what everybody has until /account answers. The server's
 * free limit, so it is never more than a save accepts. A note that is already
 * longer keeps its length (BannerNoteEditor), so nothing is lost meanwhile.
 */
export const FREE_NOTE_LENGTH = 1000

export function useNoteLimit(): {
	limit: number
	/** Whether a pledge would raise it: known to be a guest, or an account on the free limit. */
	canGetMore: boolean
} {
	const auth = useContext(AuthContext)
	const account = auth?.account ?? null
	const limit = account?.limits?.note_length ?? FREE_NOTE_LENGTH
	// Not while the account is loading or failed to: that would offer Patreon to a supporter.
	const isKnown = account !== null || auth?.status === "anonymous"
	return { limit, canGetMore: isKnown && !account?.supporter.is_supporter && limit <= FREE_NOTE_LENGTH }
}
