/**
 * The link from a planner row to its banner's record in the Collection's Pulls
 * tab. Apart from utils/pullHistory.ts, so the calculator doesn't load the tab's code.
 *
 * It names the SITE's banner ("uma-67"), which is what a row holds: turning it
 * into the game's banner id takes the game's banner list, which only the tab loads.
 */

/** A site banner in a link and on a Pulls row. */
export const siteBannerKey = (cardType: "uma" | "support", bannerId: number) => `${cardType}-${bannerId}`

/** `pulled` is the row's "Pulled so far": offered as the number there, never saved by the link. */
export function pullRecordHref(cardType: "uma" | "support", bannerId: number, pulled: number): string {
	return `/app/collection?tab=pulls&banner=${siteBannerKey(cardType, bannerId)}${pulled > 0 ? `&pulls=${pulled}` : ""}`
}
