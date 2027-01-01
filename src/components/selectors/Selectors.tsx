import { Fragment, useMemo, useRef, useState } from "react"
import { History } from "lucide-react"
import { useSearchParams } from "react-router-dom"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useSelectorPlanner } from "../../hooks/useSelectorPlanner"
import { FOCUS_TAILROOM, useFocusScroll } from "../../hooks/useFocusScroll"
import { useBackToTop } from "../../hooks/useBackToTop"
import {
	SELECTORS_CAMPAIGN_PARAM,
	parseCampaignFocus,
} from "../../utils/selectorsFocus"
import { campaignArtReader } from "../../utils/campaignArt"
import { parseApiDate } from "../../utils/dateFormat"
import { formatUsd } from "../../utils/formatCurrency"
import { useRollingFigures } from "../../motion/useRollingFigures"
import { Figure } from "../Figure"
import { ToggleSwitch } from "../ToggleSwitch"
import { FloatingBackToTop } from "../BackToTop"
import { EmptyBox } from "../EmptyBox"
import { TimelineMonthHeading } from "../timeline/TimelineCard"
import { CampaignCard } from "./CampaignCard"
import { ShareSelectorsButton } from "./share/ShareSelectorsButton"
import { pictureCampaigns } from "./share/selectorsPictureLayout"
import type { PastCampaign, PlannedCampaign, PlannedProduct } from "../../hooks/useSelectorPlanner"
import type { UserPlannedPurchase } from "../../types"
import { AD_PLACES_CLASS } from "../../services/adPlaces"

/** A stat tile in the summary strip. `note` is an optional second line. */
const Total = ({
	label,
	value,
	note,
}: {
	label: string
	value: string
	note?: string
}) => (
	<div className="num-tile">
		<span className="num-label">{label}</span>
		<span className="num-value [--roll-at:start]"><Figure>{value}</Figure></span>
		{note && <span className="truncate text-xs text-gray-400">{note}</span>}
	</div>
)

/** The ribbon a campaign sits under: the year its purchases open, as its dates say it. */
const yearOf = ({ event }: PlannedCampaign | PastCampaign): string => {
	const opens = event.main_start_date ?? event.start_date
	const year = opens && parseApiDate(opens)?.getFullYear()
	return year ? String(year) : "Dates Unknown"
}

