import { useMemo } from "react"
import type { PlannedCampaign, PlannedProduct, SelectorPlan } from "../../../hooks/useSelectorPlanner"
import { buildEligibleCardCatalogue } from "../../../hooks/useEligibleCardCatalogue"
import type { CardPool, EligibleCard } from "../../../hooks/useEligibleCardCatalogue"
import { useOshiIds } from "../../../hooks/useOshiIds"
import type { BannerSupport, BannerUma } from "../../../types"
import type { PortraitLayers } from "../../../types/portraitLayers"
import { formatDate } from "../../../utils/dateFormat"
import { formatTicketPrice, formatUsd } from "../../../utils/formatCurrency"
import { isCardEligible } from "../../../utils/selectorTickets"
import { FramedCard } from "../../FramedCard"
import { FramedUma } from "../../FramedUma"
import { Wordmark } from "../../Wordmark"
import { Avatar } from "../../account/Avatar"
import { campaignsWithPurchases, pictureColumns } from "./selectorsPictureLayout"

/**
 * The player's planned selectors and packs as a picture, one card per campaign
 * in date order.
 *
 * The pull plan's poster (PlanPicture) is its sibling: the same 960px frame
 * (1,880px in two columns), theme tokens, page glow, headline tiles and last
 * row, so the two look like a pair in a chat.
 *
 * A campaign's selectors are the page's own tiles (SelectorTargetPicker) on one
 * row: the art, the price tag that names the ticket, the card's name. Packs are
 * a line of text under them.
 *
 * Its totals are `useSelectorPlanner`'s own, never added up again here, so the
 * picture and the page can't disagree.
 */
