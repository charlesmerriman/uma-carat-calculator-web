import { Fold } from "../Fold"
import type {
	ChampionsMeetingRank,
	ClubRank,
	TeamTrialsRank,
	UserPlannedBanner,
	UserStats,
	BannerUma,
	BannerSupport,
	BannerStepUp,
	UserStepUpSelection
} from "../../types"
import React, { useContext, useState } from "react"
import type { OwnedCopies } from "../../hooks/useOwnedCopies"
import { useRememberedOpen } from "../../hooks/useRememberedOpen"
import { BOTH_LAYOUTS } from "../../hooks/useSheetLayouts"
import type { SheetLayouts } from "../../hooks/useSheetLayouts"
import { Link } from "react-router-dom"
import { BannerNoteButton, BannerNoteEditor } from "./BannerNote"
import { RowOptionsPanel } from "./RowOptionsPanel"
import type { PullShortcut, RowOptionsChange } from "./RowOptionsPanel"
import {
	halfByPull,
	hasRowOptions,
	isExcludedFromProjection,
	pullsForChance,
	pullsToNextExchange,
	rowDailyPullLimit,
	rowSpendSettings,
} from "../../utils/rowOptions"
import { dailyPullsLeftAt, freePullsLeftAt } from "../../utils/freePulls"
import type { SingleValue } from "react-select"
import { toast } from "sonner"
import { MLBChanceDisplay } from "./MLBChanceDisplay"
import { StampChances } from "./StampChances"
import { oddsCaptionText, oddsIncludes, oddsLabels, oddsTarget, oddsTargetChoices } from "../../utils/oddsDisplay"
import { OddsCaption, OddsCardsPanel } from "./OddsCards"
import { loadPullSimulator } from "./loadPullSimulator"
import type { PullSimulator } from "./PullSimulator"
import { MobileBannerCard } from "./MobileBannerCard"
import { NumberField } from "../NumberField"
import { PickerSelect } from "../PickerSelect"
import { BannerSheetOption, PaidOptionLabel, bannerSelectWords } from "./BannerSheetOption"
import { formatDate } from "../../utils/dateFormat"
import { bannerRowFigures } from "../../utils/bannerRowFigures"
import { balanceDate, balancesFromNow, endedBefore, projectionAnchor } from "../../utils/projectionAnchor"
import { timelineFocusHref } from "../../utils/timelineFocus"
import { pullRecordHref } from "../../utils/pullRecordLink"
import { AuthContext } from "../../services/AuthContext"
import {
	bannerSearchTerms,
	bannerKey,
	bannerTargetFields,
	bannersForRowType,
	isRecommendedBanner,
	isSelectableBanner,
	plannedBannerKey,
	plannedBannerRowType,
	paidCountHint,
	plannedBannerTarget,
	plannedPaidPool,
	plannedSteps,
	comparePlannedBanners,
	plannedBannerTimeline,
	plannedCountDate,
} from "../../utils/bannerHelpers"
import { nameMatches } from "../../utils/searchText"
import type {
	BannerKey,
	BannerRowType,
	PlannableBanner,
} from "../../utils/bannerHelpers"
import { STEPS_PER_ROUND, guaranteedCopies, stepUpCopyDistribution } from "../../utils/stepUpLadder"
import { guaranteedCardsText, hasLadder, paidKind, paidKindsIn, paidUnit, simulatedKind } from "../../utils/paidBanner"
import { PULLS_PER_STAMP_ROLL, stampGoals, wholeStampPulls } from "../../utils/stampBanner"
import {
	calculateCopyDistribution,
	pityExchanges,
	twoCardDistribution,
	shiftDistribution,
} from "../../utils/probabilityCalculations"
import { oddsCards } from "../../utils/rateUpRates"
import type { CalculationConstants } from "../../types/constants"
import type { BannerResources, PullSources } from "../../hooks/bannerResources"
import { PULLS_PER_PITY_COPY } from "../../utils/probabilityCalculations"
import {
	compactSelectStyles,
	mobileBannerSelectStyles,
	withRecommendedOption,
} from "../../utils/reactSelectStyles"
import { RecommendedMark } from "./RecommendedMark"
import { usePhoneOddsHidden } from "../../hooks/usePhoneOddsHidden"
import { ChevronDown, Dices } from "lucide-react"
import { BannerTypeBadge } from "./BannerTypeBadge"
import { BannerArt } from "./BannerArt"
import { cardIdOf, certainCopiesOf, findStepFiveCards, pickForClimb, selectionsForStepUp, stepUpPool } from "../../utils/stepUpSelection"
import { TrashIcon } from "./TrashIcon"
import { CountStepper } from "./CountStepper"
import { buildCopyChips, buildCountChips, buildScoutChips, buildStampChips, coarsePullDelta } from "../../utils/countChips"
import { useCalculatorDataSafe } from "../../services/CalculatorContext"

// Static, so built once rather than per render.
const copyChips = buildCopyChips()

// The row options' "Set pulls" shortcuts, switched off for now (owner,
// 2026-10-16). The maths and the panel's rendering stay in place, so turning
// them back on is this one line.
const SHOW_PULL_SHORTCUTS = false

const COUNT_DATE_TITLE = "The date this banner's carats and tickets are counted to"

