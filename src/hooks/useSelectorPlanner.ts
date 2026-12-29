/**
 * Derives the Selectors page's view model from the campaign catalogue and the
 * user's planned purchases.
 *
 * Kept out of the components so the page stays presentational and the totals
 * are unit-testable. Nothing here touches the per-banner projection — that
 * lives in useBannerResources and reads the same two arrays independently.
 */

import { useMemo } from "react"
import { parseApiDate } from "../utils/dateFormat"
import { purchaseCarats, purchaseCreditAt, purchaseStillPays } from "../utils/campaignPurchases"
import { projectionAnchor } from "../utils/projectionAnchor"
import type {
	AnniversaryEvent,
	AnniversaryEventProduct,
	UserPlannedPurchase,
	UserStats
} from "../types"

export interface PlannedProduct {
	product: AnniversaryEventProduct
	/** The user's planned row, if they've planned this product at all. */
	purchase: UserPlannedPurchase | undefined
	quantity: number
	/** Paid carats this line contributes — the pack's own carats, bonus excluded. */
	paidCarats: number
	/** The webstore bonus on top, which the game grants as FREE carats. */
	freeCarats: number
	usd: number
	/** Planned, but its carats are already out, so the projection adds none of them. */
	isPaidOut: boolean
}

export interface PlannedCampaign {
	event: AnniversaryEvent
	lines: PlannedProduct[]
	/** This campaign's own totals. */
	paidCarats: number
	freeCarats: number
	usd: number
	/** The part of `paidCarats` that is already out (`isPaidOut`). */
	paidOutCarats: number
	/** Running totals through this campaign, in date order — the sheet's "Cumulative". */
	cumulativePaidCarats: number
	cumulativeFreeCarats: number
	cumulativeUsd: number
	/** True when the campaign has no linked banner parts to take dates from. */
	isUndated: boolean
}

export interface SelectorPlan {
	campaigns: PlannedCampaign[]
	totalPaidCarats: number
	totalFreeCarats: number
	totalUsd: number
	/** Selector tickets planned, by type. Display only — the projection buckets them. */
	umaSelectors: number
	supportSelectors: number
}

export function useSelectorPlanner(
	anniversaryEventData: AnniversaryEvent[],
	userPlannedPurchaseData: UserPlannedPurchase[],
	userStatsData: UserStats | null
): SelectorPlan {
	return useMemo(() => {
		const webstoreBonus = userStatsData?.webstore_bonus ?? false
		const byProduct = new Map(
			userPlannedPurchaseData.map((purchase) => [purchase.product, purchase])
		)
		// The projection's own instant, so "is it over" and "are its carats out"
		// have one answer here and in the calculator.
		const { now } = projectionAnchor(userStatsData)

		// Undated campaigns sort last. They can't be projected (see the projection
		// hook — no honest instant to credit them at), so they belong out of the
		// way rather than at the top where a null date would otherwise put them.
		const ordered = [...anniversaryEventData]
			// A campaign stops being actionable the instant its final banner closes.
			// Keeping it out of this view model also means the summary is a useful
			// total for upcoming purchases, rather than a mixture of history and plan.
			.filter((event) => {
				const endDate = event.end_date ? parseApiDate(event.end_date) : null
				return !endDate || endDate.getTime() > now.getTime()
			})
			.sort((a, b) => {
				if (!a.start_date && !b.start_date) return a.name.localeCompare(b.name)
				if (!a.start_date) return 1
				if (!b.start_date) return -1
				return new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
			})

		let cumulativePaidCarats = 0
		let cumulativeFreeCarats = 0
		let cumulativeUsd = 0
		let umaSelectors = 0
		let supportSelectors = 0

		// An explicit loop rather than .map: the cumulative columns are a running
		// total, and accumulating into a closure from inside a map callback is
		// both harder to follow and something the hooks lint rule (rightly)
		// refuses in render.
		const campaigns: PlannedCampaign[] = []
		for (const event of ordered) {
			const lines: PlannedProduct[] = event.products.map((product) => {
				const purchase = byProduct.get(product.id)
				const quantity = purchase?.quantity ?? 0
				const { paidCarats, freeCarats } = purchaseCarats(
					product, quantity, webstoreBonus
				)
				const creditAt = purchaseCreditAt(product, event)
				return {
					product,
					purchase,
					quantity,
					paidCarats,
					freeCarats,
					usd: product.usd_cost * quantity,
					// A free ticket has no carats to stop counting.
					isPaidOut: paidCarats > 0 && creditAt !== null && !purchaseStillPays(creditAt, now),
				}
			})

			let paidCarats = 0
			let freeCarats = 0
			let usd = 0
			let paidOutCarats = 0
			for (const line of lines) {
				paidCarats += line.paidCarats
				freeCarats += line.freeCarats
				usd += line.usd
				if (line.isPaidOut) paidOutCarats += line.paidCarats
				if (line.quantity <= 0) continue
				if (line.product.product_type === "uma_selector") {
					umaSelectors += line.quantity
				} else if (line.product.product_type === "support_selector") {
					supportSelectors += line.quantity
				}
			}

			cumulativePaidCarats += paidCarats
			cumulativeFreeCarats += freeCarats
			cumulativeUsd += usd

			campaigns.push({
				event,
				lines,
				paidCarats,
				freeCarats,
				usd,
				paidOutCarats,
				cumulativePaidCarats,
				cumulativeFreeCarats,
				cumulativeUsd,
				isUndated: !event.start_date,
			})
		}

		return {
			campaigns,
			totalPaidCarats: cumulativePaidCarats,
			totalFreeCarats: cumulativeFreeCarats,
			totalUsd: cumulativeUsd,
			umaSelectors,
			supportSelectors,
		}
	}, [anniversaryEventData, userPlannedPurchaseData, userStatsData])
}
