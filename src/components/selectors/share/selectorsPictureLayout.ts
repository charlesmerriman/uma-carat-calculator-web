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
import { hasLadder } from "../../../utils/paidBanner"
import { plainPlayerNote } from "../../../utils/playerNote"
import { hasCustomSelection, poolFor, selectionsForStepUp, stepFivePicks } from "../../../utils/stepUpSelection"

/** One campaign the picture draws, with the step-up lists its player picked and
 *  the note they wrote on it ("" when there is none, or it isn't to be shown). */
export interface PictureCampaign {
	campaign: PlannedCampaign
	stepUps: { stepUp: BannerStepUp; picks: UserStepUpSelection[] }[]
	note: string
}

/** The parts of a campaign's card, in the picture's CSS px, each with the gap
 *  above it. About right is enough: they only choose where the columns split. */
const HEADING = 59
const TILES = 210
const STEP_UP_UMAS = 96
const STEP_UP_CARDS = 115
/** The names' own line, under a step-up with a different pick for each climb. */
const STEP_UP_NAMES = 20
const PACKS = 33
const TOTALS = 33
/** A lone selector's card: its top and bottom space, its art with the name and
 *  the price, and the title and dates beside it. */
const COMPACT_SPACE = 46
const COMPACT_ART = 186
const COMPACT_HEADING = 54
/** A note: the gap above it, one line of it, and how many letters fill a line,
 *  the card's whole width or beside a lone selector. A little under what they
 *  hold (638px and 486px), since a line breaks at a word. */
const NOTE_GAP = 12
const NOTE_LINE = 22
const NOTE_LETTERS = 79
const COMPACT_NOTE_LETTERS = 60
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
 * fills in are nobody's choice. A note alone doesn't count either: this is a
 * picture of what is planned.
 */
export function pictureCampaigns(campaigns: PlannedCampaign[], stepUpBannerData: BannerStepUp[], selections: UserStepUpSelection[], notes: Map<number, string>): PictureCampaign[] {
	return campaigns
		.map((campaign) => ({
			campaign,
			stepUps: stepUpBannerData
				.filter((stepUp) => stepUp.anniversary_event === campaign.event.id && hasLadder(stepUp))
				.map((stepUp) => ({ stepUp, picks: selectionsForStepUp(selections, stepUp.id) }))
				.filter(({ picks }) => hasCustomSelection(picks)),
			note: notes.get(campaign.event.id) ?? "",
		}))
		.filter(({ campaign, stepUps }) => stepUps.length > 0 || campaign.lines.some((line) => line.quantity > 0))
}

/**
 * A note's height. Its own line breaks count: a list of thirty short lines is
 * taller than a full paragraph. So does the script, since a Japanese, Chinese or
 * Korean character is twice as wide as a letter.
 */
function noteHeight(note: string, letters: number): number {
	if (!note) return 0
	const lines = plainPlayerNote(note).split("\n").reduce((sum, line) => {
		const wide = line.match(/[\u1100-\u11ff\u2e80-\ud7af\uf900-\ufaff\uff00-\uff60]/g)?.length ?? 0
		return sum + Math.max(1, Math.ceil((line.length + wide) / letters))
	}, 0)
	return NOTE_GAP + lines * NOTE_LINE
}

/** The selectors with something planned, in a campaign's own order. */
const plannedSelectors = ({ campaign }: PictureCampaign) =>
	campaign.lines.filter((line) => line.quantity > 0 && line.product.product_type !== "carat_pack")

/**
 * A campaign with one selector: its words go beside the art. Not one that also
 * has a step-up's ten picks, which need the card's whole width.
 */
export function isCompact(entry: PictureCampaign): boolean {
	return entry.stepUps.length === 0 && plannedSelectors(entry).length === 1
}

function cardHeight(entry: PictureCampaign): number {
	const { campaign, stepUps, note } = entry
	const hasPacks = campaign.lines.some((line) => line.quantity > 0 && line.product.product_type === "carat_pack")
	const words = (hasPacks ? PACKS : 0) + (campaign.paidCarats > 0 ? TOTALS : 0)
	if (isCompact(entry)) {
		return COMPACT_SPACE + Math.max(COMPACT_ART, COMPACT_HEADING + words + noteHeight(note, COMPACT_NOTE_LETTERS)) + CARD_GAP
	}
	return (
		HEADING +
		(plannedSelectors(entry).length > 0 ? TILES : 0) +
		stepUps.reduce(
			(sum, { stepUp, picks }) =>
				sum + (poolFor(stepUp) === "uma" ? STEP_UP_UMAS : STEP_UP_CARDS) + (stepFivePicks(picks, stepUp).length > 1 ? STEP_UP_NAMES : 0),
			0
		) +
		words +
		noteHeight(note, NOTE_LETTERS) +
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
	// One campaign is one column however long its note: the second would be empty.
	if (total <= MAX_COLUMN_HEIGHT || campaigns.length < 2) return [campaigns]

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