interface BannerRowProps {
	plannedBanner: UserPlannedBanner
	userStatsData: UserStats
	clubRankData: ClubRank[]
	teamTrialsRankData: TeamTrialsRank[]
	championsMeetingRankData: ChampionsMeetingRank[]
	userPlannedBannerData: UserPlannedBanner[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	stepUpBannerData: BannerStepUp[]
	/**
	 * Every step-up selection the account holds, not just this row's — the row
	 * filters to its own banner. Flat because that is the shape the PATCH
	 * collection has; see utils/stepUpSelection.ts.
	 */
	userStepUpSelectionData: UserStepUpSelection[]
	/**
	 * Live calculation constants from the API. Passed rather than imported so an
	 * admin edit to the step-up ladder reaches the odds without a rebuild.
	 */
	constants: CalculationConstants
	/**
	 * This banner's projection snapshot (carats, max pulls, pull breakdown).
	 * Passed whole rather than as individual scalars so adding a stat to the
	 * derived-stats strip doesn't churn this signature every time.
	 */
	resources: BannerResources
	/** Which kinds of pull the plan uses at all: the projection's one answer for every row. */
	pullSources: PullSources
	/**
	 * The instant `resources` were worked out from (BannerProjection.now), so the
	 * figures say "Passed" by the same date they were counted by. "Is this banner
	 * running" asks the clock instead.
	 */
	now?: Date
	/** Copies of each rate-up card the player already has, for the odds (useOwnedCopies). */
	ownedCopies: OwnedCopies
	setUserPlannedBannerData: React.Dispatch<
		React.SetStateAction<UserPlannedBanner[]>
	>
	/** Take this row off the sheet (the calculator's deletePlannedBanner, which offers Undo). */
	onDelete: (row: UserPlannedBanner) => void
	initialBannerType?: BannerRowType
	/**
	 * The last banner row on screen. Its bulk-adjust pads open above their
	 * fields (CountStepper preferAbove), since below it is only the sheet's edge.
	 */
	isLastRow?: boolean
	/**
	 * The figures open "where this comes from" (RowBreakdown.tsx), handed the
	 * figures' box so the card can sit beside it. Absent, the figures are plain
	 * text: no role, no tab stop, no listener.
	 */
	onOpenBreakdown?: (box: DOMRect) => void
	/**
	 * Which of the two layouts to build (useSheetLayouts). The stylesheet still
	 * shows one and hides the other; absent, both are here for it to choose from.
	 */
	layouts?: SheetLayouts
}

/**
 * The row options drawer's edge, one per kind: a bar in the row's type colour
 * (the same --color-type-* fill as its badge) so the drawer reads as this
 * row's. See .row-drawer in App.css.
 */
const ROW_DRAWER_CLASS: Record<BannerRowType, string> = {
	Uma: "row-drawer row-drawer--uma",
	Support: "row-drawer row-drawer--support",
	StepUp: "row-drawer row-drawer--step-up",
}

interface BannerOption {
	value: PlannableBanner
	label: string
	key: number
}

export const BannerRow = ({
	plannedBanner,
	userStatsData,
	userPlannedBannerData,
	umaBannerData,
	supportBannerData,
	stepUpBannerData,
	userStepUpSelectionData,
	constants,
	resources,
	pullSources,
	now: projectedFrom,
	ownedCopies,
	setUserPlannedBannerData,
	onDelete,
	initialBannerType,
	onOpenBreakdown,
	isLastRow = false,
	layouts = BOTH_LAYOUTS
}: BannerRowProps) => {
	// Search-only nicknames for the banner dropdown (utils/characterNicknames.ts).
	const calculator = useCalculatorDataSafe()
	// Not useAccount, which throws outside an AuthProvider: rows are drawn on their own in tests.
	const signedIn = useContext(AuthContext)?.isLoggedIn === true
	const nicknames = calculator?.characterNicknames
	// The row's kind: from its FK when it has one, else the kind it was staged
	// as. Never sniffed inline — see plannedBannerRowType for why the old
	// `?? "Uma"` on the FK check was a latent bug.
	const target = plannedBannerTarget(plannedBanner)
	const bannerType: BannerRowType = plannedBannerRowType({
		...plannedBanner,
		initialBannerType: plannedBanner.initialBannerType ?? initialBannerType,
	})

	const isStepUp = bannerType === "StepUp"
	// Which paid banner a StepUp row holds (utils/paidBanner.ts). Only a step-up has
	// a ladder: rounds, ten picks, odds for one card and copies to reserve.
	const paid = paidKind(plannedBanner.banner_step_up)
	const ladder = hasLadder(plannedBanner.banner_step_up)
	const paidPool = plannedPaidPool(plannedBanner)
	// Phone cards only: one device-wide switch that folds every card's odds strip.
	const phoneOdds = usePhoneOddsHidden()

	const targetBannerData = bannersForRowType(bannerType, {
		umaBannerData,
		supportBannerData,
		stepUpBannerData,
	}, paidPool)

	// Match within the type namespace only. targetBannerData is already scoped to
	// bannerType, and uma/support ids are independent — comparing against the
	// other type's id could resolve to an unrelated banner of the same number.
	const selectedBannerId = target.type === "Empty" ? undefined : target.banner.id
	// The row's own banner when the list doesn't have it: an editor hid it after it
	// was planned (BannerStepUp.is_shown), and the row still names it.
	const currentBanner = targetBannerData.find((banner) => banner.id === selectedBannerId) ?? target.banner

	// Two moments. `currentDate` is the clock: what is running. `countedFrom` is when
	// the balances are from, which is the clock too until the player sets a date
	// (utils/projectionAnchor.ts): what a row costs, and what can still be picked.
	const currentDate = new Date()
	const countedFrom = projectionAnchor(userStatsData, currentDate).now
	const balancesAt = balanceDate(userStatsData, currentDate)

	// What the row shows, from its resources: the "Passed" gate for a banner that
	// has ended, the carats floored to tens, the funding, the field colours and
	// the four stat boxes. One pure function shared with the share picture, so
	// the two can't disagree (utils/bannerRowFigures.ts).
	const {
		bannerHasEnded,
		pullUpperBound,
		stepUpperBound,
		reservedFunding,
		fundedReservedCopies,
		reservedStatus,
		alreadyMade,
		countStatus,
		stats: derivedStats,
	} = bannerRowFigures(plannedBanner, resources, pullSources, isStepUp, projectedFrom ?? countedFrom)

	// What turns the figures into a control, spread onto whichever strip is drawn (the card's or
	// the table's). Only where there is something to break down: a row with a banner that has
	// not ended (rowBreakdown.ts answers nothing for the others, so they get no dead button).
	// No aria-label: the control's name stays the figures inside it, which is what it is about.
	const breakdownOpener = onOpenBreakdown && !bannerHasEnded && plannedBannerTimeline(plannedBanner)?.end_date
		? {
			role: "button",
			tabIndex: 0,
			"aria-haspopup": "dialog" as const,
			"data-breakdown-opener": "",
			title: "Where these figures come from",
			onClick: (event: React.MouseEvent<HTMLElement>) => onOpenBreakdown(event.currentTarget.getBoundingClientRect()),
			onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
				if (event.key !== "Enter" && event.key !== " ") return
				event.preventDefault()
				onOpenBreakdown(event.currentTarget.getBoundingClientRect())
			},
		}
		: undefined
	// Underlined in dots, the carats (the second box, "Carat Est."): a pointer over the strip says
	// it opens, and a finger never sees a pointer.
	const opensClass = (statIndex: number) => (breakdownOpener && statIndex === 1 ? " underline decoration-gray-400 decoration-dotted underline-offset-4" : "")

	const updateBannerInList = (
		updater: (banner: UserPlannedBanner) => UserPlannedBanner
	): UserPlannedBanner[] => {
		return userPlannedBannerData.map((mappedBannerData) => {
			const isMatch =
				(mappedBannerData.id !== undefined &&
					mappedBannerData.id === plannedBanner.id) ||
				(mappedBannerData.tempId !== undefined &&
					mappedBannerData.tempId === plannedBanner.tempId)
			return isMatch ? updater(mappedBannerData) : mappedBannerData
		})
	}

	const handleDeleteBannerClick = (): void => onDelete(plannedBanner)

	// Keys of banners already on the sheet, excluding this row's own current selection.
	// Keyed by type+id, never by bare id — uma and support banners have independent
	// primary keys, so a bare id would make an uma banner block its same-date
	// support counterpart (see plannedBannerKey).
	const alreadyPlannedBannerKeys = new Set(
		userPlannedBannerData
			.filter((b) => {
				const isCurrentRow =
					(b.id !== undefined && b.id === plannedBanner.id) ||
					(b.tempId !== undefined && b.tempId === plannedBanner.tempId)
				return !isCurrentRow
			})
			.map(plannedBannerKey)
			.filter((key): key is BannerKey => key !== null)
	)

	/** This row's select only ever offers banners of its own type. */
	const optionKey = (option: BannerOption): BannerKey =>
		bannerKey(bannerType, option.value.id)

	const handleBannerSelect = (option: SingleValue<BannerOption>): void => {
		if (!option) return
		if (alreadyPlannedBannerKeys.has(optionKey(option))) {
			toast.error("This banner is already in your calculator.")
			return
		}
		const updated = updateBannerInList((banner) => ({
			...banner,
			...bannerTargetFields(bannerType, option.value),
			// Only a step-up names a card, so there is no copy to take beside another.
			...(isStepUp && !hasLadder(option.value as BannerStepUp) ? { reserved_copies: 0 } : {}),
			...(isStepUp && paidKind(option.value as BannerStepUp) === "stamp" ? { number_of_pulls: wholeStampPulls(banner.number_of_pulls) } : {}),
			// "50 left" and "350 so far" were about the banner this row had
			// before. # Pulls is the plan, so it stays as typed.
			...(plannedBannerKey(banner) !== optionKey(option)
				? {
						...(banner.free_pulls_left != null ? { free_pulls_left: null } : {}),
						...(banner.pulls_already_made ? { pulls_already_made: 0 } : {}),
				  }
				: {}),
		}))
		// Start date, ties broken by banner kind — see comparePlannedBanners.
		// Rows with no resolvable timeline sort last instead of throwing.
		const sorted = updated.sort(comparePlannedBanners)
		setUserPlannedBannerData(sorted)
	}

