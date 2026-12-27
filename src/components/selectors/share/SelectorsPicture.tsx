import type { PlannedCampaign, PlannedProduct, SelectorPlan } from "../../../hooks/useSelectorPlanner"
import type { EligibleCard } from "../../../hooks/useEligibleCardCatalogue"
import { useSelectorCards } from "../../../hooks/useSelectorCards"
import type { SelectorCards } from "../../../hooks/useSelectorCards"
import type { BannerSupport, BannerUma } from "../../../types"
import type { PortraitLayers } from "../../../types/portraitLayers"
import { formatDate } from "../../../utils/dateFormat"
import { formatUsd } from "../../../utils/formatCurrency"
import { PictureFooter, PictureHeadline, PictureMark } from "../../share/PictureParts"
import { Avatar } from "../../account/Avatar"
import { SelectorTile, StepUpPicks } from "../SelectorTile"
import { PlayerNote } from "../../notes/PlayerNote"
import { isCompact, pictureColumns } from "./selectorsPictureLayout"
import type { PictureCampaign } from "./selectorsPictureLayout"

/**
 * The player's planned selectors and packs as a picture, one card per campaign
 * in date order.
 *
 * The pull plan's poster (PlanPicture) is its sibling: the same theme tokens,
 * page glow and last row, so the two look like a pair in a chat. This one is
 * narrower, 760px (1,480px in two columns): the fullest campaign's five
 * selectors fill the row, and nothing wider has anything to put there.
 *
 * A campaign's selectors are on one row: the art in its own frame and no box
 * round it, the card's name, and under it the price that names the ticket.
 * Under them the ten cards picked for each step-up, then the packs as a line of
 * text, and the player's own note when they ask for it. A campaign with a single
 * selector has its words beside the art instead (`isCompact`): on a row of its
 * own, one tile left most of the card empty (owner, 2026-12-23).
 *
 * Its totals are `useSelectorPlanner`'s own, never added up again here, so the
 * picture and the page can't disagree.
 */