export function SelectorsPicture({ plan, umaBannerData, supportBannerData, ownerName, ownerPicture, ownerPictureLayers = null, showDollarTotals, now }: {
	plan: SelectorPlan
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
	const campaigns = campaignsWithPurchases(plan.campaigns)
	const columns = pictureColumns(campaigns)
	const twoColumns = columns.length > 1

	// Every card a selector could ever take, once per pool; each selector then
	// applies its own cutoff (`pickOf`). The page's tile reads the same list, so a
	// pick its cutoff no longer covers is empty in both places.
	const catalogue = useMemo(() => {
		const byId = (pool: CardPool) =>
			new Map(
				buildEligibleCardCatalogue({ pool, jpCutoffDate: null, umaBannerData, supportBannerData }).map((card) => [card.value, card])
			)
		return { uma: byId("uma"), support: byId("support") }
	}, [umaBannerData, supportBannerData])

	const pickOf = ({ product, purchase }: PlannedProduct): EligibleCard | null => {
		const card =
			product.product_type === "uma_selector"
				? catalogue.uma.get(purchase?.target_uma ?? -1)
				: catalogue.support.get(purchase?.target_support ?? -1)
		return card && isCardEligible(card.firstJpDate, product.jp_cutoff_date) ? card : null
	}

	// The dates covered. An undated campaign has none to add.
	const dated = campaigns.filter((campaign) => !campaign.isUndated)
	const starts = dated.flatMap((campaign) => purchaseStart(campaign) ?? [])
	const ends = dated.flatMap((campaign) => campaign.event.end_date ?? [])
	const firstStart = starts.length ? starts.reduce((first, date) => (Date.parse(date) < Date.parse(first) ? date : first)) : null
	const lastEnd = ends.length ? ends.reduce((last, date) => (Date.parse(date) > Date.parse(last) ? date : last)) : null

	return (
		<div
			data-layout={twoColumns ? "columns" : "poster"}
			className={`share-picture relative ${twoColumns ? "w-[1880px]" : "w-[960px]"} overflow-hidden text-gray-100`}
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
						</div>
					</div>
					<Wordmark size="card" />
				</div>

				{/* A figure of zero gets no tile: a player with only packs has no
				    selectors to count. */}
				<div className="mt-7 flex gap-3">
					{plan.umaSelectors > 0 && <Tile label="Uma selectors" value={plan.umaSelectors.toLocaleString()} />}
					{plan.supportSelectors > 0 && <Tile label="SSR selectors" value={plan.supportSelectors.toLocaleString()} />}
					{plan.totalPaidCarats > 0 && (
						<Tile
							label="Paid carats"
							value={plan.totalPaidCarats.toLocaleString()}
							note={plan.totalFreeCarats > 0 ? `+ ${plan.totalFreeCarats.toLocaleString()} free from webstore` : undefined}
						/>
					)}
					{showDollarTotals && <Tile label="Total spend" value={formatUsd(plan.totalUsd)} />}
				</div>
			</header>

			<div className={`relative px-10 ${twoColumns ? "grid grid-cols-2 items-start gap-x-10" : ""}`}>
				{columns.map((column, at) => (
					<div key={at} className="flex flex-col gap-3.5">
						{column.map((campaign) => (
							<CampaignEntry key={campaign.event.id} campaign={campaign} pickOf={pickOf} showDollarTotals={showDollarTotals} />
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

/** One of the header's headline figures. */
function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
	return (
		<div className="min-w-0 flex-1 rounded-xl border border-edge bg-(--card-fill) px-4 py-3">
			<p className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">{label}</p>
			<p className="font-display mt-1.5 text-[1.75rem] leading-none font-bold text-gray-50 tabular-nums">{value}</p>
			{note && <p className="mt-1.5 text-xs text-gray-300">{note}</p>}
		</div>
	)
}

/** One campaign. Its parts' heights are added up in selectorsPictureLayout. */
function CampaignEntry({ campaign, pickOf, showDollarTotals }: {
	campaign: PlannedCampaign
	pickOf: (line: PlannedProduct) => EligibleCard | null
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
			    support cards, 668px of the card's 838. The space above is also the
			    room a layered uma's ears need (FramedUma). */}
			{selectors.length > 0 && (
				<div className="mt-4 flex gap-3.5">
					{selectors.map((line) => (
						<SelectorTile key={line.product.id} line={line} pick={pickOf(line)} />
					))}
				</div>
			)}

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
								Brings <span className="font-bold text-gray-50">{campaign.paidCarats.toLocaleString()}</span> paid carats
								{campaign.freeCarats > 0 && ` + ${campaign.freeCarats.toLocaleString()} free`}
							</>
						)}
					</p>
					{showSpend && <p className="font-bold text-gray-50 tabular-nums">{formatUsd(campaign.usd)}</p>}
				</div>
			)}
		</div>
	)
}

/** One selector, the way its tile on the page draws it (SelectorTargetPicker),
 *  an eighth larger, with its name on up to two lines. */
function SelectorTile({ line, pick }: { line: PlannedProduct; pick: EligibleCard | null }) {
	const oshiIds = useOshiIds()
	const isUma = line.product.product_type === "uma_selector"

	return (
		<div className={`${isUma ? "w-36" : "w-27"} shrink-0`}>
			<div
				// An uma is not clipped: her ears reach past the box.
				className={`relative flex h-36 items-center justify-center rounded-md border-2 bg-gray-900/40 ${
					pick ? "border-gray-600" : "border-dashed border-gray-500"
				} ${pick?.portrait ? "" : "overflow-hidden"}`}
			>
				{pick?.portrait ? (
					<FramedUma src={pick.portrait} layers={pick.portrait_layers} oshi={oshiIds.has(pick.value)} className="h-32" />
				) : (
					pick?.frame && <FramedCard card={pick.frame} className="h-full" />
				)}
				<span className="absolute top-0 left-0 z-10 rounded-tl-[4px] rounded-br-md bg-gray-950/85 px-2 py-0.5 text-xs font-bold tracking-wide text-gray-100 uppercase">
					{formatTicketPrice(line.product.usd_cost)}
				</span>
			</div>
			{/* A little wider than the tile: "Matikanetannhauser" is one word, and
			    longer than a support card is wide. */}
			<p className="-mx-1.5 mt-1.5 line-clamp-2 text-center text-balance wrap-break-word text-xs leading-tight font-semibold text-gray-100">{pick?.label ?? "Not picked yet"}</p>
		</div>
	)
}