	const handlePullCountChange = (count: number): void => {
		// Arrives already whole and non-negative — NumberField owns that, and its
		// sanitise() carries the note on why a decimal must never reach
		// getExactProbability (which assumes integer trials) or the carat
		// deduction.
		//
		// Deliberately NOT capped at maxPossiblePulls. Planning past what you can
		// afford is a legitimate thing to want to see — applyPullStrategy turns
		// the shortfall into a negative carat balance that carries to later
		// banners, and pullStatus below surfaces it as a red field rather than
		// silently rewriting what the user typed.
		const updated = updateBannerInList((banner) => ({
			...banner,
			number_of_pulls: count
		}))
		setUserPlannedBannerData(updated)
	}

	// number_of_pulls carries STEPS on a step-up row — one column, two meanings,
	// deliberately (see the plan's decision record).
	const plannedCount = plannedBanner.number_of_pulls
	// Left out of the projection: the row shows what it would cost but spends
	// nothing (useBannerResources skips its banking), so its numbers are gray
	// and a notice says why.
	const excluded = isExcludedFromProjection(plannedBanner)

	const hasBanner = target.type !== "Empty"

	// A step-up has no featured cards — the player picks their own from the back
	// catalogue — so it contributes none here.
	const images =
		target.type === "Uma"
			? target.banner.umas
			: target.type === "Support"
			? target.banner.support_cards
			: []

	// The step-up's pool chip, JP cutoff and the hint explaining them (null on
	// other rows). The images cell draws the chip; the phone card spells out the
	// cutoff below the dates. See BannerArt.
	const pool = ladder ? stepUpPool(target) : null
	const stepUpCutoff = pool?.cutoff ?? null
	const stepUpCutoffHint = pool?.hint

	// Hoisted above the images cell because the cell links to this banner's
	// window on the Timeline; the date column further down reads the same value.
	const bannerTimeline = plannedBannerTimeline(plannedBanner)
	// Named under the dates when the row isn't counted to its end, or two people
	// comparing the same banner would read different carats and not know why.
	const countDate = plannedCountDate(plannedBanner)
	const countDateLine = countDate && (
		<>Count: <span className="text-gray-100">{formatDate(countDate.toISOString())}</span></>
	)

	/**
	 * Where the card art points: this row's banner window on the Timeline.
	 *
	 * The sheet shows what a banner COSTS. What is actually on it — every
	 * featured card beyond the two that fit, the campaign it belongs to, its
	 * artwork — lives on the Timeline, and the thumbnails are the natural handle
	 * for "show me this banner". Keyed on the BannerTimeline rather than the
	 * BannerUma/Support/StepUp because concurrent banners share one timeline
	 * card; see utils/timelineFocus.ts.
	 *
	 * Null on a row with no banner picked yet, which renders the cell unlinked.
	 */
	const timelineHref = bannerTimeline
		? timelineFocusHref({ kind: "banner", id: bannerTimeline.id })
		: null

	// The row's own banner, named as its select names it. Never
	// bannerTimeline.name: a support banner shares its timeline card with the
	// uma banner running alongside it, and that card is named after the uma, so
	// the link's tooltip (and a screen reader) would announce the wrong banner.
	const bannerName = currentBanner?.name ?? "this banner"

	// A step-up's step 5 picks. Read from the stored rows alone: an untouched
	// step-up shows a default, which has one pick, and one pick is nothing to
	// choose between. Building that default sorts the whole catalogue. The
	// other paid banners take no picks.
	const stepUpSelections = target.type === "StepUp" && ladder ? selectionsForStepUp(userStepUpSelectionData, target.banner.id) : []
	const stepUpCards =
		target.type === "StepUp"
			? findStepFiveCards(stepUpSelections, target.banner, umaBannerData, supportBannerData)
			: []
	// The one the odds strip is about: the picture the player chose, saved in the
	// column an ordinary row keeps its card in, or else the first climb's. An id
	// that is no longer one of the picks (they changed, or the plan was copied
	// from somebody else) falls back too.
	const stepUpCard = stepUpCards.find((card) => card.id === plannedBanner.primary_card) ?? stepUpCards[0] ?? null
	const choosesStepUpCard = stepUpCards.length > 1

	/** The images cell, shared by the desktop grid and (via props) the card. */
	const imagesCell = (
		<BannerArt
			target={target}
			userStepUpSelectionData={userStepUpSelectionData}
			umaBannerData={umaBannerData}
			supportBannerData={supportBannerData}
			choice={
				choosesStepUpCard && stepUpCard
					? { chosenId: stepUpCard.id, onChoose: (cardId) => handlePrimaryCardChange(cardId) }
					: undefined
			}
		/>
	)
	// The pictures are the row's buttons there, so they can't also be a link.
	const imagesHref = choosesStepUpCard ? null : timelineHref

	// --- Odds ---
	// Which featured cards the strip is about: the row's saved choices, checked
	// against the banner (a stale id falls back rather than breaking). Null on a
	// step-up or an empty row, which have no featured cards to choose from.
	const chosenCards =
		target.type === "Uma" || target.type === "Support"
			? oddsCards(target, plannedBanner, constants)
			: null

	// The six percentages the strip shows, final: pity, funded reserved copies,
	// owned copies and the second card are all applied here, not in MLBChanceDisplay.
	//
	// A step-up's run on steps x 10 pulls at the pool rate, 1-in-10 slots on
	// steps 3 and 4, and a guaranteed pick on step 5 — none of which the
	// standard binomial over `pulls` would get right. Built from chargeableSteps
	// rather than the raw input so the odds and the carat deduction agree about
	// how many steps happened. See stepUpCopyDistribution. Only the climbs whose
	// pick is the strip's card are certain copies of it, and the reserved copies
	// are copies of the first climb's pick (stepUpReservedCards in the engine), so
	// they count for that card alone.
	//
	// An ordinary banner's run at its chosen card's own rate, which is 0.75%
	// only on a typical banner (utils/rateUpRates.ts). With a second card the
	// strip switches to "the first at its target, and the second at each
	// level". The reserved copies then join the 200-pull exchanges as one pot
	// of free copies, spent on the first card up to its target and then on
	// the second: a selector or a crystal buys whichever card still needs it.
	//
	// The target is the row's saved choice from the panel's toggle, else the
	// default for the banner type (one copy of an uma, MLB of a support).
	// Declared before `odds` because the maths reads it.
	//
	// Copies the player already owns go in per card, beside that pot and never
	// in it: an owned copy of the first card is no use to the second.
	//
	// The last pull of each real ten-pull has its own chance for an SR or an R
	// (lastPullRate). How many of those the row makes is the engine's to say,
	// since it depends on what pays for the pulls.
	const cardKind = target.type === "Support" ? "Support" : "Uma"
	const ownedOf = (cardId: number): number => ownedCopies.of(cardKind, cardId)
	const ownedPrimary = chosenCards?.primary ? ownedOf(chosenCards.primary.id) : 0
	const oddsGoal = oddsTarget(plannedBanner)
	const chargedSteps = resources.chargeableSteps ?? 0
	const firstPick = pickForClimb(stepUpSelections, 1)
	const reservedCountForStepUpCard = !stepUpCard || !firstPick || cardIdOf(firstPick) === stepUpCard.id
	const odds =
		!ladder
			? null
			: target.type === "StepUp"
			? shiftDistribution(
					stepUpCopyDistribution(
						chargedSteps,
						constants,
						certainCopiesOf(stepUpSelections, stepUpCard?.id ?? null, guaranteedCopies(chargedSteps))
					),
					reservedCountForStepUpCard ? fundedReservedCopies : 0
				)
			: chosenCards === null
				? null
				: chosenCards.primary && chosenCards.second
					? twoCardDistribution({
							pulls: plannedCount,
							rateA: chosenCards.primary.rate,
							rateB: chosenCards.second.rate,
							reservedCopies: fundedReservedCopies,
							targetA: oddsGoal.copies,
							priorPulls: alreadyMade,
							ownedA: ownedPrimary,
							ownedB: ownedOf(chosenCards.second.id),
							lastPulls: {
								count: resources.tenPulls,
								rateA: chosenCards.primary.lastPullRate,
								rateB: chosenCards.second.lastPullRate,
							},
						})
					: shiftDistribution(
							calculateCopyDistribution(
								plannedCount,
								chosenCards.primary?.rate ?? constants.rate_up_rate_3,
								alreadyMade,
								chosenCards.primary
									? { trials: resources.tenPulls, rate: chosenCards.primary.lastPullRate }
									: undefined
							),
							fundedReservedCopies + ownedPrimary
						)
	// What stands in the odds' place, from the charged number like a step-up's odds:
	// a scout's cards are certain, so they are counted, and a Stamp Banner has a
	// strip of its own.
	const noOddsText =
		target.type === "StepUp" && paid === "scout" ? guaranteedCardsText(chargedSteps, target.banner.card_type) : null
	const paidOdds =
		target.type === "StepUp" && paid === "stamp" ? (
			<StampChances pulls={chargedSteps} pool={target.banner.card_type} constants={constants} />
		) : noOddsText ? (
			<div className="w-full text-center text-sm font-semibold text-gray-100 @max-banner-table:py-2.5">{noOddsText}</div>
		) : null
	// Hover title of the strip: what is already in those numbers. Not on a
	// step-up, whose copies come from its own ladder.
	const oddsTitle = chosenCards?.primary
		? oddsIncludes({
				exchanges: pityExchanges(plannedCount, alreadyMade),
				duplicates: fundedReservedCopies,
				cards: [chosenCards.primary, ...(chosenCards.second ? [chosenCards.second] : [])].map(
					(card) => ({ name: card.name, owned: ownedOf(card.id) })
				),
			})
		: undefined

