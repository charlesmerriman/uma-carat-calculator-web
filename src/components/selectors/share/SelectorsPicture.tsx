import type { PlannedCampaign, PlannedProduct, SelectorPlan } from "../../../hooks/useSelectorPlanner"
import type { EligibleCard } from "../../../hooks/useEligibleCardCatalogue"
import { useSelectorCards } from "../../../hooks/useSelectorCards"
import type { SelectorCards } from "../../../hooks/useSelectorCards"
import type { BannerSupport, BannerUma } from "../../../types"
import type { PortraitLayers } from "../../../types/portraitLayers"
import { formatDate } from "../../../utils/dateFormat"
import { formatUsd } from "../../../utils/formatCurrency"
import { Wordmark } from "../../Wordmark"
import { Avatar } from "../../account/Avatar"
import { SelectorTile, StepUpPicks } from "../SelectorTile"
import { pictureColumns } from "./selectorsPictureLayout"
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
 * round it, the price tag that names the ticket, the card's name. Under them
 * the ten cards picked for each step-up, then the packs as a line of text, and
 * the player's own note when they ask for it.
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
	/** What each campaign and the whole plan cost. The selectors' price tags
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
							<h2 className="font-display text-[2.625rem] leading-[1.1] font-bold tracking-tight text-gray-50">
								{ownerName ? `${ownerName}'s selectors and packs` : "My selectors and packs"}
							</h2>
							<p className="mt-2 text-[15px] text-gray-300">
								{campaigns.length} {campaigns.length === 1 ? "campaign" : "campaigns"}
								{firstStart && lastEnd && `, ${formatDate(firstStart)} to ${formatDate(lastEnd)}`}
							</p>
							{/* One campaign's own line already says all of this. */}
							{campaigns.length > 1 && (plan.totalPaidCarats > 0 || (showDollarTotals && plan.totalUsd > 0)) && (
								<p className="mt-1 text-[15px] text-gray-300">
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
					<Wordmark size="card" />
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

			{/* A div, not a <footer>: the ad network adds its privacy links to every
			    <footer> on the page, and they would be drawn into the picture. */}
			<div className="relative mt-8 flex items-center justify-between gap-4 border-t border-edge px-10 py-5 text-sm">
				<p className="text-gray-300">
					Plan yours at <span className="font-semibold text-brand">umacaratcalculator.com</span>
				</p>
				<p className="text-gray-400">As of {formatDate(now.toISOString())}</p>
			</div>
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
function CampaignEntry({ entry: { campaign, stepUps, note }, pickOf, catalogue, showDollarTotals }: {
	entry: PictureCampaign
	pickOf: (line: PlannedProduct) => EligibleCard | null
	catalogue: SelectorCards["catalogue"]
	showDollarTotals: boolean
}) {
	const planned = campaign.lines.filter((line) => line.quantity > 0)
	const selectors = planned.filter((line) => line.product.product_type !== "carat_pack")
	const packs = planned.filter((line) => line.product.product_type === "carat_pack")
	// A free selector alone costs nothing, and its FREE tag already says so.
	const showSpend = showDollarTotals && campaign.usd > 0

	return (
		<div className="rounded-xl border border-edge bg-(--card-fill) px-5 py-4 shadow-(--card-shadow)">
			<div className="flex items-baseline justify-between gap-4">
				<h3 className="font-display min-w-0 text-xl leading-tight font-bold text-gray-50">{campaign.event.name}</h3>
				<p className="shrink-0 text-sm text-gray-300 tabular-nums">
					{campaign.isUndated
						? "Dates unknown"
						: `${formatDate(purchaseStart(campaign))} to ${formatDate(campaign.event.end_date)}`}
				</p>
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

			{packs.length > 0 && (
				<div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[15px] leading-tight font-semibold text-gray-100">
					{packs.map((line) => (
						<p key={line.product.id}>
							<span className="font-bold text-brand tabular-nums">{line.quantity}x</span> {line.product.name}
						</p>
					))}
				</div>
			)}

			{(campaign.paidCarats > 0 || showSpend) && (
				<div className="mt-2.5 flex items-baseline justify-between gap-4 text-sm text-gray-300">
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
			{note && <p className="mt-3 text-sm leading-5 whitespace-pre-line wrap-anywhere text-gray-200">{note}</p>}
		</div>
	)
}
