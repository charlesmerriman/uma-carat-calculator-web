/**
 * A Library post's selectors and packs, sorted under the campaigns that sell
 * them. The post holds catalogue ids only (backend plan_gallery.py), so the
 * names, prices and dates here are always today's.
 */

import type { AnniversaryEvent, AnniversaryEventProduct, BannerStepUp, UserStepUpSelection } from "../types"
import { hasLadder } from "./paidBanner"
import { hasCustomSelection, selectionsForStepUp } from "./stepUpSelection"

/** A purchase as a post or the player's own list holds it. */
interface PurchaseRow {
	product: number
	quantity: number
	target_uma?: number | null
	target_support?: number | null
}

/** One campaign with something planned. */
export interface PostedCampaign {
	event: AnniversaryEvent
	/** In the campaign's own product order, as on the Selectors page. */
	lines: { product: AnniversaryEventProduct; purchase: PurchaseRow }[]
	stepUps: { stepUp: BannerStepUp; picks: UserStepUpSelection[] }[]
	/** What the author wrote on it, "" for nothing. */
	note: string
}

/**
 * By campaign id, only the campaigns with something planned. Empty when the
 * post shares none, or came from an API that has never heard of them. An id
 * the catalogue doesn't hold is skipped, and a note whose campaign has nothing
 * to show goes with it.
 */
export function postedCampaigns(
	{ purchases, step_up_picks: picks, campaign_notes: notes }: {
		purchases?: PurchaseRow[] | null
		step_up_picks?: UserStepUpSelection[] | null
		campaign_notes?: { anniversary_event: number; note: string }[] | null
	},
	events: AnniversaryEvent[],
	stepUps: BannerStepUp[]
): Map<number, PostedCampaign> {
	const campaigns = new Map<number, PostedCampaign>()
	if (!purchases?.length && !picks?.length) return campaigns

	const byProduct = new Map((purchases ?? []).filter((row) => row.quantity > 0).map((row) => [row.product, row]))
	for (const event of events) {
		const lines = event.products.flatMap((product) => {
			const purchase = byProduct.get(product.id)
			return purchase ? [{ product, purchase }] : []
		})
		const picked = stepUps
			.filter((stepUp) => stepUp.anniversary_event === event.id && hasLadder(stepUp))
			.map((stepUp) => ({ stepUp, picks: selectionsForStepUp(picks ?? [], stepUp.id) }))
			.filter((entry) => hasCustomSelection(entry.picks))
		if (lines.length === 0 && picked.length === 0) continue
		campaigns.set(event.id, {
			event,
			lines,
			stepUps: picked,
			note: notes?.find((row) => row.anniversary_event === event.id)?.note ?? "",
		})
	}
	return campaigns
}