	// Open/closed is view state, like the note's: it is not part of the plan and
	// must not trigger a save. One flag drives both form factors. Remembered per
	// banner until a reload, so a trip to another page doesn't fold it away.
	const viewKey = hasBanner ? `${target.type}-${target.banner.id}` : null
	const [oddsPanelOpen, setOddsPanelOpen] = useRememberedOpen(viewKey && `odds-${viewKey}`)
	// The note's flag (the row options strip), here beside the odds flag because
	// the desktop drawer below reads both. Same rules: view state, never saved.
	const [noteOpen, setNoteOpen] = useRememberedOpen(viewKey && `note-${viewKey}`)

	// On desktop the row options and the odds picker are ONE drawer under the
	// row (board "Consolidate Notes and banner odds into one menu", 2026-11-05):
	// the note button and the odds caption both open it, and either closes it.
	// The phone card keeps two separate panels, so it keeps the two flags'
	// own toggles; only the desktop buttons get this one.
	const drawerOpen = noteOpen || oddsPanelOpen
	const toggleDrawer = (openThis: (open: boolean) => void) => () => {
		if (drawerOpen) {
			setNoteOpen(false)
			setOddsPanelOpen(false)
		} else {
			openThis(true)
		}
	}

	// Every banner with a rate-up card gets the caption and the panel: even with
	// one card there are the copies you own to set. Only a banner with more than
	// one has a card to pick.
	const canChooseCards =
		chosenCards !== null && chosenCards.primary !== null && chosenCards.cards.length > 1

	const handlePrimaryCardChange = (id: number): void => {
		const previous = chosenCards?.primary?.id ?? null
		setUserPlannedBannerData(
			updateBannerInList((banner) => ({
				...banner,
				primary_card: id,
				// Picking the second card as the first swaps the two, so two-card
				// odds stay on instead of quietly pairing a card with itself.
				second_card: banner.second_card === id ? previous : banner.second_card,
			}))
		)
	}

	const handleSecondCardChange = (id: number | null): void => {
		setUserPlannedBannerData(
			updateBannerInList((banner) => ({ ...banner, second_card: id }))
		)
	}

	// The toggle's pick: 1 or MAX_COPIES. Saved on the row like the card ids,
	// so the caption, the cell prefixes and the numbers all follow one value.
	const handleTargetChange = (copies: number): void => {
		setUserPlannedBannerData(
			updateBannerInList((banner) => ({ ...banner, primary_target: copies }))
		)
	}

	// Set only while the strip shows joint odds: the first card's target cell,
	// which MLBChanceDisplay prefixes onto every label ("MLB & 1LB", "1x & 2x").
	const pairedTopLabel =
		canChooseCards && chosenCards.second ? oddsGoal.label : undefined

	// --- Simulator ---
	// Loaded by hand on the press, not with lazy(): a file that doesn't arrive
	// must leave the page standing. Held here, beside both layouts, so a phone
	// turned on its side doesn't hide the open window's own card.
	const [simulator, setSimulator] = useState<{ Window: typeof PullSimulator } | null>(null)
	// A paid row by the steps or scouts it is charged for, and only a kind the simulator
	// knows (simulatedKind). The rules of every kind are utils/simulateRow.ts's.
	const canSimulate =
		target.type === "StepUp"
			? chargedSteps > 0 && simulatedKind(target.banner) !== null
			: chosenCards?.primary != null && plannedCount > 0
	const openSimulator = () => {
		loadPullSimulator().then(
			(module) => setSimulator({ Window: module.PullSimulator }),
			() => toast.error("The simulator didn't load. Try again.")
		)
	}
	const renderSimulateButton = (className: string) =>
		canSimulate ? (
			<button
				type="button"
				aria-haspopup="dialog"
				onClick={openSimulator}
				className={`btn ${className}`}
			>
				<Dices aria-hidden="true" />
				Simulate
			</button>
		) : undefined

	// Uma rows only: a support card is chased to MLB, where the same figure is
	// the exchange's 400. Not on a two-card row, whose odds are about the pair,
	// nor for a ★2 or ★1, whose chance changes on a ten-pull's last pull, so the
	// answer would depend on what pays for the pulls.
	const halfBy =
		target.type === "Uma" && chosenCards?.primary?.rarity === 3 && !chosenCards.second
			? halfByPull({
					rate: chosenCards.primary.rate,
					alreadyMade,
					copiesInHand: fundedReservedCopies + ownedPrimary,
				})
			: null
	/**
	 * The odds panel's last line on the phone card, the right end of the Odds title in
	 * the drawer. Only the drawer's has Simulate: a phone's odds can be hidden, so there
	 * the button is in the row's options, one place for every kind of row.
	 */
	const renderOddsActions = (withSimulate: boolean) =>
		halfBy !== null || (withSimulate && canSimulate) ? (
			<div className="flex items-center gap-3">
				{halfBy !== null && (
					<span
						title={`Half the players pulling for ${chosenCards?.primary?.name} have a copy by then`}
						className="whitespace-nowrap text-[13px] font-semibold tabular-nums text-gray-100"
					>
						Half by pull {halfBy}
					</span>
				)}
				{withSimulate && renderSimulateButton("btn-sm")}
			</div>
		) : undefined

	const renderOddsCaption = (open: boolean, onToggle: () => void) =>
		chosenCards?.primary ? (
			<OddsCaption
				primary={chosenCards.primary}
				second={chosenCards.second}
				canChoose={canChooseCards}
				targetLabel={oddsGoal.label}
				open={open}
				onToggle={onToggle}
			/>
		) : choosesStepUpCard && stepUpCard ? (
			// The pictures choose, so here the name is only a name.
			<p className="truncate bg-gray-600 px-1 text-center text-[10px] leading-3 text-gray-100">
				{oddsCaptionText(stepUpCard, null, "")}
			</p>
		) : undefined
	const hasOddsCaption = Boolean(chosenCards?.primary) || choosesStepUpCard

	const renderOddsPanel = (className: string, layout: "inline" | "stacked" = "inline") =>
		chosenCards?.primary ? (
			<OddsCardsPanel
				cards={chosenCards.cards}
				primary={chosenCards.primary}
				second={chosenCards.second}
				target={oddsGoal}
				targetChoices={oddsTargetChoices(plannedBanner)}
				onPrimaryChange={handlePrimaryCardChange}
				onSecondChange={handleSecondCardChange}
				onTargetChange={handleTargetChange}
				ownedOf={ownedOf}
				onOwnedChange={(cardId, copies) => ownedCopies.set(cardKind, cardId, copies)}
				copyLabels={oddsLabels(plannedBanner)}
				groupByRarity={target.type === "Support"}
				layout={layout}
				action={layout === "inline" ? renderOddsActions(false) : undefined}
				className={className}
			/>
		) : null