export const Selectors = () => {
	const {
		userStatsData,
		anniversaryEventData,
		userPlannedPurchaseData,
		setUserPlannedPurchaseData,
		userCampaignNoteData,
		setUserCampaignNoteData,
		setUserStatsData,
		umaBannerData,
		supportBannerData,
		stepUpBannerData,
		userStepUpSelectionData,
		setUserStepUpSelectionData,
		plans,
		activePlanId,
	} = useCalculatorData()

	// No plan switcher renders on this page, so when the open plan reads its
	// own purchases (separate resources on) the page has to say so, or a person
	// with two plans cannot tell whose purchases they are looking at. A guest
	// has no plans and a plan on the account's purchases needs no note.
	const openPlan = plans.find((candidate) => candidate.id === activePlanId)
	const purchasesBelongToPlan =
		openPlan !== undefined && openPlan.income_profile_id != null

	const plan = useSelectorPlanner(
		anniversaryEventData,
		userPlannedPurchaseData,
		userStatsData
	)

	// What "Share picture" would draw; with nothing in it there is no button.
	const noteOf = new Map(userCampaignNoteData?.map((row) => [row.anniversary_event, row.note]))
	const toShare = pictureCampaigns(plan.campaigns, stepUpBannerData, userStepUpSelectionData, noteOf)

	const artOf = useMemo(() => campaignArtReader(umaBannerData, supportBannerData), [umaBannerData, supportBannerData])

	const { topRef, isAwayFromTop, scrollToTop } = useBackToTop()
	// What a pack or a ticket adds to, on its own campaign and at the top of the page.
	const pageRef = useRef<HTMLDivElement>(null)
	useRollingFigures(pageRef)

	// The campaign a timeline strip's "Plan purchases" link named, if any.
	const [searchParams] = useSearchParams()
	const focusCampaignId = parseCampaignFocus(searchParams.get(SELECTORS_CAMPAIGN_PARAM))
	const focusCardRef = useRef<HTMLElement | null>(null)

	// Upcoming or ended campaigns, as on the Timeline: the reader's own choice,
	// else the list holding the campaign a link named (one followed from the
	// Timeline's past events names an ended one), else the upcoming ones. Null
	// until they choose, so the link decides without an effect.
	const [showPastOverride, setShowPastOverride] = useState<boolean | null>(null)
	const focusHasEnded = plan.pastCampaigns.some((campaign) => campaign.event.id === focusCampaignId)
	// With nothing past there is no button to come back with.
	const showPast = plan.pastCampaigns.length > 0 && (showPastOverride ?? focusHasEnded)
	const shown = showPast ? plan.pastCampaigns : plan.campaigns

	// Where the target ended up, or -1 for a campaign that doesn't exist, which
	// degrades to the ordinary page. Only until the reader switches lists: coming
	// back to the target's list is not following the link again.
	const focusIndex =
		focusCampaignId === null || showPastOverride !== null
			? -1
			: shown.findIndex((campaign) => campaign.event.id === focusCampaignId)

	// Keyed on the resolved index, not the raw id: the campaigns arrive after
	// mount, so the id is known one commit before the card it names exists.
	useFocusScroll(focusCardRef, focusIndex >= 0 ? focusIndex : null)

	// Nothing below the last card to scroll against — see FOCUS_TAILROOM. Every
	// campaign renders at once here, so unlike the Timeline there are no further
	// rows to reveal instead.
	const focusNeedsTailroom = focusIndex >= 0 && focusIndex === shown.length - 1

	if (!userStatsData) return null

	/**
	 * Upsert one product's planned quantity.
	 *
	 * Quantity 0 removes the row rather than storing a zero: the PATCH deletes
	 * anything absent from the payload, so an explicit zero would be a row that
	 * means nothing and still round-trips through the database.
	 */
	const handleQuantityChange = (line: PlannedProduct, rawQuantity: number): void => {
		const quantity = Math.max(
			0,
			Math.min(Math.floor(rawQuantity) || 0, line.product.max_quantity)
		)

		setUserPlannedPurchaseData((previous) => {
			const withoutThis = previous.filter(
				(purchase) => purchase.product !== line.product.id
			)
			if (quantity === 0) return withoutThis

			const existing = previous.find(
				(purchase) => purchase.product === line.product.id
			)
			if (existing) {
				return [...withoutThis, { ...existing, quantity }]
			}
			// New local row. tempId mirrors the planned-banner convention: high
			// enough not to collide with a server id it will be swapped for on save.
			const nextTempId =
				Math.max(0, ...previous.map((p) => p.tempId ?? p.id ?? 0)) + 1
			return [
				...withoutThis,
				{
					tempId: nextTempId,
					product: line.product.id,
					quantity,
					target_uma: null,
					target_support: null,
				} satisfies UserPlannedPurchase,
			]
		})
	}

	const handleTargetChange = (
		line: PlannedProduct,
		target: { uma: number | null; support: number | null }
	): void => {
		setUserPlannedPurchaseData((previous) =>
			previous.map((purchase) =>
				purchase.product === line.product.id
					? { ...purchase, target_uma: target.uma, target_support: target.support }
					: purchase
			)
		)
	}

	/**
	 * Write, replace or (with "") remove one campaign's note. Every other note in
	 * the list is kept, the campaigns' in the other list included: the
	 * save sends the whole list, and one left out is deleted on the server.
	 */
	const handleNoteChange = (campaignId: number, note: string): void => {
		setUserCampaignNoteData((previous) => {
			if (!previous) return previous
			const others = previous.filter((row) => row.anniversary_event !== campaignId)
			return note ? [...others, { anniversary_event: campaignId, note }] : others
		})
	}

	const setStat = (key: "include_purchases_in_projection" | "webstore_bonus") =>
		(checked: boolean): void => {
			setUserStatsData((previous) =>
				previous ? { ...previous, [key]: checked } : previous
			)
		}

	return (
		<div ref={pageRef} className="mx-auto my-3 flex w-[calc(100%-1rem)] max-w-page-wide flex-col gap-4 sm:w-[calc(100%-2rem)]">
			{/* Scroll anchor for "back to top" — zero-height, so it costs no layout.
			    First child, above the header, so returning to it returns to the top
			    of the page. */}
			<div ref={topRef} aria-hidden="true" />
			{/* The screen's own bar names the page, so the name is for a screen reader. */}
			<h1 className="sr-only">Selectors &amp; Purchases</h1>

			<div className="sel-top">
				<div className="sel-totals">
					<Total label="Total Spend" value={formatUsd(plan.totalUsd)} />
					<Total
						label="Paid Carats"
						value={plan.totalPaidCarats.toLocaleString()}
						// The webstore bonus is free currency, so it is called out
						// separately rather than swelling the paid figure — paid is the
						// balance that funds step-ups and discounted pulls.
						note={
							plan.totalFreeCarats > 0
								? `+ ${plan.totalFreeCarats.toLocaleString()} free from webstore`
								: undefined
						}
					/>
					<Total label="Uma Selectors" value={String(plan.umaSelectors)} />
					<Total label="Support Selectors" value={String(plan.supportSelectors)} />
				</div>
				<div className="sel-switches">
					<label>
						<ToggleSwitch
							checked={userStatsData.include_purchases_in_projection}
							onChange={setStat("include_purchases_in_projection")}
							ariaLabel="Include purchases in the calculator projection"
						/>
						Include these purchases in the calculator
					</label>
					<label>
						<ToggleSwitch
							checked={userStatsData.webstore_bonus}
							onChange={setStat("webstore_bonus")}
							ariaLabel="Apply the webstore bonus to carat packs"
						/>
						Buying through the webstore
					</label>
				</div>
			</div>

			{purchasesBelongToPlan && (
				<p className="text-sm text-gray-300">
					These purchases belong to {openPlan.name}, which uses separate
					resources. Your other plans don't see them.
				</p>
			)}

			{(plan.pastCampaigns.length > 0 || toShare.length > 0) && (
				<div className="flex flex-wrap items-center gap-2">
					{plan.pastCampaigns.length > 0 && (
						<button type="button" className="btn" onClick={() => setShowPastOverride(!showPast)}>
							<History className="text-brand" aria-hidden="true" />
							{showPast ? "Show current/future selectors" : "Show past selectors"}
						</button>
					)}
					{toShare.length > 0 && (
						<div className="ml-auto">
							<ShareSelectorsButton
								plan={plan}
								campaigns={toShare}
								umaBannerData={umaBannerData}
								supportBannerData={supportBannerData}
								planName={purchasesBelongToPlan ? openPlan.name : null}
							/>
						</div>
					)}
				</div>
			)}

			{shown.length === 0 ? (
				<EmptyBox>{plan.pastCampaigns.length > 0 ? "No upcoming campaigns." : "No campaigns have been added yet."}</EmptyBox>
			) : (
				<div className="sel-list">
					{/* Raptive's ad places: this box's class text is on file with them. */}
					<div className={AD_PLACES_CLASS.selectors}>
						{shown.map((campaign, index) => (
							<Fragment key={campaign.event.id}>
								{(index === 0 || yearOf(shown[index - 1]) !== yearOf(campaign)) && (
									<TimelineMonthHeading label={yearOf(campaign)} />
								)}
								<CampaignCard
									campaign={campaign}
									art={artOf(campaign.event)}
									focusRef={index === focusIndex ? focusCardRef : undefined}
									// The first campaign and a deep link's start open at
									// every width; see CampaignCard for the rest.
									defaultOpen={index === 0 || index === focusIndex}
									umaBannerData={umaBannerData}
									supportBannerData={supportBannerData}
									stepUpBannerData={stepUpBannerData}
									stepUpSelections={userStepUpSelectionData}
									onQuantityChange={handleQuantityChange}
									onTargetChange={handleTargetChange}
									onStepUpSelectionChange={setUserStepUpSelectionData}
									note={noteOf.get(campaign.event.id) ?? ""}
									onNoteChange={userCampaignNoteData ? (note) => handleNoteChange(campaign.event.id, note) : null}
								/>
							</Fragment>
						))}
					</div>
				</div>
			)}

			{/* Room to scroll the last card to the top. aria-hidden: nothing to read. */}
			{focusNeedsTailroom && <div aria-hidden="true" className={FOCUS_TAILROOM} />}

			<FloatingBackToTop onClick={scrollToTop} visible={isAwayFromTop} column="96rem" />
		</div>
	)
}
