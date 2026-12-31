/**
 * Which changelog entries are new to this browser: the id of the newest entry
 * it has shown, kept in localStorage. Ids only ever go up, and the API creates
 * the older of two entries first (backend sync_changelog), so "a higher id"
 * is "came out later".
 *
 * Only call these once the entries have loaded, never while rendering: the page
 * is prerendered.
 */

const SEEN_KEY = "changelogSeen.v1"

/**
 * The entries that came out since the last visit, by id, and this visit noted.
 *
 * Empty on a first visit: with nothing to compare against, marking all of them
 * would say nothing. Empty as well when the browser blocks storage.
 */
export function takeNewEntryIds(ids: number[]): ReadonlySet<number> {
	if (ids.length === 0) return new Set()
	try {
		const seen = Number(localStorage.getItem(SEEN_KEY))
		localStorage.setItem(SEEN_KEY, String(Math.max(...ids)))
		return new Set(seen > 0 ? ids.filter((id) => id > seen) : [])
	} catch {
		return new Set()
	}
}