	// Which options get the gold wash. An option already in the calculator keeps
	// its greying instead: it is no longer a suggestion.
	const isWashedOption = (option: BannerOption): boolean =>
		isRecommendedBanner(option.value, bannerType) &&
		!alreadyPlannedBannerKeys.has(optionKey(option))

	const pickableBanners = targetBannerData.filter((banner) => isSelectableBanner(banner, countedFrom))
	// A paid row's list is one pool's, all its kinds together, so each option says which it is.
	const tagsKinds = isStepUp && paidKindsIn(pickableBanners as BannerStepUp[]).length > 1
	const selectWords = bannerSelectWords(bannerType, paidPool)
	const renderBannerSelect = (styles: import("react-select").StylesConfig<BannerOption, false>) => (
		<PickerSelect<BannerOption>
			sheetTitle={selectWords.sheetTitle}
			sheetOption={(option, label, near) => <BannerSheetOption banner={option.value} type={bannerType} label={label} drawArt={near} />}
			className="w-full"
			styles={withRecommendedOption<BannerOption>(
				{
					...styles,
					menuPortal: (base) => ({ ...base, zIndex: 9999 })
				},
				isWashedOption
			)}
			menuPortalTarget={document.body}
			menuPosition="fixed"
			// Phrased as the action, not as a heading. "Target Support Banner" is a
			// noun phrase and read as this card's title rather than as an empty
			// field waiting to be filled — the same thing the transparent control
			// styling was doing (see mobileBannerSelectStyles).
			placeholder={selectWords.placeholder}
			value={
				currentBanner
					? { value: currentBanner, label: currentBanner.name, key: currentBanner.id }
					: null
			}
			onChange={handleBannerSelect}
			// Its name, or anything on it: an uma's or card's name or game ID
			// (bannerSearchTerms), matched the site's one way (nameMatches).
			filterOption={(option, input) =>
				nameMatches(input, option.label, ...bannerSearchTerms(option.data.value, bannerType, nicknames))
			}
			formatOptionLabel={(option, { context }) => {
				const planned = alreadyPlannedBannerKeys.has(optionKey(option))
				const name = (
					<span className={planned ? "text-gray-500" : ""}>
						{/* The same mark in the open menu and on the chosen value. */}
						{isRecommendedBanner(option.value, bannerType) && (
							<RecommendedMark muted={planned} />
						)}
						{option.label}
						{planned && <span className="ml-1 text-xs">(in calculator)</span>}
					</span>
				)
				// Not on the chosen value: the row's badge says it.
				if (!tagsKinds || context === "value") return name
				return <PaidOptionLabel banner={option.value}>{name}</PaidOptionLabel>
			}}
			options={pickableBanners.map((banner) => ({
				value: banner,
				label: banner.name,
				key: banner.id
			}))}
		/>
	)

	const bannerSelect = layouts.table && renderBannerSelect(
		compactSelectStyles as import("react-select").StylesConfig<BannerOption, false>
	)
	const mobileBannerSelect = layouts.card && renderBannerSelect(
		mobileBannerSelectStyles as import("react-select").StylesConfig<BannerOption, false>
	)

	const dateDisplay = bannerTimeline ? (
		<div className="flex flex-col gap-0.5">
			{/* ALWAYS one per line, at every card width. Side by side these two want
			    ~234px and the card's date track can only spare ~150 of a 390px
			    viewport, which used to push "End: …" out under the pulls field —
			    and a range that reads down at one width and across at the next is
			    harder to scan than one that always reads down. The desktop table
			    stacks them too; it renders its own pair, not this. */}
			<div className="flex flex-col text-xs leading-snug text-gray-400 @max-[18rem]:text-[11px]">
				<div>Start: <span className="text-gray-100">{formatDate(bannerTimeline.start_date)}</span></div>
				<div>End: <span className="text-gray-100">{formatDate(bannerTimeline.end_date)}</span></div>
				{countDateLine && <div title={COUNT_DATE_TITLE}>{countDateLine}</div>}
			</div>
			{isStepUp && stepUpCutoff && (
				// Phone cards have vertical room the h-16 desktop track does not, so
				// the cutoff is spelled out here and rides the images chip there.
				<div className="text-xs text-gray-400" title={stepUpCutoffHint}>
					JP cutoff: <span className="text-gray-100">{formatDate(stepUpCutoff)}</span>
				</div>
			)}
		</div>
	) : (
		<span className="text-xs text-gray-600">–</span>
	)

	// The pull ceiling, rendered beside the pulls field rather than in the strip
	// below — see MobileBannerCard's `maxCount`. Built from derivedStats[3] rather
	// than from `maxPossiblePulls` directly so the step-up relabel (Max Pulls →
	// Max Steps) keeps happening in exactly one place.
	//
	// The value sits in its own h-9 box so its baseline lands where the adjacent
	// input's does; without it the pair floats above a field twice its height.
	const maxCountCell = (
		<div title={derivedStats[3].title} className="flex min-w-0 flex-col items-center">
			<span className="banner-stat-box-label mb-0.5 whitespace-normal">{derivedStats[3].label}</span>
			<span data-figure="" className={`banner-stat-box-value flex h-9 items-center ${derivedStats[3].valueClass ?? ""}`}>
				{derivedStats[3].value}{null}
			</span>
		</div>
	)

	// One of the card's three stat boxes. The label may wrap ("Free/Tickets/Paid"
	// is the long one) rather than being clipped: a ~320px card gives each box
	// about 93px, which is the width that label wants exactly. Growing the row
	// there beats truncating a label that names what the number under it means.
	//
	// On a wide card (`@card-wide:`) the boxes stand beside "Max Pulls", so they
	// take maxCountCell's own shape above: the same label gap and the same h-9
	// value box, which puts all four labels and values on one line.
	const mobileStatCell = (stat: typeof derivedStats[number], index: number) => (
		<div
			key={stat.label}
			title={stat.title}
			className={`flex min-w-0 flex-col items-center justify-center px-1 py-1.5 text-center${index < 2 ? " border-r border-gray-700" : ""}`}
		>
			<span className="banner-stat-box-label whitespace-normal @card-wide:mb-0.5">{stat.label}</span>
			<span data-figure="" className={`banner-stat-box-value @card-wide:flex @card-wide:h-9 @card-wide:items-center ${stat.valueClass ?? ""}${opensClass(index)}`}>{stat.value}{null}</span>
		</div>
	)

	// ONE stats node, drawn once and placed by MobileBannerCard: its own band
	// under the dates on a phone, between the dates and Max Pulls on a wide card.
	// Three boxes, not four: the fourth (Max Pulls / Max Steps) is maxCountCell.
	//
	// Edge to edge, with no inset card or border of its own, so it reads as part
	// of the card's bands instead of a panel floating inside one.
	//
	// Flat gray as a band on a row left out of the projection, like the odds below.
	// Not on a wide card: there it shares a line with the dates and Max Pulls,
	// which keep their colours, and the row's "Not counted" line says it already.
	const cardStats = (
		<div
			className={`grid grid-cols-3${breakdownOpener ? " cursor-pointer" : ""}${excluded ? " @max-card-wide:[&_*]:text-gray-400!" : ""}`}
			{...breakdownOpener}
		>
			{derivedStats.slice(0, 3).map(mobileStatCell)}
		</div>
	)

