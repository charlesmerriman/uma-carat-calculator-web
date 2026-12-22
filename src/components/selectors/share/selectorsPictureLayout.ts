/**
 * How the Selectors page's picture (SelectorsPicture) is laid out: which
 * campaigns it draws, and when they run in two columns.
 *
 * Same idea as the pull plan's (utils/planPictureLayout.ts): nothing shrinks
 * and nothing is left out, so a long plan grows wider instead of into a strip
 * too tall to read. That one counts banners, which are all one height. A
 * campaign's card can be a line of packs or a row of art, so this one adds up
 * heights.
 */

import type { PlannedCampaign } from "../../../hooks/useSelectorPlanner"

/** The parts of a campaign's card, in the picture's CSS px, each with the gap
 *  above it. About right is enough: they only choose where the columns split. */
const HEADING = 59
const TILES = 196
const PACKS = 32
const TOTALS = 28
/** The gap between two cards. */
const CARD_GAP = 14

/**
 * The tallest one column of cards may be. With the header and the last row
 * (about 400px) that is a 960 x 3,200 picture: a little over 3:1, and inside
 * what an iPhone draws at double size (960 x 4,160, utils/shareImage.ts).
 */
export const MAX_COLUMN_HEIGHT = 2800

/** The campaigns with anything planned, in the page's date order. Read off the
 *  quantity, not the cost: a free selector alone is $0 and 0 carats. */
export function campaignsWithPurchases(campaigns: PlannedCampaign[]): PlannedCampaign[] {
	return campaigns.filter((campaign) => campaign.lines.some((line) => line.quantity > 0))
}

function cardHeight(campaign: PlannedCampaign): number {
	const planned = campaign.lines.filter((line) => line.quantity > 0)
	return (
		HEADING +
		(planned.some((line) => line.product.product_type !== "carat_pack") ? TILES : 0) +
		(planned.some((line) => line.product.product_type === "carat_pack") ? PACKS : 0) +
		(campaign.paidCarats > 0 ? TOTALS : 0) +
		CARD_GAP
	)
}

/**
 * The campaigns as one column, or as two of about the same height, read left
 * column first. The cut is the one that leaves the taller column shortest.
 */
export function pictureColumns(campaigns: PlannedCampaign[]): PlannedCampaign[][] {
	const heights = campaigns.map(cardHeight)
	const total = heights.reduce((sum, height) => sum + height, 0)
	if (total <= MAX_COLUMN_HEIGHT) return [campaigns]

	let cut = 1
	let shortest = Infinity
	let left = 0
	for (let at = 1; at < campaigns.length; at++) {
		left += heights[at - 1]
		const taller = Math.max(left, total - left)
		if (taller < shortest) {
			shortest = taller
			cut = at
		}
	}
	return [campaigns.slice(0, cut), campaigns.slice(cut)]
}
