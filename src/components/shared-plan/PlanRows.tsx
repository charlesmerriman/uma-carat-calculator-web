/**
 * A plan's banner rows, as the share card (SharedPlanLanding) and an opened
 * Community plans post (community-plans/PlanPostBody) both draw them: art,
 * name, kind, end date, the plan's pulls and "Your max", the projection run
 * on THESE rows with the VIEWER'S own resources. One component, so the two
 * pages can never show the same plan two ways.
 *
 * The calculator's scenario bands sit between the rows here too, built by the
 * same `buildPlannerRows`, so a reader sees which scenario each banner falls in
 * exactly as the plan's owner did. A post that shares its author's selectors
 * and packs draws them there too, under their campaign's own line.
 *
 * Also MakeRoom: what both pages' copy forms show when the account has no
 * room for another plan.
 */

import { Fragment, useMemo, useState } from "react"
import type { ReactNode } from "react"
import { useCalculatorData } from "../../services/CalculatorContext"
import { guestPlanToState } from "../../services/guestPlanStore"
import type { PlannedBannerPayload } from "../../services/calculatorFetchCalls"
import type { Plan, UserPlannedBanner } from "../../types"
import type { BannerResources, PullSources } from "../../hooks/bannerResources"
import { plannedBannerTarget, plannedCountDate, plannedPulls, plannedSteps } from "../../utils/bannerHelpers"
import type { PlannedBannerTarget } from "../../utils/bannerHelpers"
import { bannerRowFigures } from "../../utils/bannerRowFigures"
import { formatDate } from "../../utils/dateFormat"
import { BannerTypeIcon } from "../carat-calculator/BannerTypeBadge"
import { FramedUma } from "../FramedUma"
import { useBannerProjection } from "../../hooks/useBannerResources"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useSelectorCards } from "../../hooks/useSelectorCards"
import { FramedCard } from "../FramedCard"
import { cardFrameArt } from "../../utils/cardFrame"
import { EncyclopediaArt } from "../EncyclopediaLinks"
import { buildPlannerRows, SCENARIO_BANDS_ONLY } from "../../utils/plannerSections"
import { PlannerSectionBand } from "../carat-calculator/PlannerSectionBand"
import { deleteForRoom, type PlansFull } from "../../utils/planLimit"
import { umaPageId } from "../../utils/encyclopediaRoutes"
import { paidCountText, paidKind, paidName } from "../../utils/paidBanner"
import type { PostedCampaign } from "../../utils/postedCampaigns"
import { PostedCampaignBand, PostedCampaignContents } from "./PostedCampaign"
import { NoteMentions, PlayerNote } from "../notes/PlayerNote"
import { PlansFullText } from "./PlansFullText"

const NO_CAMPAIGNS: ReadonlyMap<number, PostedCampaign> = new Map()

const targetLabel = (target: Exclude<PlannedBannerTarget, { type: "Empty" }>): string =>
	target.type === "StepUp" ? paidName(target.banner) : target.type === "Uma" ? "Uma Banner" : "Support Banner"

/**
 * Art, name, then the two figures at the right edge, lined up with PlanRows'
 * header row. The figures get their column once the LIST is wide enough for it:
 * the list's own width, not the window's (`@container` in PlanRows). By window
 * width, a page zoomed to 250% kept every column and left the note 54px.
 */
const ROW_GRID = "grid grid-cols-[6.25rem_minmax(0,1fr)] gap-x-3 @xl:grid-cols-[6.25rem_minmax(0,1fr)_11.75rem]"
const FIGURES_GRID = "grid grid-cols-2 gap-x-3 text-right"

/** One banner of the plan as the card shows it: art, name, kind and end date.
 * The date is the catalogue's, so it says when the banner closes, which is
 * what a reader weighs a plan by. */