	const cardOdds = (
		<div className={`border-t border-gray-700${excluded ? " [&_*]:text-gray-400!" : ""}`}>
			{odds ? (
				<>
					{/* The fold switch. Its own thin bar rather than a button on the
					    caption: the caption only exists on a banner with a card to
					    choose, and its chevron already opens the card picker. Folded,
					    this bar is all that is left of the odds, about 20px against
					    the strip's 45 to 58. */}
					<button
						type="button"
						onClick={phoneOdds.toggle}
						aria-expanded={!phoneOdds.hidden}
						title={phoneOdds.hidden ? "Show the odds on every card" : "Hide the odds on every card"}
						className="flex w-full items-center justify-center gap-1 bg-gray-800/60 py-0.5 text-[10px] font-medium text-gray-400 transition hover:text-gray-200"
					>
						{phoneOdds.hidden ? "Show odds" : "Hide odds"}
						<ChevronDown
							aria-hidden="true"
							className={`h-3 w-3 fold-arrow ${phoneOdds.hidden ? "" : "rotate-180"}`}
						/>
					</button>
					<Fold isOpen={!phoneOdds.hidden}>
						<MLBChanceDisplay
							plannedBanner={plannedBanner}
							values={odds}
							header={renderOddsCaption(oddsPanelOpen, () => setOddsPanelOpen((open) => !open))}
							pairedWith={pairedTopLabel}
							title={oddsTitle}
						/>
					</Fold>
				</>
			) : paidOdds ?? (
				<div className="py-2.5 text-center text-xs text-gray-500">Select a banner</div>
			)}
		</div>
	)

	// WCAG 1.4.1 — color can't be the only carrier of this state. The same
	// information goes out as a tooltip and, for the failure case, as
	// aria-invalid, so it survives colorblindness and screen readers.
	//
	// Both kinds say the same three things — unaffordable, cleanly completed,
	// or stranded part-way — about different units, so the wording is per kind
	// while the states are shared.
	const unit = paidUnit(plannedBanner.banner_step_up)
	const countStatusHint = isStepUp
		? paidCountHint(paid, countStatus, stepUpperBound)
		: countStatus === "over"
		? `More pulls than you can afford here (max ${pullUpperBound})`
		: countStatus === "ok"
		? `On a pity threshold (a multiple of ${PULLS_PER_PITY_COPY} pulls)`
		: `Not on a pity threshold (a multiple of ${PULLS_PER_PITY_COPY} pulls)`

	const countLabel = `Number of ${isStepUp ? unit.many : "pulls"}`

	// --- Note ---
	// Open/closed is view state: it is not part of the plan and must not trigger
	// a save. One flag drives both form factors, since only one of the card and
	// the table row is ever visible.
	const note = plannedBanner.note ?? ""

	const handleNoteCommit = (nextNote: string): void => {
		setUserPlannedBannerData(
			updateBannerInList((banner) => ({ ...banner, note: nextNote }))
		)
	}

	// --- Row options ---
	// The panel the note button opens now holds the row's overrides too. Each
	// change is a partial row merged in, the same way the note commits.
	const handleRowOptionsChange = (change: RowOptionsChange): void => {
		setUserPlannedBannerData(updateBannerInList((banner) => ({ ...banner, ...change })))
	}

	// "Pulled so far" and "Free pulls left" only mean something while the banner runs: today, or on
	// the day the balances are from.
	const runsAt = (at: Date): boolean =>
		!!bannerTimeline?.start_date &&
		!!bannerTimeline.end_date &&
		new Date(bannerTimeline.start_date) <= at &&
		!endedBefore(new Date(bannerTimeline.end_date), at)
	const isLive = runsAt(currentDate) || runsAt(countedFrom)

	// "Update to today": what is left of the banner from the moment it is
	// pressed, or from the day the balances are from when one is set. Only
	// then, never by itself: a figure that recounts on its own
	// shrinks a plan nobody touched.
	const bannerFreePulls = target.type === "Uma" || target.type === "Support" ? target.banner.free_pulls : 0
	// A daily number on a row switches daily paid pulls ON over the projection
	// setting (rowSpendSettings), so it is only filled where the row uses them.
	const usesDailyPulls =
		!isStepUp && resources.dailyPullDays > 0 && rowSpendSettings(plannedBanner, userStatsData).discountedPaidPulls
	const handleUpdateToToday = (): void => {
		if (!bannerTimeline) return
		const now = balanceDate(userStatsData) ?? new Date()
		// The days left are the ones up to the date the row is counted to.
		const window = { ...bannerTimeline, end_date: countDate?.toISOString() ?? bannerTimeline.end_date }
		handleRowOptionsChange({
			...(bannerFreePulls > 0 ? { free_pulls_left: freePullsLeftAt(bannerFreePulls, bannerTimeline, now) } : {}),
			...(usesDailyPulls
				? {
						// Never above the player's own limit: five a banner is
						// still five with eighteen days to go.
						daily_pulls_to_use: Math.min(
							dailyPullsLeftAt(window, now),
							resources.dailyPullDays,
							rowDailyPullLimit(plannedBanner) ?? Infinity
						),
				  }
				: {}),
		})
	}
	const canUpdateToToday = runsAt(countedFrom) && !isStepUp && (bannerFreePulls > 0 || usesDailyPulls)

	// A guest has no Collection to record in, and the game's list has no Select Step-Up yet.
	const recordHref =
		signedIn && bannerHasEnded && (target.type === "Uma" || target.type === "Support")
			? pullRecordHref(target.type === "Uma" ? "uma" : "support", target.banner.id, alreadyMade)
			: undefined

	// The "set my pulls" shortcuts. Built from the same odds the strip shows
	// (the chosen card's own rate, pulls already made, funded reserved and owned copies),
	// so a shortcut can never land on a count whose strip disagrees with it.
	// The chance buttons chase oddsGoal, the target the strip's caption names.
	// The rate falls back exactly as the strip's does, for the same banner.
	// TO DO before SHOW_PULL_SHORTCUTS goes on: pullsForChance knows one rate, so
	// for an SR or an R (lastPullRate) it would not match the strip.
	const shortcutRate = chosenCards
		? chosenCards.primary?.rate ?? constants.rate_up_rate_3
		: undefined
	const pullShortcuts: PullShortcut[] = []
	if (
		SHOW_PULL_SHORTCUTS &&
		!isStepUp &&
		hasBanner &&
		!bannerHasEnded &&
		shortcutRate !== undefined
	) {
		const toExchange = pullsToNextExchange(alreadyMade, plannedCount)
		pullShortcuts.push({
			label: `Next exchange (${toExchange})`,
			pulls: toExchange,
			title: `Sets ${toExchange} pulls, enough for one more 200-pull exchange.`,
		})
		for (const chance of [0.5, 0.9]) {
			const pulls = pullsForChance({
				copies: oddsGoal.copies,
				chance,
				rate: shortcutRate,
				alreadyMade,
				guaranteed: fundedReservedCopies + ownedPrimary,
			})
			// 0 means the copies in hand already cover the target: nothing to set.
			if (pulls === 0) continue
			const percent = `${chance * 100}%`
			pullShortcuts.push({
				label: `${percent} at ${oddsGoal.label} (${pulls})`,
				pulls,
				title: `The fewest pulls for a ${percent} chance of ${oddsGoal.label}.`,
			})
		}
	}

