import type React from "react"
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowRight } from "lucide-react"
import { toast } from "sonner"
import { OguriLoading } from "../OguriLoading"
import { useCalculatorData } from "../../services/CalculatorContext"
import { EmptyBox } from "../EmptyBox"
import { BannerRow } from "./BannerRow"
import { IncomeForm } from "./IncomeForm"
import { StagedBannerRow } from "./StagedBannerRow"
import { BannerTypeIcon } from "./BannerTypeBadge"
import { ReservedColumnIcons, RESERVED_COLUMN_TITLE } from "./ReservedColumnIcons"
import { PlannerSectionBand } from "./PlannerSectionBand"
import { LegendLine, LegendLinesSwitch, LegendMore } from "./LegendLine"
import { buildPlannerRows, SCENARIO_BANDS_ONLY } from "../../utils/plannerSections"
import { hasPlansBar } from "../../utils/plansBar"
import { balanceDate } from "../../utils/projectionAnchor"
import { PlanSwitcher } from "./PlanSwitcher"
import { SharePlanButton } from "./share/SharePlanButton"
import { SimulatePlanButton } from "./plan-run/SimulatePlanButton"
import { CaratForecastChart } from "./CaratForecastChart"
import { useForecastPosition } from "../../hooks/useForecastPosition"
import { useLegendLines } from "../../hooks/useLegendLines"
import { EMPTY_BANNER_RESOURCES } from "../../hooks/bannerResources"
import { useBannerProjection } from "../../hooks/useBannerResources"
import { useOwnedCopies } from "../../hooks/useOwnedCopies"
import { useSheetLayouts } from "../../hooks/useSheetLayouts"
import { usePlanRipple } from "./usePlanRipple"
import { BeforeChange } from "../../motion/BeforeChange"
import { useMotionCode } from "../../motion/play"
import { loadRowsMove, opensCopied } from "./plannerMotion"
import { useAdminView } from "../../services/adminModeStore"
import { TraceBridge } from "./TraceBridge"
import { BREAKDOWN_SHEET_BELOW, RowBreakdown } from "./RowBreakdown"
import { openAdminEditor } from "../admin/adminSelection"
import {
	nextTempId,
	plannedBannerKey,
	plannedBannerTarget,
	comparePlannedBanners,
} from "../../utils/bannerHelpers"
import type { BannerRowType } from "../../utils/bannerHelpers"
import type { UserPlannedBanner } from "../../types"
import { scrollBehavior } from "../../services/motionStore"

/**
 * The "add a row" buttons, in one place rather than three near-identical blocks.
 * Another banner kind is one entry here.
 *
 * `short` is what a phone shows; `full` is the accessible name at every width.
 * All three are one size (the owner, 2026-12-30). The paid one is in the
 * step-up purple, since it plans a different kind of thing (paid carats only),
 * and the row it stages asks whether it is for uma or support.
 */
const ADD_BANNER_BUTTONS: {
	type: BannerRowType
	short: string
	full: string
	className: string
	/** The theme hook for this kind (personalityThemes.css). */
	hook: string
}[] = [
	{
		type: "Uma",
		short: "Uma",
		full: "New Uma Banner",
		className: "bg-brand text-black hover:bg-brand/90",
		hook: "add-banner-button--uma",
	},
	{
		type: "Support",
		short: "Support",
		full: "New Support Banner",
		className: "border border-brand bg-transparent text-brand hover:bg-brand/10",
		hook: "add-banner-button--support",
	},
	{
		type: "StepUp",
		short: "Paid",
		full: "New Paid Banner",
		className: "step-up-add-button border bg-transparent",
		hook: "add-banner-button--step-up",
	},
]

