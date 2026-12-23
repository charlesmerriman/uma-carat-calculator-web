/**
 * What a posted plan's author held, in the order the open post draws it: the
 * Calculator's own names and item icons (IncomeForm's Current Resources), plus
 * the two selector tickets, which share the site's one selector icon.
 */

import type { PostedResources } from "../types/gallery"

interface HeldItem {
	field: keyof PostedResources
	label: string
	icon: string
}

const HELD_ITEMS: HeldItem[] = [
	{ field: "current_carat", label: "Carats", icon: "/item_icon_00043.png" },
	{ field: "current_paid_carat", label: "Paid Carats", icon: "/item_icon_00043.png" },
	{ field: "uma_ticket", label: "Uma Tickets", icon: "/item_icon_00041.png" },
	{ field: "support_ticket", label: "Support Tickets", icon: "/item_icon_00111.png" },
	{ field: "uma_selector_ticket", label: "Uma Selectors", icon: "/item_icon_00131.png" },
	{ field: "support_selector_ticket", label: "SSR Selectors", icon: "/item_icon_00131.png" },
	{ field: "ssr_crystals", label: "SSR Crystals", icon: "/item_icon_00144.png" },
	{ field: "sr_crystals", label: "SR Crystals", icon: "/item_icon_00145.png" },
	{ field: "ssr_shards", label: "SSR Shards", icon: "/item_icon_00149.png" },
	{ field: "sr_shards", label: "SR Shards", icon: "/item_icon_00150.png" },
]

/** The ones above zero, with their amounts. Empty for nothing held (or no block at all). */
export const heldItems = (resources: PostedResources | null | undefined): Array<HeldItem & { amount: number }> =>
	resources ? HELD_ITEMS.map((item) => ({ ...item, amount: resources[item.field] })).filter(({ amount }) => amount > 0) : []