export function SelectorsPicture({ plan, campaigns, umaBannerData, supportBannerData, ownerName, ownerPicture, ownerPictureLayers = null, showDollarTotals, now }: {
	plan: SelectorPlan
	campaigns: PictureCampaign[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	/** Shown only when the player ticks the box; null reads "My selectors and packs". */
	ownerName: string | null
	/** The account's picture (its first favorite uma), beside the name under the same box. */
	ownerPicture: string | null
	/** The same picture's layered art (FramedUma `layers`). */
	ownerPictureLayers?: PortraitLayers | null
	/** What each campaign and the whole plan cost. The selectors' own prices
	 *  stay either way: they are the tickets' names. */
	showDollarTotals: boolean
	now: Date
}) {
	const columns = pictureColumns(campaigns)
	const twoColumns = columns.length > 1

	const { catalogue, pickOf } = useSelectorCards(umaBannerData, supportBannerData)

	// The dates covered. An undated campaign has none to add.
	const dated = campaigns.map(({ campaign }) => campaign).filter((campaign) => !campaign.isUndated)
	const starts = dated.flatMap((campaign) => purchaseStart(campaign) ?? [])
	const ends = dated.flatMap((campaign) => campaign.event.end_date ?? [])
	const firstStart = starts.length ? starts.reduce((first, date) => (Date.parse(date) < Date.parse(first) ? date : first)) : null
	const lastEnd = ends.length ? ends.reduce((last, date) => (Date.parse(date) > Date.parse(last) ? date : last)) : null

	return (
		<div
			data-layout={twoColumns ? "columns" : "poster"}
			className={`share-picture relative ${twoColumns ? "w-[1480px]" : "w-[760px]"} overflow-hidden text-gray-100`}
		>
			<div className="share-picture-track" />

			<header className="relative px-10 pt-9 pb-6">
				<div className="flex items-start justify-between gap-8">
					<div className="flex min-w-0 items-center gap-4">
						{ownerPicture && <Avatar src={ownerPicture} layers={ownerPictureLayers} size="lg" oshi />}
						<div className="min-w-0">
							<PictureHeadline>
								{ownerName ? `${ownerName}'s selectors and packs` : "My selectors and packs"}
							</PictureHeadline>
							<p className="mt-2 text-[16.5px] text-gray-300">
								{campaigns.length} {campaigns.length === 1 ? "campaign" : "campaigns"}
								{firstStart && lastEnd && `, ${formatDate(firstStart)} to ${formatDate(lastEnd)}`}
							</p>
							{/* One campaign's own line already says all of this. */}
							{campaigns.length > 1 && (plan.totalPaidCarats > 0 || (showDollarTotals && plan.totalUsd > 0)) && (
								<p className="mt-1 text-[16.5px] text-gray-300">
									In all:{" "}
									{plan.totalPaidCarats > 0 && <Carats paid={plan.totalPaidCarats} free={plan.totalFreeCarats} />}
									{showDollarTotals && plan.totalUsd > 0 && (
										<>
											{plan.totalPaidCarats > 0 && ", "}
											<span className="font-bold text-gray-50 tabular-nums">{formatUsd(plan.totalUsd)}</span>
										</>
									)}
								</p>
							)}
						</div>
					</div>
					<PictureMark />
				</div>

			</header>

			<div className={`relative px-10 ${twoColumns ? "grid grid-cols-2 items-start gap-x-10" : ""}`}>
				{columns.map((column, at) => (
					<div key={at} className="flex flex-col gap-3.5">
						{column.map((entry) => (
							<CampaignEntry key={entry.campaign.event.id} entry={entry} pickOf={pickOf} catalogue={catalogue} showDollarTotals={showDollarTotals} />
						))}
					</div>
				))}
			</div>

			<PictureFooter lead="Plan yours at" now={now} />
		</div>
	)
}

/** When the campaign starts selling, the date its card on the page shows. */
function purchaseStart({ event }: PlannedCampaign): string | null {
	return event.main_start_date ?? event.start_date
}

/** "31,000 paid carats + 3,100 free": the webstore's bonus is free currency, so
 *  it is never added to the paid figure. */
function Carats({ paid, free }: { paid: number; free: number }) {
	return (
		<>
			<span className="font-bold text-gray-50 tabular-nums">{paid.toLocaleString()}</span> paid carats
			{free > 0 && ` + ${free.toLocaleString()} free`}
		</>
	)
}

/** One campaign. Its parts' heights are added up in selectorsPictureLayout. */
function CampaignEntry({ entry, pickOf, catalogue, showDollarTotals }: {
	entry: PictureCampaign
	pickOf: (line: PlannedProduct) => EligibleCard | null
	catalogue: SelectorCards["catalogue"]
	showDollarTotals: boolean
}) {
	const { campaign, stepUps, note } = entry
	const planned = campaign.lines.filter((line) => line.quantity > 0)
	const selectors = planned.filter((line) => line.product.product_type !== "carat_pack")
	const packs = planned.filter((line) => line.product.product_type === "carat_pack")
	// A free selector alone costs nothing, and its "Free" already says so.
	const showSpend = showDollarTotals && campaign.usd > 0

	const title = <h3 className="font-display min-w-0 text-xl leading-tight font-bold text-gray-50">{campaign.event.name}</h3>
	const dates = campaign.isUndated ? "Dates unknown" : `${formatDate(purchaseStart(campaign))} to ${formatDate(campaign.event.end_date)}`

	// The words under a row of tiles, or beside a lone one.
	const words = (
		<>
			{packs.length > 0 && (
				<div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[16.5px] leading-tight font-semibold text-gray-100">
					{packs.map((line) => (
						<p key={line.product.id}>
							<span className="font-bold text-brand tabular-nums">{line.quantity}x</span> {line.product.name}
						</p>
					))}
				</div>
			)}

			{(campaign.paidCarats > 0 || showSpend) && (
				<div className="mt-2.5 flex items-baseline justify-between gap-4 text-[15.5px] text-gray-300">
					<p>
						{campaign.paidCarats > 0 && (
							<>
								Brings <Carats paid={campaign.paidCarats} free={campaign.freeCarats} />
							</>
						)}
					</p>
					{showSpend && <p className="font-bold text-gray-50 tabular-nums">{formatUsd(campaign.usd)}</p>}
				</div>
			)}

			{/* `wrap-anywhere`: a pasted link has no spaces to break at, and the
			    card's width is fixed. */}
			{note && <p className="mt-3 text-[15.5px] leading-[22px] whitespace-pre-line wrap-anywhere text-gray-200"><PlayerNote text={note} /></p>}
		</>
	)

	if (isCompact(entry)) {
		const [line] = selectors
		const pick = pickOf(line)
		return (
			<div className={`flex items-start gap-6 rounded-xl border border-edge bg-(--card-fill) px-5 ${pick?.portrait_layers ? "pt-7" : "pt-5"} pb-4 shadow-(--card-shadow)`}>
				{/* The larger space above is the room a layered uma's ears need (FramedUma). */}
				<SelectorTile line={line} pick={pick} />
				<div className="min-w-0 flex-1">
					{title}
					<p className="mt-1.5 text-[15.5px] text-gray-300 tabular-nums">{dates}</p>
					{words}
				</div>
			</div>
		)
	}

	return (
		<div className="rounded-xl border border-edge bg-(--card-fill) px-5 py-4 shadow-(--card-shadow)">
			<div className="flex items-baseline justify-between gap-4">
				{title}
				{/* `text-right`: the drawn text can come out a little narrower than the
				    box it was measured in, and this edge is the dollar total's too. */}
				<p className="shrink-0 text-right text-[15.5px] whitespace-nowrap text-gray-300 tabular-nums">{dates}</p>
			</div>

			{/* One row: the fullest set a campaign sells is two umas and three
			    support cards, 624px of the card's 638. The space above is also the
			    room a layered uma's ears need (FramedUma). */}
			{selectors.length > 0 && (
				<div className="mt-6 flex gap-5">
					{selectors.map((line) => (
						<SelectorTile key={line.product.id} line={line} pick={pickOf(line)} />
					))}
				</div>
			)}

			{stepUps.map(({ stepUp, picks }) => (
				<StepUpPicks key={stepUp.id} stepUp={stepUp} picks={picks} catalogue={catalogue} />
			))}

			{words}
		</div>
	)
}
