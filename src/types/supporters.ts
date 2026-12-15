/**
 * Patreon supporters (the public thank-you list on the home page).
 *
 * Mirrors the GET /supporters response. A row's `display_name` is the name the
 * supporter set on their own site account (never their Patreon name); a
 * supporter with no linked account, no display name, or the Account page's
 * switch off is represented only by `anonymousCount`, never by a row.
 * `is_active` and `patron_since` are never sent.
 */

export interface PatreonTier {
	id: number
	name: string
	/** Display rank, low first. Set by hand in the admin. */
	order: number
}

export interface PatreonSupporter {
	id: number
	display_name: string
	/** Null when the supporter has no tier assigned. */
	tier_name: string | null
	tier_order: number | null
}

export interface SupportersResponse {
	tiers: PatreonTier[]
	supporters: PatreonSupporter[]
	/** Active supporters who have not consented to being named. */
	anonymous_count: number
}