const BannerLine = ({ target, planned, max, note, counted, countDate, action, linkArt }: {
	target: Exclude<PlannedBannerTarget, { type: "Empty" }>
	/** Each uma and card links to its Encyclopedia page (PlanRows' `linkArt`). */
	linkArt: boolean
	/** "120", "12 steps", "3 scouts" or a Stamp Banner's "130 pulls"; null on an API older than the table. */
	planned: string | null
	max: string | null
	note: string | undefined
	/** False on a row the owner left out of the projection. */
	counted: boolean
	/** The date `max` is worked out for, when it isn't the banner's end. */
	countDate: Date | null
	/** The row's own control, under its figures; null when this row has none. */
	action?: ReactNode
}) => {
	const oshiIds = useOshiIds()
	// Beside a long note the art and the figures stay at the top, by the name.
	const beside = note ? "@5xl:row-span-2 @5xl:self-start" : ""
	// The same two thumbnails a planner row shows. A step-up features no cards,
	// so it shows its campaign art when there is some, else its kind's glyph.
	return (
		<li data-stages="" className={`${ROW_GRID} items-center rounded-lg border border-gray-700 bg-gray-900/60 px-3 py-2`}>
			{/* Fixed width, sized for two 48px tiles (the phone card's height), so
			    the names line up whether a row has one card or two. Uma art is
			    square and support art portrait; neither may overflow into the name. */}
			<div className={`flex h-12 items-center justify-center gap-1 ${beside}`}>
				{target.type === "StepUp" ? (
					target.banner.image ? (
						<span data-stage-art="" className="h-full"><img src={target.banner.image} alt="" className="h-full w-auto object-contain" /></span>
					) : (
						<span data-stage-art=""><BannerTypeIcon type="StepUp" paid={paidKind(target.banner)} className="h-6 w-6 text-step-up" /></span>
					)
				) : target.type === "Uma" ? (
					target.banner.umas.slice(0, 2).map((uma) => {
						const art = <FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} small={uma.portrait_layers_small} sizes={48} alt={uma.name} oshi={oshiIds.has(uma.id)} className="h-full" />
						// The link box is the art's full height (block h-full), or
						// the art's own h-full would have nothing to measure against.
						return linkArt ? (
							<EncyclopediaArt key={uma.id} kind="uma" id={uma.id} gameId={umaPageId(uma)} name={uma.name} className="block h-full">
								{art}
							</EncyclopediaArt>
						) : (
							<Fragment key={uma.id}>{art}</Fragment>
						)
					})
				) : (
					target.banner.support_cards.slice(0, 2).map((card) => {
						const art = <FramedCard card={cardFrameArt(card)} alt={card.name} className="h-full" />
						return linkArt ? (
							<EncyclopediaArt key={card.id} kind="card" id={card.id} gameId={card.game_id} name={card.name} className="block h-full">
								{art}
							</EncyclopediaArt>
						) : (
							<Fragment key={card.id}>{art}</Fragment>
						)
					})
				)}
			</div>
			<div className="min-w-0">
				<p className="text-lg leading-snug font-semibold wrap-anywhere text-gray-100 @xl:truncate" title={target.banner.name}>{target.banner.name}</p>
				<p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-sm text-gray-400">
					<BannerTypeIcon type={target.type} paid={target.type === "StepUp" ? paidKind(target.banner) : undefined} className="h-3.5 w-3.5" />
					<span>{targetLabel(target)}</span>
					<span className="text-gray-500">· ends {formatDate(target.timeline.end_date)}</span>
					{countDate && <span className="text-gray-500">· counted to {formatDate(countDate.toISOString())}</span>}
					{!counted && <span className="text-gray-500">· not counted in the plan</span>}
				</p>
				{planned !== null && (
					<p className="mt-0.5 text-sm text-gray-300 @xl:hidden">
						{target.type === "StepUp" ? planned : `${planned} pulls`} · your max {max}
					</p>
				)}
			</div>
			{/* The row's control sits under its figures, not in a column of its own:
			    that column took its width from every note (the team, 2026-12-30).
			    On a narrow list the figures are the line above, and it is under them. */}
			<div className={`${FIGURES_GRID} col-start-2 @xl:col-start-3 ${beside}`}>
				{planned !== null && (
					<>
						<span className="hidden text-lg leading-snug font-semibold text-gray-100 @xl:block">{planned}</span>
						<span className="hidden text-lg leading-snug text-gray-300 @xl:block">{max}</span>
					</>
				)}
				{action && <div className="col-span-2 mt-1.5 flex @xl:justify-end">{action}</div>}
			</div>
			{/* As big as the PvP guide's words or bigger, and no cap on the line:
			    these are read off a video (the team, 2026-12-30). Under the whole
			    row until the name's column is wide enough to read in. */}
			{note && (
				<p className="col-span-full mt-2 whitespace-pre-line wrap-anywhere text-base leading-relaxed text-gray-200 @5xl:col-span-1 @5xl:col-start-2 @5xl:mt-1">
					<PlayerNote text={note} />
				</p>
			)}
		</li>
	)
}