	// Same factory shape as renderReservedInput below: the two form factors
	// differ only in the button's box, never in its state.
	// The desktop row passes the drawer's state and toggle (toggleDrawer above).
	const renderNoteButton = (
		className: string,
		open = noteOpen,
		onToggle = () => setNoteOpen((value) => !value)
	) => (
		<BannerNoteButton
			note={note}
			hasOptions={hasRowOptions(plannedBanner)}
			open={open}
			onToggle={onToggle}
			// A row with no banner chosen is never saved (toBannerPayload drops
			// it), so a note typed on it would vanish on reload.
			disabled={!hasBanner}
			className={className}
		/>
	)
	// `desktop` draws the one drawer: open with either flag, and the odds picker
	// at the end of the options row instead of in a strip of its own.
	const renderNoteEditor = (className: string, desktop = false) =>
		<Fold isOpen={(desktop ? drawerOpen : noteOpen) && hasBanner}>{() => (
			<RowOptionsPanel
				aside={desktop ? renderOddsPanel("", "stacked") : undefined}
				asideAction={desktop ? renderOddsActions(true) : undefined}
				layout={desktop ? "columns" : "wrap"}
				preferAbove={isLastRow}
				plannedBanner={plannedBanner}
				isStepUp={isStepUp}
				ticketKind={bannerType === "Support" ? "support" : "uma"}
				ticketsSpent={resources.ticketsSpent}
				bannerFreePulls={bannerFreePulls}
				hasDates={Boolean(bannerTimeline?.start_date && bannerTimeline.end_date)}
				dailyPullDays={resources.dailyPullDays}
				dailyPullsAllowed={resources.dailyPullsAllowed}
				isLive={isLive}
				onUpdateToToday={canUpdateToToday ? handleUpdateToToday : undefined}
				balancesAt={balancesAt}
				onBalancesFromNow={
					calculator
						? () => calculator.setUserStatsData((stats) => stats && { ...stats, balances_at: balancesFromNow() })
						: undefined
				}
				recordHref={recordHref}
				// In the drawer only a paid row's is here: it has no Odds title to hold it.
				simulateButton={
					desktop
						? isStepUp && renderSimulateButton("btn-sm")
						: renderSimulateButton("min-h-11 basis-full @card-wide:basis-auto")
				}
				pullShortcuts={pullShortcuts}
				onChange={handleRowOptionsChange}
				onSetPulls={handlePullCountChange}
				className={className}
			>
				<BannerNoteEditor
					note={note}
					bannerName={bannerName}
					onCommit={handleNoteCommit}
					fill={desktop}
				/>
			</RowOptionsPanel>
		)}</Fold>

	// Shown whether or not the panel is open: a row that spends nothing looks
	// like any other row otherwise, and the later rows' numbers depend on it.
	const renderExcludedNotice = (className: string) =>
		excluded && hasBanner ? (
			<div className={`text-xs text-gray-400 ${className}`}>
				Not counted: this banner spends nothing, so the banners after it don't see it.
			</div>
		) : null

	const handleReservedChange = (copies: number): void => {
		// Whole and non-negative via NumberField, and deliberately NOT capped at
		// what's affordable — an over-reserve is shown, not prevented.
		setUserPlannedBannerData(
			updateBannerInList((banner) => ({ ...banner, reserved_copies: copies }))
		)
	}

	// WCAG 1.4.1 again — the red state also travels as a tooltip and aria-invalid.
	//
	// The first branch explains the one shortfall the user can fix from another
	// page: a purchased selector pays only for the card picked for it, so one
	// with no pick yet funds nothing. A title attribute cannot hold a link, so
	// the copy names the page instead.
	const reservedHint =
		!ladder
			? undefined
			: reservedStatus === "over" && resources.unpickedSelectorTickets > 0
			? "You have a selector with no card picked. Pick one on the Selectors page to use it here."
			: reservedStatus === "over"
			? `${reservedFunding.unfunded} more ${
					reservedFunding.unfunded === 1 ? "copy" : "copies"
				} than you have selectors or crystals for`
			: fundedReservedCopies > 0
			? `${reservedFunding.selectors} from selectors, ${reservedFunding.crystals} from SSR crystals`
			: bannerType === "Uma"
			? "Copies taken with an uma selector instead of pulling"
			: "Copies taken with a support selector or SSR crystal instead of pulling"

	// The pad's "Limit" chip jumps to what the step-up SELLS (max_steps), not to
	// what the carats can pay for: going past the budget is shown as a red field
	// rather than prevented (the same rule handlePullCountChange above is written
	// to preserve). Infinity until a banner is picked, which drops the chip.
	const stepLimit = target.type === "StepUp" ? target.banner.max_steps : Infinity

	const countChips = paid === "scout"
		? buildScoutChips(stepLimit)
		: paid === "stamp"
		? buildStampChips(stampGoals(constants))
		: buildCountChips({
				rowType: bannerType,
				stepLimit,
				pullsPerPity: PULLS_PER_PITY_COPY,
				stepsPerRound: STEPS_PER_ROUND,
				priorPulls: alreadyMade,
			})

	// ONE node, rendered by both the phone card and the desktop cell below. They
	// used to hold separate copies of the same NumberField with the same five
	// state-carrying attributes — precisely the drift renderReservedInput's
	// factory exists to prevent. Both want `w-14`, so a shared node does here
	// what that factory does there, and the stepper is wired up once.
	const pullsInput = (
		<CountStepper
			value={plannedCount}
			onChange={handlePullCountChange}
			chips={countChips}
			label={isStepUp ? unit.label : "Pulls"}
			preferAbove={isLastRow}
		>
			<NumberField
				value={plannedCount}
				className={`pull-count pull-input pull-input--${countStatus} w-14`}
				title={countStatusHint}
				ariaLabel={countLabel}
				ariaInvalid={countStatus === "over"}
				// The keyboard mirror of the pad's delta row. A step-up gets no
				// large step: its ladder tops out around 25, so there is no third
				// quantity for Ctrl to mean.
				step={paid === "stamp" ? PULLS_PER_STAMP_ROLL : 1}
				lot={paid === "stamp" ? PULLS_PER_STAMP_ROLL : 1}
				mediumStep={paid === "scout" ? 1 : isStepUp && ladder ? STEPS_PER_ROUND : 10}
				largeStep={coarsePullDelta(bannerType, PULLS_PER_PITY_COPY)}
				onChange={handlePullCountChange}
			/>
		</CountStepper>
	)
	// Parameterised by width rather than written out twice: the mobile card and
	// the desktop cell differ only in how wide they are, and the five attributes
	// that carry this field's state (status class, title, aria-label,
	// aria-invalid, disabled) must never drift between the two copies. Same
	// factory shape as renderBannerSelect above.
	const renderReservedInput = (widthClass: string) => (
		<div className={`flex ${widthClass} flex-col items-center gap-0.5`}>
			{/* A disabled field cannot take focus, so the pad never opens on a
			    row that has no copies to reserve. */}
			<CountStepper
				value={plannedBanner.reserved_copies}
				onChange={handleReservedChange}
				chips={copyChips}
				label="Copies"
				preferAbove={isLastRow}
			>
				<NumberField
					value={plannedBanner.reserved_copies}
					className={`pull-input pull-input--${reservedStatus} ${widthClass}`}
					title={reservedHint}
					ariaLabel="Copies obtained without pulling"
					ariaInvalid={reservedStatus === "over"}
					disabled={!hasBanner || !ladder}
					onChange={handleReservedChange}
				/>
			</CountStepper>
			{plannedBanner.reserved_copies > 0 && (
				// Abbreviated to fit the 5rem track. Widening it would push
				// --container-banner-table past the ceiling documented in
				// frontend/docs/ui-conventions.md, moving the card/table switch
				// point later for everyone. The full wording is in the title,
				// which this shares with the input.
				<span
					title={reservedHint}
					className={`text-[10px] leading-tight ${
						reservedStatus === "over" ? "status-over-text" : "text-gray-400"
					}`}
				>
					{reservedStatus === "over"
						? `${fundedReservedCopies}/${plannedBanner.reserved_copies}`
						: `${reservedFunding.selectors}s ${reservedFunding.crystals}c`}
				</span>
			)}
		</div>
	)