export const CaratCalculator: React.FC = () => {
	const {
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		umaBannerData,
		supportBannerData,
		stepUpBannerData,
		userStepUpSelectionData,
		userPlannedBannerData,
		stagedBanners,
		anniversaryEventData,
		scenarioData,
		userPlannedPurchaseData,
		incomeLedger,
		careerPeriods,
		calculationConstants,
		setUserPlannedBannerData,
		deletePlannedBanner,
		setStagedBanners,
		plans,
		activePlanId,
	} = useCalculatorData()

	// The rows, plus what the daily pulls on banners outside the plan took
	// (the two projection-settings switches); the chart draws the latter.
	// Admin view adds the link from a row's breakdown to its trace.
	const adminView = useAdminView()
	// "Where this comes from" on a row (notes/data-lab-plan.md, PR 11). Which row it is open
	// on, where that row's figures sat, and its shape, all fixed at the click that opened it.
	const [breakdownAt, setBreakdownAt] = useState<{ index: number; anchor: DOMRect; sheet: boolean } | null>(null)
	const closeBreakdown = useCallback(() => setBreakdownAt(null), [])
	const { rows: bannerResources, backgroundSpends, pullSources, now: projectedFrom } = useBannerProjection({
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		userPlannedBannerData,
		anniversaryEventData,
		userPlannedPurchaseData,
		incomeLedger,
		careerPeriods,
		constants: calculationConstants,
		umaBannerData,
		supportBannerData,
		userStepUpSelectionData,
	})

	const activePlan = plans.find((plan) => plan.id === activePlanId)
	const activePlanName = activePlan?.name ?? null

	// Copies already owned, for the rows' odds.
	const ownedCopies = useOwnedCopies(userPlannedBannerData, activePlan?.income_profile_id ?? null)

	// The sheet's render list: the same rows, with section bands interleaved for
	// the scenarios launching between the first and last banner.
	// Each row keeps its ORIGINAL index — bannerResources is positional against
	// userPlannedBannerData, so reading it by position in THIS list would
	// silently mis-attribute every row's resources once a band appears.
	// Scenario bands only, by constant rather than by setting — see
	// SCENARIO_BANDS_ONLY. anniversaryEventData is still passed because the
	// builder is what filters; the argument is not dead, it is just fully
	// filtered out today.
	const plannerRows = useMemo(
		() =>
			buildPlannerRows(
				userPlannedBannerData,
				scenarioData,
				anniversaryEventData,
				SCENARIO_BANDS_ONLY
			),
		[userPlannedBannerData, scenarioData, anniversaryEventData]
	)
	// What the list draws: those rows, and the marked umas' lines between them. Only the
	// list takes these. Whatever is shared or posted reads `plannerRows`.
	const legendLines = useLegendLines(plannerRows)
	const sheetRows = legendLines.rows
	// The last banner row on screen (bands skipped), whose bulk-adjust pads open
	// above their fields. Its original index, the same key the rows carry.
	const lastRowIndex = plannerRows.reduce(
		(last, row) => (row.kind === "banner" ? row.index : last),
		-1
	)

	// The rows' layout on show, card or table, so each row is built once.
	const { layouts, probeRef } = useSheetLayouts()

	// The figures roll, row after row, on every change that lands.
	usePlanRipple(bannerResources, stagedBanners, ownedCopies)

	// Above the rows or below them (the default), remembered per device.
	const forecastPosition = useForecastPosition()

	// What each list's rows glide for (their `layoutDependency`). Without one Framer
	// Motion measures both lists on every edit, and a staged paid row, which grows
	// when uma or support is pressed, was drawn squashed to its old height and
	// stretched back while the rows below slid over the heading between them. So an
	// edit to a staged row is in neither; one added or removed is.
	// The two `Gone` counts are for a removed row: its gap closes only once it has
	// faded, a render after the list itself changed.
	const [stagedGone, setStagedGone] = useState(0)
	const [plannedGone, setPlannedGone] = useState(0)
	const stagedIds = stagedBanners.map((banner) => banner.tempId).join()
	const stagedPlaces = `${stagedIds}|${stagedGone}`
	const plannedPlaces = useMemo(
		() => [sheetRows, stagedIds, forecastPosition.position, plannedGone],
		[sheetRows, stagedIds, forecastPosition.position, plannedGone]
	)

	// The rows glide and an added banner flies to its place (motion/planner/),
	// in the place of Framer Motion's `layout`: two of them would fight over a row.
	const rowsMove = useMotionCode(loadRowsMove)
	/** The staged banner just added: what the flight finds its card and its row by. */
	const added = useRef<{ tempId: number; key: string | null } | null>(null)
	const planShown = useRef(activePlanId)
	const beforeMove = rowsMove && (() => {
		const adding = added.current
		added.current = null
		// Another plan's rows are other rows, whatever banners the two share.
		if (planShown.current !== null && planShown.current !== activePlanId) return rowsMove.beforeSwitch()
		const play = rowsMove.beforeMove(adding?.tempId ?? null)
		return () => play(adding?.key ?? null)
	})
	// So a plan opened has a list of its own: the old rows are gone at once instead of
	// fading over the new ones. The key is the same before and after the animations' code arrives.
	const [firstPlan] = useState(activePlanId)
	const rowsOf = rowsMove && activePlanId !== firstPlan ? activePlanId : "first"
	useLayoutEffect(() => {
		planShown.current = activePlanId
	}, [activePlanId])

	// The sheet opens on a plan that was just copied. Its code was fetched with the copy;
	// late, the rows are simply there.
	const dealPlan = useRef(rowsMove?.dealPlan)
	useLayoutEffect(() => {
		if (!opensCopied()) return
		let end: (() => void) | undefined
		let isGone = false
		// Once this drawing's other layout effects have run, and still before it is painted: until
		// then the page is scrolled to where the post was (useScrollReset), and no row is in the window.
		queueMicrotask(() => { if (!isGone) end = dealPlan.current?.() })
		return () => {
			isGone = true
			end?.()
		}
	}, [])

	// The row wearing .row-arrival, a one-off brand flash, by its index in
	// userPlannedBannerData. Two things flash a row: confirming it from staging
	// (so the eye can follow it to wherever the date sort put it) and clicking
	// its dot or bar on the forecast chart (which scrolls to it first). By
	// index, not by key: a new row's tempId and a saved row's id are separate
	// counters that can collide. Cleared when the flash ends, so the class (and
	// its position: relative) never lingers.
	const [flashIndex, setFlashIndex] = useState<number | null>(null)

	if (!userStatsData) {
		return <OguriLoading in="page">Loading your plan…</OguriLoading>
	}

	// Every click stages another row. The staging area is a queue, not a single
	// slot: a user planning several banners can line them all up, fill each one
	// in, and confirm them independently.
	const handleAddBanner = (bannerType: BannerRowType): void => {
		setStagedBanners((prev) => [
			...prev,
			{
				// From `prev`, never from the render-scoped stagedBanners — see nextTempId.
				tempId: nextTempId(userPlannedBannerData, prev),
				number_of_pulls: 0,
				reserved_copies: 0,
				initialBannerType: bannerType,
			} satisfies UserPlannedBanner,
		])
	}

	// Updates a single staged banner in the array when the user edits it.
	const handleUpdateStagedBanner = (updated: UserPlannedBanner): void => {
		setStagedBanners((prev) => prev.map((b) => (b.tempId === updated.tempId ? updated : b)))
	}

	const handleConfirmStagedBanner = (tempId: number): void => {
		const banner = stagedBanners.find((b) => b.tempId === tempId)
		if (!banner) return
		if (plannedBannerTarget(banner).type === "Empty") {
			toast.error("Please select a banner before adding it.")
			return
		}
		// Compare by type+id, never by bare id — uma and support banners have
		// independent primary keys, so a bare id would reject the same-date support
		// counterpart of an already-planned uma banner (see plannedBannerKey).
		// The null guard matters here too: two rows with no banner selected are not
		// duplicates of each other.
		const stagedKey = plannedBannerKey(banner)
		const isDuplicate = stagedKey !== null && userPlannedBannerData.some((b) => plannedBannerKey(b) === stagedKey)
		if (isDuplicate) {
			toast.error("This banner is already in your calculator.")
			return
		}

		// Sorted by start date, ties broken by banner kind — see
		// comparePlannedBanners. The tie-break matters most here: appending then
		// sorting would otherwise drop the new row BELOW every existing row
		// sharing its start date, purely because it was added last.
		const updated = [...userPlannedBannerData, banner].sort(comparePlannedBanners)

		added.current = { tempId, key: stagedKey }
		setUserPlannedBannerData(updated)
		setStagedBanners((prev) => prev.filter((b) => b.tempId !== tempId))
		setFlashIndex(updated.indexOf(banner))
	}

	// From the forecast chart: bring the banner's row on screen and flash it.
	// Cleared for a frame first, so a second click on the same banner restarts
	// the flash rather than doing nothing.
	const handleSelectBanner = (index: number): void => {
		setFlashIndex(null)
		requestAnimationFrame(() => {
			setFlashIndex(index)
			document
				.querySelector(`[data-planner-index="${index}"]`)
				?.scrollIntoView({ block: "center", behavior: scrollBehavior() })
		})
	}

	const handleDiscardStagedBanner = (tempId: number): void => {
		setStagedBanners((prev) => prev.filter((b) => b.tempId !== tempId))
	}

	// The two section headings are gated SEPARATELY, and deliberately.
	//
	// They used to share one flag requiring BOTH sections to be populated, which
	// hid the "Staging" heading from the only people who needed it: a first-time
	// user has an empty calculator, so staging their first banner rendered an
	// unlabelled table that looked exactly like the sheet it isn't. The heading
	// only appeared once they had already worked it out.
	//
	// Staging is labelled whenever it exists. The calculator heading still needs
	// staging on screen to be worth drawing — with nothing staged there is only
	// one section, and naming it is noise.
	const showStagingLabel = stagedBanners.length > 0
	const showCalculatorLabel = stagedBanners.length > 0

	// The calculator section renders while EMPTY if something is staged, so the
	// staged row has a visible destination to contrast against — see the
	// empty-state placeholder below. With nothing staged and nothing planned
	// there is no section at all.
	const showCalculatorSection = userPlannedBannerData.length > 0 || stagedBanners.length > 0

	// The forecast chart, in whichever slot the viewer chose: above the rows or
	// below them. It reads the same results the rows show, and draws nothing
	// until a row with a future end date exists. One render function, so the
	// two slots can't drift apart.
	const renderForecast = (spacing: string) => (
		<CaratForecastChart
			resources={bannerResources}
			backgroundSpends={backgroundSpends}
			now={projectedFrom}
			position={forecastPosition.position}
			onMove={forecastPosition.move}
			scrollIntoViewOnMount={forecastPosition.justMoved}
			onSelectBanner={handleSelectBanner}
			className={spacing}
		/>
	)

	// One run of the whole plan, beside "Share picture" wherever that is.
	const renderSimulate = (inBar: boolean) => (
		<SimulatePlanButton
			userPlannedBannerData={userPlannedBannerData}
			constants={calculationConstants}
			resources={bannerResources}
			now={projectedFrom}
			ownedCopies={ownedCopies}
			planName={activePlanName}
			inBar={inBar}
		/>
	)

	// Icon-only header, shared by the staging and sheet header rows below so the
	// two can't drift. Same icons the mobile card labels its Reserved cell with.
	const reservedHeaderCell = (
		<div className="flex items-center justify-center gap-1" title={RESERVED_COLUMN_TITLE}>
			<ReservedColumnIcons />
		</div>
	)

	return (
		<BeforeChange on={plannedPlaces} look={beforeMove}>
		<div className="w-full">
			{/* Admin view: a picked row's income trace (PR 16). Draws nothing. */}
			<TraceBridge now={projectedFrom} />
			{breakdownAt && (
				<RowBreakdown
					// A new row is a new card: its tab and its opened lines start over.
					key={breakdownAt.index}
					index={breakdownAt.index}
					rows={bannerResources}
					now={projectedFrom}
					anchor={breakdownAt.anchor}
					sheet={breakdownAt.sheet}
					onClose={closeBreakdown}
					onOpenTrace={adminView ? () => {
						openAdminEditor("trace", String(breakdownAt.index))
						setBreakdownAt(null)
					} : undefined}
				/>
			)}
			{/* The wide pages' own width (Selectors, the Library), so the panels start
			    under the title and the logo. Income & Resources and the banner sheet
			    share it, so their edges stay aligned. */}
			<div className="mx-auto w-[calc(100%-1rem)] max-w-page-wide sm:w-[calc(100%-2rem)]">
				<div className="flex flex-col items-center">
					{/* Income inputs first, then the banner sheet they feed. IncomeForm
				    owns its own collapse state — it is a zero-prop panel like every
				    other one here, reading everything from the calculator context. */}
					{/* Square-cornered on a phone. With only an 8px gutter either side the
					    panel is all but full-bleed there, and a 12px radius on a band that
					    wide reads as a stray curve rather than a card — most visibly on the
					    Income & Resources header, which is the top edge. The BOTTOM corners
					    take the card shape back from `sm:`, where the gutter is wide enough to
					    earn it — but the TOP stays square at EVERY width, so the Income &
					    Resources header meets the band above it on a straight edge.

					    @container: IncomeForm's whole layout is keyed to THIS box's width
					    (`@income-wide:`, see --container-income-wide in index.css), so the
					    income panel and the banner sheet below it switch to their desktop
					    forms together. The sheet's own `@container`s are nested inside this
					    one and shadow it, so `@banner-table:` still measures the sheet's
					    box, not this one — that is the whole reason the two tokens differ
					    by the gutter. */}
					<div className="@container w-full overflow-hidden rounded-none border border-edge bg-gray-900 shadow-(--card-shadow) sm:rounded-b-xl">
						<IncomeForm />

						<div className="border-t border-gray-700 pb-4">
							{/* The PLANS bar: a tab per plan over the sheet it switches. Renders
							    nothing at all for a guest, bar included. Simulate and the share
							    picture's button sit at its end, beside "...": what is done with the
							    open plan belongs with the plan's own controls (owner, 2026-10-29). */}
							<PlanSwitcher
								actions={
									userPlannedBannerData.length > 0 && (
										<>
											{renderSimulate(true)}
											<SharePlanButton
												plannerRows={plannerRows}
												bannerResources={bannerResources}
												pullSources={pullSources}
												now={projectedFrom}
												balancesDated={balanceDate(userStatsData) !== null}
												umaBannerData={umaBannerData}
												supportBannerData={supportBannerData}
												userStepUpSelectionData={userStepUpSelectionData}
												planName={activePlanName}
												inBar
											/>
										</>
									)
								}
							/>
							{/* Add banner buttons: three across at every width, a third each.
							    Their own width decides when the full names fit on one line. */}
							<div className="flex w-full gap-2 px-3 py-3 sm:gap-4 sm:px-4 sm:py-4">
								<div className="@container grid min-w-0 flex-1 grid-cols-3 gap-2 sm:gap-4">
								{ADD_BANNER_BUTTONS.map((button) => (
										<button
											key={button.full}
											className={`add-banner-button ${button.hook} flex items-center justify-center gap-2 rounded-md px-2 py-2.5 leading-tight font-medium transition @max-[22rem]:gap-1 @max-[22rem]:px-1 @max-[19.5rem]:text-sm @max-[12.5rem]:px-0 @max-[12.5rem]:text-xs ${button.className}`}
											onClick={() => handleAddBanner(button.type)}
										>
											{/* The row's own type icon; the paid one's is the neutral coin.
											    A guest's phone has Simulate and Share on this line too, and
											    there "Support" only fits without its icon. */}
											<BannerTypeIcon type={button.type} unpicked className="h-5 w-5 shrink-0 @max-[19.5rem]:hidden" />
											{/* Short visible label on a phone, full one where it fits, but
											    the full text is in the DOM at both widths, so the
											    button's ACCESSIBLE NAME never changes with the viewport.
											    A screen reader always hears "New Uma Banner", never a
											    bare "Uma", and selectors that query by name keep working
											    on a phone. */}
											<span className="@min-[42rem]:hidden" aria-hidden="true">
												{button.short}
											</span>
											<span className="sr-only @min-[42rem]:not-sr-only">{button.full}</span>
										</button>
								))}
								</div>
								{/* A guest has no PLANS bar, so their share button stays on the
								    row that is already the sheet's toolbar at every width. */}
								{userPlannedBannerData.length > 0 && !hasPlansBar(plans, activePlanId) && (
									<>
										<div className="hidden w-px bg-gray-700 self-stretch sm:block" />
										{renderSimulate(false)}
										<SharePlanButton
											plannerRows={plannerRows}
											bannerResources={bannerResources}
											pullSources={pullSources}
											now={projectedFrom}
											balancesDated={balanceDate(userStatsData) !== null}
											umaBannerData={umaBannerData}
											supportBannerData={supportBannerData}
											userStepUpSelectionData={userStepUpSelectionData}
										/>
									</>
								)}
							</div>

							{/* The empty plan: nothing planned and nothing staged. Without it a
							    first visit is three buttons over blank canvas. It says what
							    to do first and points at the Timeline, the other way in (a
							    banner staged there lands in the staging area below). Gone
							    as soon as a row exists, staged or planned. */}
							{userPlannedBannerData.length === 0 && stagedBanners.length === 0 && (
								<EmptyBox className="mx-3 sm:mx-4">
									<p className="text-sm font-semibold text-gray-200">Your plan is empty</p>
									<p className="mx-auto mt-1 max-w-xl text-pretty">
										Add a banner with the buttons above, then set how many pulls you
										want. The Timeline lists every upcoming banner, and you can stage
										one from there too.
									</p>
									<Link
										to="/app/timeline"
										className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand transition hover:text-brand/75"
									>
										Open the Timeline
										<ArrowRight className="h-4 w-4" aria-hidden="true" />
									</Link>
								</EmptyBox>
							)}

							{/* Staging area — slides in/out as stagedBanners are added or cleared */}
							<AnimatePresence>
								{stagedBanners.length > 0 && (
									<motion.div
										key="staging-area"
										data-staging=""
										initial={{ opacity: 0, y: -6 }}
										animate={{ opacity: 1, y: 0 }}
										exit={{ opacity: 0, y: -6 }}
										transition={{ duration: 0.18 }}
										className="mx-3 sm:mx-4"
									>
										{showStagingLabel && (
											<div className="pb-2 px-1">
												<div className="flex items-center gap-2">
													<span className="text-xs font-semibold text-staging uppercase tracking-wider">Staging</span>
													<div className="flex-1 h-px bg-staging/25" />
												</div>
												{/* The sentence that actually corrects the misreading. The
												    heading names the section; this says what being in it
												    COSTS you, which is the part people get wrong. Kept to one
												    line — it sits above every staged row, not just the first. */}
												<p className="mt-1 text-[11px] leading-snug text-staging/85">
													Not counted in your carats until you add it. Staged rows are
													temporary and are lost if you reload.
												</p>
											</div>
										)}
										{/* @container: the card/table switch inside is keyed to THIS box's
								    width, not the viewport's, so the table is only ever shown at a
								    width that fits it and never has to scroll sideways. See
								    --container-banner-table in index.css. */}
										<div className="@container">
											{/* Eight cells, not the sheet's nine: .banner-grid--staged drops the
											    derived-stats column and widens the select with it, and puts
											    Confirm in the MLB track. Keep this row and StagedBannerRow on
											    the same modifier or they drift apart. */}
											<div className="banner-grid banner-grid--staged staged-surface-header hidden w-full col-name items-center leading-4 border-b border-gray-700 rounded-t-lg py-1.5 @banner-table:grid">
												<div className="text-center">Type</div>
												<div className="text-center">Images</div>
												<div className="text-center">Banner</div>
												<div className="text-center">Start / End Date</div>
												<div className="text-center"># Pulls</div>
												{reservedHeaderCell}
												<div className="text-center">Confirm</div>
												<div className="text-center"></div>
											</div>
											{/* Same spacing/divider rules as the sheet below: several staged
											    rows have to read as one list, gapped as cards on mobile and
											    ruled as table rows once the grid kicks in. */}
											<div className="space-y-3 @banner-table:space-y-0 @banner-table:divide-y @banner-table:divide-gray-700">
												<AnimatePresence initial={false} onExitComplete={() => setStagedGone((count) => count + 1)}>
													{stagedBanners.map((banner) => (
														<motion.div
															key={banner.tempId}
															data-staged-id={banner.tempId}
															layout
															layoutDependency={stagedPlaces}
															initial={{ opacity: 0, y: -6 }}
															animate={{ opacity: 1, y: 0 }}
															exit={{ opacity: 0, y: -6 }}
															transition={{ duration: 0.18 }}
														>
															<StagedBannerRow
																stagedBanner={banner}
																setStagedBanner={handleUpdateStagedBanner}
																onConfirm={() => handleConfirmStagedBanner(banner.tempId!)}
																onDiscard={() => handleDiscardStagedBanner(banner.tempId!)}
																umaBannerData={umaBannerData}
																supportBannerData={supportBannerData}
																stepUpBannerData={stepUpBannerData}
																userPlannedBannerData={userPlannedBannerData}
																stagedBanners={stagedBanners}
																constants={calculationConstants}
															/>
														</motion.div>
													))}
												</AnimatePresence>
											</div>
										</div>
									</motion.div>
								)}
							</AnimatePresence>

							{/* The calculator proper — the rows that actually count. */}
							{showCalculatorSection && (
								<div className="mx-3 sm:mx-4">
									{showCalculatorLabel && (
										<div className="flex items-center gap-2 pt-3 pb-2 px-1">
											<span className="text-xs font-semibold text-brand uppercase tracking-wider">Calculator</span>
											<div className="flex-1 h-px bg-brand/20" />
										</div>
									)}
									{forecastPosition.position === "top" && renderForecast("mb-3")}
									{legendLines.hasLines && <LegendLinesSwitch isShown={legendLines.isShown} />}
									{/* Own @container, as in the staging area above. */}
									<div className="@container">
										{/* What useSheetLayouts reads: the first mark is there with the cards, the
										    second with the table. 1px wide and no height, so nothing moves. */}
										<div ref={probeRef} aria-hidden="true" className="h-0">
											<div className="w-px @banner-table:hidden" />
											<div className="hidden w-px @banner-table:block" />
										</div>
										<div className="banner-grid hidden w-full col-name items-center leading-4 bg-gray-800 border-b border-edge rounded-t-lg py-1.5 @banner-table:grid">
											<div className="text-center">Type</div>
											<div className="text-center">Images</div>
											<div className="text-center">Banner</div>
											<div className="text-center">Start / End Date</div>
											<div className="text-center">Derived Stats (Auto-Calculated)</div>
											<div className="text-center"># Pulls</div>
											{reservedHeaderCell}
											<div className="text-center">% Chance to MLB (5x Copies)</div>
											<div className="text-center"></div>
										</div>
										{/* Empty state, shown only while something is staged (the section
										    doesn't render at all otherwise). It exists to give the staged
										    row above a visible DESTINATION: "this is staging, not the
										    calculator" is unlearnable when the calculator isn't on screen
										    to be compared against. It names the button that bridges them. */}
										{userPlannedBannerData.length === 0 && (
											<EmptyBox className="@banner-table:rounded-t-none @banner-table:border-t-0">
												<p>Nothing in your calculator yet.</p>
												<p className="mt-1 text-xs">
													Pick a banner above, then press{" "}
													<span className="add-to-calculator-label font-semibold text-green-400">Add to calculator</span>{" "}
													to start counting it.
												</p>
											</EmptyBox>
										)}
										<div data-plan-rows="" className="space-y-3 @banner-table:space-y-0 @banner-table:divide-y @banner-table:divide-gray-700">
											<AnimatePresence key={rowsOf} initial={false} onExitComplete={() => setPlannedGone((count) => count + 1)}>
												{sheetRows.map((plannerRow) => {
													if (plannerRow.kind === "legend" || plannerRow.kind === "legend-more") {
														return (
															<motion.div
																// By plan too: she has a line in every plan, and until the
																// animations are here it would slide over the old plan's rows.
																key={`${activePlanId}-${plannerRow.key}`}
																data-plan-key={plannerRow.key}
																// Its place alone: a line that becomes the last of its
																// group gains an edge, and would be drawn stretched.
																layout={rowsMove ? false : "position"}
																layoutDependency={plannedPlaces}
																initial={{ opacity: 0, y: -6 }}
																animate={{ opacity: 1, y: 0 }}
																exit={{ opacity: 0, y: -6 }}
																transition={{ duration: 0.18 }}
																// Lines that stand together touch, on a phone too, where cards have a gap.
																className={plannerRow.kind === "legend" && !plannerRow.isLast ? "mb-0" : undefined}
															>
																{plannerRow.kind === "legend" ? (
																	<LegendLine line={plannerRow.ready} isLast={plannerRow.isLast} layouts={layouts} />
																) : (
																	<LegendMore hidden={plannerRow.hidden} isOpen={plannerRow.isOpen} onToggle={() => legendLines.toggleGroup(plannerRow.group)} />
																)}
															</motion.div>
														)
													}
													if (plannerRow.kind === "band") {
														return (
															<motion.div
																key={plannerRow.key}
																data-plan-key={plannerRow.key}
																layout={!rowsMove}
																layoutDependency={plannedPlaces}
																initial={{ opacity: 0, y: -6 }}
																animate={{ opacity: 1, y: 0 }}
																exit={{ opacity: 0, y: -6 }}
																transition={{ duration: 0.18 }}
															>
																<PlannerSectionBand markers={plannerRow.markers} />
															</motion.div>
														)
													}

													const plannedBanner = plannerRow.banner
													const resources =
														bannerResources[plannerRow.index] ?? EMPTY_BANNER_RESOURCES

													const rowKey = plannedBanner.id ?? plannedBanner.tempId
													const justArrived = plannerRow.index === flashIndex

													return (
														<motion.div
															key={rowKey}
															data-plan-key={plannedBannerKey(plannedBanner) ?? undefined}
															layout={!rowsMove}
															layoutDependency={plannedPlaces}
															initial={{ opacity: 0, y: -6 }}
															animate={{ opacity: 1, y: 0 }}
															exit={{ opacity: 0, y: -6 }}
															transition={{ duration: 0.18 }}
															className={justArrived ? "row-arrival" : undefined}
															// The forecast chart's jump target (handleSelectBanner).
															data-planner-index={plannerRow.index}
															onAnimationEnd={(event) => {
																// CSS animationend bubbles up from every row's own
																// animations; only the flash's own end clears it.
																if (justArrived && event.animationName === "row-arrival") {
																	setFlashIndex(null)
																}
															}}
														>
															<BannerRow
																plannedBanner={plannedBanner}
																userPlannedBannerData={userPlannedBannerData}
																clubRankData={clubRankData}
																teamTrialsRankData={teamTrialsRankData}
																championsMeetingRankData={championsMeetingRankData}
																userStatsData={userStatsData}
																umaBannerData={umaBannerData}
																supportBannerData={supportBannerData}
																stepUpBannerData={stepUpBannerData}
																userStepUpSelectionData={userStepUpSelectionData}
																constants={calculationConstants}
																setUserPlannedBannerData={setUserPlannedBannerData}
																onDelete={deletePlannedBanner}
																resources={resources}
																pullSources={pullSources}
																now={projectedFrom}
																ownedCopies={ownedCopies}
																initialBannerType={plannedBanner.initialBannerType}
																isLastRow={plannerRow.index === lastRowIndex}
																layouts={layouts}
																onOpenBreakdown={(anchor) => setBreakdownAt({ index: plannerRow.index, anchor, sheet: window.innerWidth < BREAKDOWN_SHEET_BELOW })}
															/>
														</motion.div>
													)
												})}
											</AnimatePresence>
										</div>
									</div>
									{forecastPosition.position === "bottom" && renderForecast("mt-4")}
								</div>
							)}
						</div>
					</div>
				</div>
			</div>
		</div>
		</BeforeChange>
	)
}