/** What the row's Max Pulls box would say: "Passed" for a banner that has ended, as the planner does. */
const maxText = (row: UserPlannedBanner, resources: BannerResources | undefined, pullSources: PullSources, isStepUp: boolean, now: Date): string => {
	if (!resources) return "–"
	const { maxPossiblePulls, maxPossibleSteps } = bannerRowFigures(row, resources, pullSources, isStepUp, now)
	return (isStepUp ? maxPossibleSteps : maxPossiblePulls).toLocaleString()
}

/**
 * The plan's banners. Its own component so the projection's hook runs only
 * once the rows have arrived. The rows are rebuilt against the catalogue the
 * way a guest copy is, so a banner that has left it drops off here too.
 *
 * `action`, when given, draws one control per row under its figures
 * (Community plans' "Add to my plan"); the share card passes none.
 *
 * `linkArt` makes each row's umas and cards links to their Encyclopedia
 * pages (EncyclopediaArt). The Pull Plan Library passes it (the team,
 * 2026-12-04); the share card doesn't, though it could with this one prop.
 *
 * `campaigns` are a post's selectors and packs by campaign (postedCampaigns).
 * Each gets a line at its own date with them under it.
 */
export const PlanRows = ({ rows: payload, action, linkArt = false, campaigns = NO_CAMPAIGNS }: {
	/** The share link's row shape: catalogue ids, counts, choices, `note` when shared. */
	rows: PlannedBannerPayload[]
	action?: (row: UserPlannedBanner, target: Exclude<PlannedBannerTarget, { type: "Empty" }>) => ReactNode
	linkArt?: boolean
	campaigns?: ReadonlyMap<number, PostedCampaign>
}) => {
	const {
		umaBannerData,
		supportBannerData,
		stepUpBannerData,
		hiddenStepUpBannerData,
		anniversaryEventData,
		scenarioData,
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		userPlannedPurchaseData,
		userStepUpSelectionData,
		// The viewer's own ledger, as the calculator projects it: their skips and
		// what they logged in CM Runs. So "Your max" is what the row would say
		// once copied. Nothing of the author's is in it, or in the payload.
		incomeLedger,
		careerPeriods,
		calculationConstants
	} = useCalculatorData()
	const hasCounts = payload.every((row) => typeof row.number_of_pulls === "number")
	const rows = useMemo(
		() =>
			guestPlanToState(
				{
					version: 1,
					savedAt: 0,
					stats: null,
					banners: payload.map((row) => ({ ...row, number_of_pulls: row.number_of_pulls ?? 0, reserved_copies: row.reserved_copies ?? 0 })),
					purchases: [],
					stepUpSelections: [],
					campaignNotes: []
				},
				{
					banner_uma_data: umaBannerData,
					banner_support_data: supportBannerData,
					banner_step_up_data: stepUpBannerData,
					banner_step_up_hidden_data: hiddenStepUpBannerData,
					club_rank_data: [],
					team_trials_rank_data: [],
					champions_meeting_rank_data: [],
					league_of_heroes_rank_data: []
				}
			).banners,
		[payload, umaBannerData, supportBannerData, stepUpBannerData, hiddenStepUpBannerData]
	)
	const { rows: resources, pullSources, now } = useBannerProjection({
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		userPlannedBannerData: rows,
		anniversaryEventData,
		userPlannedPurchaseData,
		incomeLedger,
		careerPeriods,
		constants: calculationConstants,
		umaBannerData,
		supportBannerData,
		userStepUpSelectionData
	})

	// The rows with the scenario bands between them, as the calculator draws its
	// sheet. The rows arrive in the planner's order: a post's snapshot and a
	// share summary are both built through the API's planned_banners_in_order
	// (start date, then kind), the order the builder places bands against. They
	// are not re-sorted here, since the projection above walks them in that
	// same order. A banner row keeps its ORIGINAL index, and
	// `resources` is read by that index, never by its place in this list.
	const plannerRows = useMemo(
		() => buildPlannerRows(rows, scenarioData, anniversaryEventData, SCENARIO_BANDS_ONLY, new Set(campaigns.keys())),
		[rows, scenarioData, anniversaryEventData, campaigns]
	)

	const selectorCards = useSelectorCards(umaBannerData, supportBannerData)
	// Every note on show, so the names they mention are looked up once.
	const noteTexts = [...rows.map((row) => row.note ?? ""), ...[...campaigns.values()].map((campaign) => campaign.note)]

	if (plannerRows.length === 0) return <p className="mt-4 text-sm text-gray-400">This plan has no banners in it yet.</p>
	return (
		<NoteMentions texts={noteTexts}>
			<div className="@container">
			{hasCounts && rows.length > 0 && (
				<>
					<p className="mt-2 text-sm text-gray-400">Your max is what your own resources would cover on each banner if you copied this plan.</p>
					<div className={`${ROW_GRID} col-name mt-3 px-3 @max-xl:hidden`} aria-hidden="true">
						<div className={`${FIGURES_GRID} col-start-3`}>
							<span>Pulls</span>
							<span>Your max</span>
						</div>
					</div>
				</>
			)}
			<ul className="mt-1.5 flex flex-col gap-1.5">
				{plannerRows.map((plannerRow) => {
					if (plannerRow.kind === "band") {
						// The builder ends a band at a campaign that has something, so
						// it is the last marker, and there is at most one.
						const last = plannerRow.markers[plannerRow.markers.length - 1]
						const campaign = last.kind === "anniversary" ? campaigns.get(last.sourceId) : undefined
						if (campaign) {
							return (
								<li key={plannerRow.key}>
									<PostedCampaignBand markers={plannerRow.markers} />
									<PostedCampaignContents campaign={campaign} cards={selectorCards} />
								</li>
							)
						}
						// The band's own wrapper carries role="presentation"; the <li>
						// only keeps the list's markup valid.
						return (
							<li key={plannerRow.key}>
								<PlannerSectionBand markers={plannerRow.markers} />
							</li>
						)
					}
					const { banner: row, index } = plannerRow
					const target = plannedBannerTarget(row)
					if (target.type === "Empty") return null
					const isStepUp = target.type === "StepUp"
					const steps = plannedSteps(row)
					return (
						<BannerLine
							key={row.tempId}
							target={target}
							planned={hasCounts ? (isStepUp ? paidCountText(steps, row.banner_step_up) : plannedPulls(row).toLocaleString()) : null}
							max={maxText(row, resources[index], pullSources, isStepUp, now)}
							note={row.note}
							counted={!row.excluded_from_projection}
							countDate={plannedCountDate(row)}
							action={action?.(row, target)}
							linkArt={linkArt}
						/>
					)
				})}
			</ul>
			</div>
		</NoteMentions>
	)
}