	return (
		<>
		{layouts.card && (
		<MobileBannerCard
			bannerType={bannerType}
			images={images}
			imagesSlot={isStepUp ? imagesCell : undefined}
			imagesHref={imagesHref}
			// Two pictures or more, featured or picked. One leaves the name room beside it.
			nameBelow={choosesStepUpCard || images.length > 1}
			bannerSelect={mobileBannerSelect}
			dates={dateDisplay}
			maxCount={maxCountCell}
			stats={cardStats}
			summary={cardOdds}
			notice={renderExcludedNotice("border-t border-gray-700 px-3 py-2")}
			pullsInput={pullsInput}
			reservedInput={renderReservedInput("w-14")}
			noteButton={renderNoteButton(
				"my-auto mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-(--tile-button-border) bg-black/10 transition hover:bg-black/25"
			)}
			oddsPanel={<Fold isOpen={oddsPanelOpen && !phoneOdds.hidden}>{() => renderOddsPanel("border-t border-gray-700 p-2")}</Fold>}
			noteEditor={renderNoteEditor("border-t border-gray-700 p-2")}
			onRemove={handleDeleteBannerClick}
			removeLabel="Delete banner"
			paid={paid}
			steps={plannedSteps(plannedBanner)}
			unpicked={!hasBanner}
		/>
		)}

		{/* Column widths come from .banner-grid (App.css), shared with the header
		    row and StagedBannerRow — never re-declare a width on a cell here. */}
		{layouts.table && (
		<div data-plan-row="" className="banner-grid hidden w-full items-stretch bg-gray-800 h-16 @banner-table:grid">
			{/* === Type badge (square block on left) === */}
			<BannerTypeBadge type={bannerType} paid={paid} unpicked={!hasBanner} steps={plannedSteps(plannedBanner)} />

			{/* === Images section === */}
			<div className="relative flex items-center justify-center gap-1.5 py-1 px-1">
				{/* The link carries the cell's own flex box so wrapping moves nothing.
				    An unselected row has no banner to link to and stays inert. */}
				{imagesHref ? (
					<Link
						to={imagesHref}
						title={`View ${bannerName} on the timeline`}
						className="flex items-center justify-center gap-1.5"
					>
						{imagesCell}
					</Link>
				) : (
					imagesCell
				)}
			</div>

			{/* === Banner select === */}
			<div className="flex items-center justify-center py-2 px-2">
				{bannerSelect}
			</div>

			{/* === Start / End Date === */}
			{/* A third line ("Count:") has to fit the same h-16 row and 6.75rem track,
			    so the cell drops a size and never wraps: at text-xs the widest font
			    broke the line in two and pushed it into the row below. */}
			<div
				className={`flex min-w-0 flex-col items-start justify-center px-1 py-2 text-gray-400 relative ${
					countDate ? "whitespace-nowrap text-[11px] leading-[15px] tracking-tight" : "gap-0.5 text-xs"
				}`}
			>
				<div className="absolute right-0 top-3 bottom-3 w-px bg-gray-700" />
				{bannerTimeline ? (
					<>
						<span>Start: <span className="text-gray-100">{formatDate(bannerTimeline.start_date)}</span></span>
						<span>End: <span className="text-gray-100">{formatDate(bannerTimeline.end_date)}</span></span>
						{countDateLine && <span title={COUNT_DATE_TITLE}>{countDateLine}</span>}
					</>
				) : (
					<span className="text-gray-600">–</span>
				)}
			</div>

			{/* === Derived Stats section === */}
			{/* px-1 and compact stat padding keep the four boxes within this tighter
			    track without clipping their labels. */}
			<div className={`flex min-w-0 items-center justify-center px-1 py-2 ${excluded ? "[&_*]:text-gray-400!" : ""}`}>
				{/* Same `derivedStats` list as the mobile card above — one strip
				    instead of 2x2, with rule dividers between the boxes. */}
				<div
					className={`flex items-stretch rounded-lg bg-gray-700 border border-gray-600 overflow-hidden w-full${breakdownOpener ? " cursor-pointer" : ""}`}
					{...breakdownOpener}
				>
					{derivedStats.map((stat, statIndex) => (
						<React.Fragment key={stat.label}>
							{statIndex > 0 && <div className="w-px bg-gray-600 self-stretch" />}
							<div title={stat.title} className="flex flex-col items-center justify-center px-1 py-1.5 flex-1">
								<span className="banner-stat-box-label">{stat.label}</span>
								<span data-figure="" className={`banner-stat-box-value ${stat.valueClass ?? ""}${opensClass(statIndex)}`}>{stat.value}{null}</span>
							</div>
						</React.Fragment>
					))}
				</div>
			</div>

			{/* === # Pulls section === */}
			<div className="flex items-center justify-center py-2 px-1 relative">
				<div className="absolute left-0 top-3 bottom-3 w-px bg-gray-700" />
				<div className="absolute right-0 top-3 bottom-3 w-px bg-gray-700" />
				{pullsInput}
			</div>

			{/* === Reserved copies === */}
			{/* py-0.5, not the py-2 its neighbours use. The input (h-11) plus the
			    2px gap and the 12.5px funding hint below it need 58.5px, and py-2
			    leaves only 48px inside this h-16 row — the hint would clip. py-0.5
			    gives 60px. Widening the TRACK instead is not an option; see the
			    ceiling on --container-banner-table in
			    frontend/docs/ui-conventions.md. */}
			<div className="flex items-center justify-center py-0.5 px-1 relative">
				<div className="absolute right-0 top-3 bottom-3 w-px bg-gray-700" />
				{renderReservedInput("w-14")}
			</div>

			{/* === MLB chance grid === */}
			{/* py-1 when the strip carries its caption line: strip (41px) plus
			    caption (13px) is 54px, and py-2 leaves only 48px inside this h-16
			    row. Same trade as the reserved cell's py-0.5 above. */}
			<div className={`flex items-center justify-center px-2 min-w-0 ${hasOddsCaption ? "py-1" : "py-2"} ${excluded ? "[&_*]:text-gray-400!" : ""}`}>
				{odds ? (
					<MLBChanceDisplay
						plannedBanner={plannedBanner}
						values={odds}
						header={renderOddsCaption(drawerOpen, toggleDrawer(setOddsPanelOpen))}
						pairedWith={pairedTopLabel}
						title={oddsTitle}
					/>
				) : paidOdds ?? (
					<div className="w-full text-center text-xs text-gray-500">Select a banner</div>
				)}
			</div>

			{/* === Note + delete === */}
			{/* Stacked in the ONE 2.5rem track. The note button gets no track of its
			    own because the fixed tracks already sum to the table's minimum width
			    (see the ceiling on --container-banner-table in
			    frontend/docs/ui-conventions.md); halving this h-16 cell still leaves
			    two 40x32px targets. */}
			<div className="flex flex-col">
			{renderNoteButton(
				"flex flex-1 items-center justify-center border-l border-b border-gray-700 bg-gray-800 transition hover:bg-gray-700 cursor-pointer",
				drawerOpen,
				toggleDrawer(setNoteOpen)
			)}
			<button
				onClick={handleDeleteBannerClick}
				aria-label="Delete banner"
				title="Delete banner"
				className="banner-delete-btn flex-1"
			>
				<TrashIcon />
			</button>
			</div>
		</div>
		)}

		{/* The drawer (row options, the odds picker and the note), as a strip
		    under the table row. Outside the grid so the row keeps its fixed h-16
		    and the columns stay aligned; the motion.div around each row
		    (CaratCalculator) animates the height change. */}
		{layouts.table && renderExcludedNotice(
			"hidden @banner-table:block border-t border-gray-700 bg-gray-800 px-3 py-1.5"
		)}
		{layouts.table && renderNoteEditor(
			`fields-on-card hidden @banner-table:flex border-t border-gray-700 bg-gray-800 px-3 py-2 ${ROW_DRAWER_CLASS[bannerType]}`,
			true
		)}

		{/* The same numbers the strip was worked out from, so the two can't differ. */}
		{simulator && canSimulate && (
			<simulator.Window
				bannerName={bannerName}
				row={{
					plannedBanner,
					resources,
					fundedReservedCopies,
					ownedCopies,
					constants,
					userStepUpSelectionData,
					umaBannerData,
					supportBannerData,
				}}
				odds={odds}
				caption={
					canChooseCards && chosenCards.primary
						? oddsCaptionText(chosenCards.primary, chosenCards.second, oddsGoal.label)
						: undefined
				}
				pairedWith={pairedTopLabel}
				certain={noOddsText}
				onClose={() => setSimulator(null)}
			/>
		)}
		</>
	)
}
