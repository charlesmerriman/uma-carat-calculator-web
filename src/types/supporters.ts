/**
 * Patreon supporters (the public thank-you list on the home page).
 *
 * Mirrors the GET /supporters response. A row's `display_name` is the name the
 * supporter set on their own site account (never their Patreon name); a
 * supporter with no linked account, no display name, or the Account page's
 * switch off is represented only by `anonymousCount`, never by a row.
 * `is_active` and `patron_since` are never sent.
 */

import type { PortraitLayers } from "./portraitLayers"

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
	/**
	 * The supporter's picture: their first favorite uma with art (the borderless
	 * `portrait`, and its layered art beside it). Set only for a named supporter
	 * whose tier carries the `supporter_list_picture` benefit (Champion Class)
	 * and who has a favorite with art; null on every other row. The server
	 * decides, so the client draws a picture wherever one is sent and never
	 * looks at the tier to do it. An API older than api #440 omits both, which
	 * reads as no picture.
	 */
	portrait: string | null
	portrait_layers: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
}

export interface SupportersResponse {
	tiers: PatreonTier[]
	supporters: PatreonSupporter[]
	/** Active supporters who have not consented to being named. */
	anonymous_count: number
}
