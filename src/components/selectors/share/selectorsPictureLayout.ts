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
import type { BannerStepUp, UserStepUpSelection } from "../../../types"
import { hasCustomSelection, poolFor, selectionsForStepUp } from "../../../utils/stepUpSelection"

/** One campaign the picture draws, with the step-up lists its player picked. */
export interface PictureCampaign {
	campaign: PlannedCampaign
	stepUps: { stepUp: BannerStepUp; picks: UserStepUpSelection[] }[]
}

/** The parts of a campaign's card, in the picture's CSS px, each with the gap
 *  above it. About right is enough: they only choose where the columns split. */
const HEADING = 59
const TILES = 192
const STEP_UP_UMAS = 98
const STEP_UP_CARDS = 117
const PACKS = 32
const TOTALS = 28
/** The gap between two cards. */
const CARD_GAP = 14

/**
 * The tallest one column of cards may be. With the header and the last row
 * (about 250px) that is a 760 x 2,450 picture: a little over 3:1, and well
 * inside what a phone draws at double size (utils/shareImage.ts).
 */
export const MAX_COLUMN_HEIGHT = 2200

/**
 * The campaigns with anything planned, in the page's date order. Read off the
 * quantity, not the cost: a free selector alone is $0 and 0 carats. A step-up
 * counts once its player has picked cards for it; the default ten the page
 * fills in are nobody's choice.
 */
export function pictureCampaigns(campaigns: PlannedCampaign[], stepUpBannerData: BannerStepUp[], selections: UserStepUpSelection[]): PictureCampaign[] {
	return campaigns
		.map((campaign) => ({
			campaign,
			stepUps: stepUpBannerData
				.filter((stepUp) => stepUp.anniversary_event === campaign.event.id)
				.map((stepUp) => ({ stepUp, picks: selectionsForStepUp(selections, stepUp.id) }))
				.filter(({ picks }) => hasCustomSelection(picks)),
		}))
		.filter(({ campaign, stepUps }) => stepUps.length > 0 || campaign.lines.some((line) => line.quantity > 0))
}

function cardHeight({ campaign, stepUps }: PictureCampaign): number {
	const planned = campaign.lines.filter((line) => line.quantity > 0)
	return (
		HEADING +
		(planned.some((line) => line.product.product_type !== "carat_pack") ? TILES : 0) +
		stepUps.reduce((sum, { stepUp }) => sum + (poolFor(stepUp) === "uma" ? STEP_UP_UMAS : STEP_UP_CARDS), 0) +
		(planned.some((line) => line.product.product_type === "carat_pack") ? PACKS : 0) +
		(campaign.paidCarats > 0 ? TOTALS : 0) +
		CARD_GAP
	)
}

/**
 * The campaigns as one column, or as two of about the same height, read left
 * column first. The cut is the one that leaves the taller column shortest.
 */
export function pictureColumns(campaigns: PictureCampaign[]): PictureCampaign[][] {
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
