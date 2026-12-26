/**
 * A list's filters in its address: "/app/cards?type=speed,wit&rarity=3".
 *
 * The filters themselves live in the tab's session (hooks/useRememberedFilter.ts,
 * which says why). The address is a copy of them, kept by hooks/useListAddress.ts,
 * so a link shows a friend the same list and a reload or Back finds it again.
 *
 * An address with none of a list's filters says nothing about them ("/app/cards",
 * every link made before 2026-12-22): the tab's own stay. One with any of them is
 * the WHOLE list, so a filter it doesn't name is at its default; otherwise one
 * link would show two people two lists.
 */

export interface AddressFilter {
	/** Its name in the address. Never "skill", "focus" or "campaign", which already mean something there. */
	param: string
	/** Its key in the session ("cards:type"). */
	key: string
	/** The value that means "not set": never written, in the address or the session. */
	fallback?: string
	/** What it may hold; anything else in a link is dropped. Free text (the search box) has no list. */
	allow?: readonly string[] | RegExp
	/** Holds several values, comma-separated. */
	many?: boolean
	/** Of several: the same value twice stays twice (Compare's two copies of a card). */
	repeats?: boolean
	/** Of several: how many it holds; the rest of a longer link is dropped. */
	most?: number
	/** What the address says for a value this list reads as another one (Where, a setting several lists share). */
	writes?: (value: string) => string
}

/** Longer than any search anyone types; a link is somebody else's text. */
const MAX_TEXT = 80

function clean(filter: AddressFilter, raw: string): string {
	const { allow } = filter
	const ok = (value: string) => value !== "" && (allow === undefined || (allow instanceof RegExp ? allow.test(value) : allow.includes(value)))
	if (filter.many) {
		const picks = raw.split(",").filter(ok)
		return (filter.repeats ? picks : [...new Set(picks)]).slice(0, filter.most).join(",")
	}
	return ok(raw) && raw !== filter.fallback ? raw.slice(0, MAX_TEXT) : ""
}

/** What `search` sets each filter to ("" for its default), or null when it names none of them. */
export function readListAddress(search: string, filters: readonly AddressFilter[]): Record<string, string> | null {
	const params = new URLSearchParams(search)
	const found = Object.fromEntries(filters.map((filter) => [filter.key, clean(filter, params.get(filter.param) ?? "")]))
	return Object.values(found).some(Boolean) ? found : null
}

/**
 * `search` with the filters `valueOf` gives written into it, in the filters'
 * order, so one list always has one address. Anything else in it (a link's
 * campaign tag) is kept, ahead of them.
 */
export function writeListAddress(search: string, filters: readonly AddressFilter[], valueOf: (key: string) => string | null): string {
	const params = new URLSearchParams(search)
	for (const filter of filters) params.delete(filter.param)
	for (const filter of filters) {
		const value = clean(filter, valueOf(filter.key) ?? "")
		if (value) params.set(filter.param, filter.writes ? filter.writes(value) : value)
	}
	// A comma and a colon are legal in a query; as %2C they make a link unreadable.
	const text = params.toString().replace(/%2C/g, ",").replace(/%3A/g, ":")
	return text ? `?${text}` : ""
}
