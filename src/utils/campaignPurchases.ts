/**
 * What a planned campaign purchase is worth, and when it pays.
 *
 * Lives in utils because two readers ask: the Selectors page
 * (`useSelectorPlanner`) and the projection (`createIncomeProjection`). A user
 * sees both, so a second copy of either rule would sooner or later disagree
 * with the first.
 */

import type { AnniversaryEvent, AnniversaryEventProduct } from "../types"

/**
 * The instant a purchase's carats arrive: the part its product goes on sale
 * with (an anniversary's 1500 pack: Part 3), else the campaign's main part,
 * else the opening for an old payload. Null for a campaign with no dates.
 */
export function purchaseCreditAt(
	product: Pick<AnniversaryEventProduct, "opens_at">,
	event: Pick<AnniversaryEvent, "main_start_date" | "start_date">
): Date | null {
	const at = product.opens_at ?? event.main_start_date ?? event.start_date
	return at ? new Date(at) : null
}

/**
 * Whether those carats are still to come. Once their instant is behind `now`
 * (utils/projectionAnchor.ts) they are part of the balance the player typed, so
 * the projection adds nothing for them. Their selector ticket still counts:
 * useBannerResources banks it whatever the date.
 */
export const purchaseStillPays = (creditAt: Date, now: Date): boolean => creditAt >= now

export interface PurchaseCarats {
	/** The pack's own carats — bought, so they fund discounted pulls and step-ups. */
	paidCarats: number
	/** The webstore bonus on top, which the game grants as FREE carats. */
	freeCarats: number
}

/**
 * The carats one planned line contributes, split by kind.
 *
 * The webstore sells the same packs with extra carats, but that extra arrives
 * as free currency — so the multiplier is NOT folded into `paidCarats`. With
 * the bonus on, a $140 pack still adds only its 11,000 to the paid balance a
 * step-up may spend, and the 2,200 bonus lands in the free pool alongside daily
 * carats and event rewards.
 *
 * The bonus is derived as `total - paid` rather than `paid * (multiplier - 1)`
 * so the two halves always re-sum to exactly the rounded total, with no stray
 * carat appearing or vanishing at the boundary. Rounded at all because a
 * fractional multiplier on an odd carat count lands on a fraction, and carats
 * are whole.
 */
export function purchaseCarats(
	product: AnniversaryEventProduct,
	quantity: number,
	webstoreBonus: boolean
): PurchaseCarats {
	const paidCarats = product.paid_carat_amount * quantity
	if (!webstoreBonus) return { paidCarats, freeCarats: 0 }
	const total = Math.round(paidCarats * product.webstore_multiplier)
	// Clamped because a multiplier below 1 would otherwise mint negative free
	// carats; the field is a bonus rate, so anything under 1 is bad data.
	return { paidCarats, freeCarats: Math.max(0, total - paidCarats) }
}