/**
 * With no room for a copy, the plans themselves with a delete on each, so making
 * some doesn't mean leaving the link (and finding it again). A delete
 * can't be undone, so each asks once. Buttons are type="button": this sits
 * inside the copy form.
 */
export const MakeRoom = ({ plans, full, disabled, onDelete }: { plans: Plan[]; full: PlansFull; disabled: boolean; onDelete: (planId: number) => void }) => {
	const [confirmingId, setConfirmingId] = useState<number | null>(null)
	return (
		<div className="mt-3">
			<p className="text-sm text-gray-400">
				<PlansFullText full={full} />
			</p>
			<p className="mt-1 text-sm text-gray-400">{deleteForRoom(full)} to make room.</p>
			<ul className="mt-2 flex max-h-[18.75rem] flex-col gap-1.5 overflow-y-auto overscroll-contain" aria-label="Your plans">
				{plans.map((plan) => (
					<li key={plan.id} className="flex items-center justify-between gap-3 rounded-md border border-gray-700 bg-gray-900/60 px-3 py-1.5">
						<span className="min-w-0 truncate text-sm text-gray-100">{plan.name}</span>
						{confirmingId === plan.id ? (
							<span className="flex shrink-0 items-center gap-2">
								<span className="text-xs text-gray-400">Delete for good?</span>
								<button type="button" disabled={disabled} onClick={() => onDelete(plan.id)} className="btn btn-danger btn-sm">
									Yes, delete
								</button>
								<button type="button" onClick={() => setConfirmingId(null)} className="btn btn-sm">
									Keep
								</button>
							</span>
						) : (
							<button
								type="button"
								aria-label={`Delete ${plan.name}`}
								disabled={disabled}
								onClick={() => setConfirmingId(plan.id)}
								className="btn btn-sm"
							>
								Delete
							</button>
						)}
					</li>
				))}
			</ul>
		</div>
	)
}
