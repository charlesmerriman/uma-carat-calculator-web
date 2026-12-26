/**
 * The link to one comment: `?comment=481` on the address that opens its
 * thread. The bell's comment rows carry it (backend views/notifications.py,
 * `_link`); hooks/useCommentArrival.ts answers it.
 *
 * A parameter and not a `#hash`: the comment is never in the page yet when the
 * address arrives (its post, its thread and maybe a later page of it load
 * first), so there is nothing for the browser to jump to.
 *
 * IT LEAVES THE ADDRESS ONCE IT HAS BEEN ANSWERED. So a refresh, a bookmark or
 * a copied address opens the post or the guide and pulls nobody back to an old
 * comment, and a second click on the same row is a new address again. Until
 * then no page may keep it when it writes an address of its own: the reader
 * has moved on. `withoutComment` is for those.
 */

export const COMMENT_PARAM = "comment"

/** The comment an address names, or null for none or anything unreadable. */
export function parseCommentParam(params: URLSearchParams): number | null {
	const raw = params.get(COMMENT_PARAM)
	if (raw === null || !/^\d+$/.test(raw)) return null
	const id = Number(raw)
	return Number.isSafeInteger(id) && id > 0 ? id : null
}

/** A query string without its comment: "?event=cm-21", or "" when nothing is left. */
export function withoutComment(search: string): string {
	const params = new URLSearchParams(search)
	// Untouched when it has none: rewriting would re-encode an address nobody asked to change.
	if (!params.has(COMMENT_PARAM)) return search
	params.delete(COMMENT_PARAM)
	const rest = params.toString()
	return rest === "" ? "" : `?${rest}`
}
