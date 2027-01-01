import type {
	UserPlannedBanner,
	BannerUma,
	BannerSupport,
	BannerStepUp
} from "../../types"
import { useState } from "react"
import { Link } from "react-router-dom"
import type { SingleValue } from "react-select"
import { toast } from "sonner"
import { MobileBannerCard } from "./MobileBannerCard"
import { RecommendedMark } from "./RecommendedMark"
import { NumberField } from "../NumberField"
import { PickerSelect } from "../PickerSelect"
import { BannerSheetOption, PaidOptionLabel, bannerSelectWords } from "./BannerSheetOption"
import { PaidPoolChoice, PaidTypeFilter } from "./PaidBannerChoice"
import { CountStepper } from "./CountStepper"
import { buildCopyChips, buildCountChips, buildScoutChips, buildStampChips, coarsePullDelta } from "../../utils/countChips"
import {
	compactSelectStyles,
	mobileBannerSelectStyles,
	withRecommendedOption,
} from "../../utils/reactSelectStyles"
import { formatDate } from "../../utils/dateFormat"
import { timelineFocusHref } from "../../utils/timelineFocus"
import {
	bannerSearchTerms,
	bannerKey,
	bannerTargetFields,
	bannersForRowType,
	choosePaidPool,
	getPullCountStatus,
	getPaidCountStatus,
	paidCountHint,
	isRecommendedBanner,
	isSelectableBanner,
	plannedBannerKey,
	plannedBannerRowType,
	plannedBannerTarget,
	plannedBannerTimeline,
	plannedPaidPool,
	plannedSteps,
} from "../../utils/bannerHelpers"
import { nameMatches } from "../../utils/searchText"
import type {
	BannerKey,
	BannerRowType,
	PlannableBanner,
} from "../../utils/bannerHelpers"
import { STEPS_PER_ROUND } from "../../utils/stepUpLadder"
import { hasLadder, paidKind, paidKindsIn, paidUnit, poolLabel } from "../../utils/paidBanner"
import type { PaidKind, PaidPool } from "../../utils/paidBanner"
import { PULLS_PER_STAMP_ROLL, stampGoals, wholeStampPulls } from "../../utils/stampBanner"
import { PULLS_PER_PITY_COPY } from "../../utils/probabilityCalculations"
import { ExtraCardsBadge } from "./ExtraCardsBadge"
import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import { BannerTypeBadge } from "./BannerTypeBadge"
import { TrashIcon } from "./TrashIcon"
import { FramedCard } from "../FramedCard"
import { cardFrameArt } from "../../utils/cardFrame"
import type { CalculationConstants } from "../../types/constants"
import { useCalculatorDataSafe } from "../../services/CalculatorContext"
import { projectionAnchor } from "../../utils/projectionAnchor"

// Static, so built once rather than per render.
const copyChips = buildCopyChips()

interface StagedBannerRowProps {
	stagedBanner: UserPlannedBanner
	setStagedBanner: (banner: UserPlannedBanner) => void
	onConfirm: () => void
	onDiscard: () => void
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	stepUpBannerData: BannerStepUp[]
	userPlannedBannerData: UserPlannedBanner[]
	/** Every staged row, this one included — it filters itself out by tempId. */
	stagedBanners: UserPlannedBanner[]
	/** The admin's constants, for a Stamp Banner's pad. */
	constants: CalculationConstants
}

interface BannerOption {
	value: PlannableBanner
	label: string
	key: number
}

export const StagedBannerRow = ({
	stagedBanner,
	setStagedBanner,
	onConfirm,
	onDiscard,
	umaBannerData,
	supportBannerData,
	stepUpBannerData,
	userPlannedBannerData,
	stagedBanners,
	constants,
}: StagedBannerRowProps) => {
	// Search-only nicknames for the banner dropdown (utils/characterNicknames.ts).
	const calculator = useCalculatorDataSafe()
	const nicknames = calculator?.characterNicknames
	const target = plannedBannerTarget(stagedBanner)
	const bannerType: BannerRowType = plannedBannerRowType(stagedBanner)

	const isStepUp = bannerType === "StepUp"
	// See BannerRow: only a step-up has rounds, and copies to reserve.
	const paid = paidKind(stagedBanner.banner_step_up)
	const takesCopies = hasLadder(stagedBanner.banner_step_up)
	const unit = paidUnit(stagedBanner.banner_step_up)
	const paidPool = plannedPaidPool(stagedBanner)
	// A paid row asks this before it offers a list. Never on a row that came with
	// its banner, which has answered.
	const asksPool = isStepUp && !paidPool
	// Which kind of paid banner the list is narrowed to; null is all of them. It
	// narrows what is offered and nothing else, so a banner already picked stays.
	const [paidFilter, setPaidFilter] = useState<PaidKind | null>(null)
	// The person's favorite umas, drawn in the rainbow frame (FramedUma).
	const oshiIds = useOshiIds()

	const targetBannerData = bannersForRowType(bannerType, {
		umaBannerData,
		supportBannerData,
		stepUpBannerData,
	}, paidPool)

	// What can be picked goes by when the balances are from, as on a confirmed row.
	const countedFrom = projectionAnchor(calculator?.userStatsData ?? null).now

	const pickableBanners = targetBannerData.filter((banner) => isSelectableBanner(banner, countedFrom))
	// From the list itself, so the filter never offers a kind that opens an empty one.
	const paidKinds = isStepUp ? paidKindsIn(pickableBanners as BannerStepUp[]) : []
	const offeredBanners =
		isStepUp && paidFilter
			? pickableBanners.filter((banner) => paidKind(banner as BannerStepUp) === paidFilter)
			: pickableBanners

	// Match within the type namespace only. targetBannerData is already scoped to
	// bannerType, and uma/support ids are independent — comparing against the
	// other type's id could resolve to an unrelated banner of the same number.
	const selectedBannerId = target.type === "Empty" ? undefined : target.banner.id
	const currentBanner = targetBannerData.find((banner) => banner.id === selectedBannerId)

	// Banners this row can't take, and why: those already confirmed on the sheet,
	// plus those claimed by a *different* staged row. Without the second group,
	// two staged rows could hold the same banner all the way to the confirm
	// button, where the second one is rejected — the conflict is worth surfacing
	// in the select instead, while it's still cheap to fix.
	//
	// Keyed by type+id, never by bare id — uma and support banners have independent
	// primary keys, so a bare id would make an uma banner block its same-date
	// support counterpart (see plannedBannerKey).
	const unavailableBanners = new Map<BannerKey, "sheet" | "staged">()
	for (const planned of userPlannedBannerData) {
		const key = plannedBannerKey(planned)
		if (key) unavailableBanners.set(key, "sheet")
	}
	for (const staged of stagedBanners) {
		// This row's own selection is never a conflict with itself.
		if (staged.tempId === stagedBanner.tempId) continue
		const key = plannedBannerKey(staged)
		// "sheet" wins a tie — it's the more actionable of the two messages.
		if (key && !unavailableBanners.has(key)) unavailableBanners.set(key, "staged")
	}

	/** This row's select only ever offers banners of its own type. */
	const optionKey = (option: BannerOption): BannerKey =>
		bannerKey(bannerType, option.value.id)

	const handleBannerSelect = (option: SingleValue<BannerOption>): void => {
		if (!option) return
		const conflict = unavailableBanners.get(optionKey(option))
		if (conflict) {
			toast.error(
				conflict === "sheet"
					? "This banner is already in your calculator."
					: "This banner is already staged in another row."
			)
			return
		}
		// Setting one target clears the other two — exactly one may ever be set.
		setStagedBanner({
			...stagedBanner,
			...bannerTargetFields(bannerType, option.value),
			...(isStepUp && !hasLadder(option.value as BannerStepUp) ? { reserved_copies: 0 } : {}),
			...(isStepUp && paidKind(option.value as BannerStepUp) === "stamp" ? { number_of_pulls: wholeStampPulls(stagedBanner.number_of_pulls) } : {}),
		})
	}

	const handlePoolChoose = (pool: PaidPool): void => {
		if (pool === paidPool) return
		// The other pool may not sell the kind this was narrowed to.
		setPaidFilter(null)
		setStagedBanner(choosePaidPool(stagedBanner, pool))
	}

	const handlePullCountChange = (count: number): void => {
		setStagedBanner({ ...stagedBanner, number_of_pulls: count })
	}

	const handleReservedChange = (copies: number): void => {
		// Whole and non-negative via NumberField. It matters on this field in
		// particular: the value carries onto the sheet on confirm, where a
		// decimal would reach getExactProbability — which assumes integer trials.
		setStagedBanner({ ...stagedBanner, reserved_copies: copies })
	}

	const hasBanner = target.type !== "Empty"

	// A staged banner isn't on the sheet yet, so useBannerResources hasn't
	// projected an affordability bound for it. Infinity opts out of the "over"
	// state rather than inventing a limit — the field still flags on/off pity,
	// and the real red signal appears once the banner is added to the sheet.
	const countStatus = isStepUp
		? getPaidCountStatus(paid, stagedBanner.number_of_pulls, Infinity)
		: getPullCountStatus(stagedBanner.number_of_pulls, Infinity)
	const countStatusHint = isStepUp
		? paidCountHint(paid, countStatus, Infinity)
		: countStatus === "ok"
		? `On a pity threshold (a multiple of ${PULLS_PER_PITY_COPY} pulls)`
		: `Not on a pity threshold (a multiple of ${PULLS_PER_PITY_COPY} pulls)`
	// A paid row counts steps, scouts or pulls, and only its banner says which, so
	// there is nothing to type until it has one.
	const countWaits = isStepUp && !hasBanner
	const countLabel = `Number of ${isStepUp && !countWaits ? unit.many : "pulls"}`

	const images =
		target.type === "Uma"
			? target.banner.umas
			: target.type === "Support"
			? target.banner.support_cards
			: []

	// A staged step-up has no campaign lookup (no anniversaryEventData here) and
	// so no cutoff line — that arrives with the row once it is on the sheet. The
	// pool chip still stands in for the missing thumbnails.
	const stepUpChip = target.type === "StepUp" ? poolLabel(target.banner.card_type) : null

	// Same link as a confirmed row's — a staged row shows identical thumbnails
	// right above the sheet, and having only one of the two respond to a click
	// would read as a broken link rather than a deliberate distinction.
	const timelineHref = target.timeline
		? timelineFocusHref({ kind: "banner", id: target.timeline.id })
		: null

	const imagesCell =
		target.type === "StepUp" ? (
			target.banner.image ? (
				<img src={target.banner.image} alt={target.banner.name} className="thumb-banner" />
			) : (
				<span className="step-up-pool-chip text-sm font-bold leading-none text-step-up">{stepUpChip}</span>
			)
		) : (
			<>
				{target.type === "Uma"
					? target.banner.umas.slice(0, 2).map((uma) => (
							<FramedUma
								key={uma.id}
								src={uma.portrait ?? uma.image} layers={uma.portrait_layers} small={uma.portrait_layers_small}
								alt={uma.name}
								oshi={oshiIds.has(uma.id)}
								className="w-14"
							/>
						))
					: target.type === "Support"
						? target.banner.support_cards.slice(0, 2).map((card) => (
								<FramedCard key={card.id} card={cardFrameArt(card)} alt={card.name} className="h-14" />
							))
						: null}
				<ExtraCardsBadge hidden={images.length - 2} />
			</>
		)

	const bannerTimeline = plannedBannerTimeline(stagedBanner)

	// See BannerRow: an option that is unavailable here (in the calculator, or
	// staged in another row) keeps its greying and gets no gold wash.
	const isWashedOption = (option: BannerOption): boolean =>
		isRecommendedBanner(option.value, bannerType) &&
		!unavailableBanners.has(optionKey(option))

	const tagsKinds = paidKinds.length > 1 && !paidFilter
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
				const conflict = unavailableBanners.get(optionKey(option))
				const name = (
					<span className={conflict ? "text-gray-500" : ""}>
						{/* The same mark in the open menu and on the chosen value. */}
						{isRecommendedBanner(option.value, bannerType) && (
							<RecommendedMark muted={!!conflict} />
						)}
						{option.label}
						{conflict && (
							<span className="ml-1 text-xs">
								{conflict === "sheet" ? "(in calculator)" : "(staged)"}
							</span>
						)}
					</span>
				)
				// See BannerRow: the badge says it for the chosen one.
				if (!tagsKinds || context === "value") return name
				return <PaidOptionLabel banner={option.value}>{name}</PaidOptionLabel>
			}}
			options={offeredBanners.map((banner) => ({
				value: banner,
				label: banner.name,
				key: banner.id
			}))}
		/>
	)

	const bannerSelect = renderBannerSelect(
		compactSelectStyles as import("react-select").StylesConfig<BannerOption, false>
	)
	const mobileBannerSelect = renderBannerSelect(
		mobileBannerSelectStyles as import("react-select").StylesConfig<BannerOption, false>
	)

	const dateDisplay = bannerTimeline ? (
		// Always one per line, at every card width — same reason as BannerRow's.
		<div className="flex flex-col text-xs leading-snug text-gray-400 @max-[18rem]:text-[11px]">
			<div>Start: <span className="text-gray-100">{formatDate(bannerTimeline.start_date)}</span></div>
			<div>End: <span className="text-gray-100">{formatDate(bannerTimeline.end_date)}</span></div>
		</div>
	) : (
		<span className="text-xs text-gray-600">–</span>
	)

	// Wrapped rather than bare: MobileBannerCard's summary slot is edge-to-edge
	// now, and a button welded to the card's sides reads as a footer bar rather
	// than an action. The stats strip that fills this slot on a saved row wants
	// exactly the opposite, which is why the padding belongs to the caller.
	//
	// A full `p-3`, not `p-3 pb-0`: with no odds band under it this is the card's
	// last band, so the bottom gutter it used to borrow from `chanceDisplay` has
	// to come from here.
	const confirmButton = (
		<div className="p-3">
		<button
			onClick={onConfirm}
			disabled={!hasBanner}
			className="add-to-calculator-button flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md bg-green-700 px-3 py-2 text-sm font-semibold text-white transition hover:bg-green-600 disabled:cursor-not-allowed disabled:bg-gray-700! disabled:text-gray-400"
		>
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
				<polyline points="20 6 9 17 4 12" />
			</svg>
			Add to calculator
		</button>
		</div>
	)

	// ONE node, rendered by both the phone card and the desktop cell below —
	// same rule as BannerRow's pullsInput. This row used to declare the field
	// twice, which is how it came to be missing the pad and the keyboard steps
	// in both copies at once.
	//
	// Same chips as on the sheet: none of them reads the projection a staged
	// banner lacks. A step-up's "Limit" is what the banner sells, which is known
	// as soon as one is picked (Infinity until then drops the chip).
	const stepLimit = target.type === "StepUp" ? target.banner.max_steps : Infinity
	const pullsInput = (
		<CountStepper
			value={stagedBanner.number_of_pulls}
			onChange={handlePullCountChange}
			chips={
				paid === "scout"
					? buildScoutChips(stepLimit)
					: paid === "stamp"
					? buildStampChips(stampGoals(constants))
					: buildCountChips({
							rowType: bannerType,
							stepLimit,
							pullsPerPity: PULLS_PER_PITY_COPY,
							stepsPerRound: STEPS_PER_ROUND,
						})
			}
			label={isStepUp ? unit.label : "Pulls"}
		>
			<NumberField
				value={stagedBanner.number_of_pulls}
				className={`pull-count pull-input pull-input--${countStatus} w-14`}
				title={countStatusHint}
				ariaLabel={countLabel}
				disabled={countWaits}
				// The keyboard mirror of the pad's delta row, matching BannerRow
				// so a value typed while staged behaves as it will on the sheet.
				step={paid === "stamp" ? PULLS_PER_STAMP_ROLL : 1}
				lot={paid === "stamp" ? PULLS_PER_STAMP_ROLL : 1}
				mediumStep={paid === "scout" ? 1 : isStepUp && paid === "step_up" ? STEPS_PER_ROUND : 10}
				largeStep={coarsePullDelta(bannerType, PULLS_PER_PITY_COPY)}
				onChange={handlePullCountChange}
			/>
		</CountStepper>
	)
	// Always neutral, never ok/over. A staged banner isn't on the sheet, so
	// useBannerResources hasn't projected which of these copies a selector or a
	// crystal could actually pay for — the same reason pullStatus opts out of
	// "over" above. Colouring it here would be inventing a funding split. The
	// real one, and the "2s 1c" hint, appear once the banner is added.
	const renderReservedInput = (widthClass: string) => (
		<CountStepper
			value={stagedBanner.reserved_copies}
			onChange={handleReservedChange}
			chips={copyChips}
			label="Copies"
		>
			<NumberField
				value={stagedBanner.reserved_copies}
				className={`pull-input pull-input--neutral ${widthClass}`}
				title="Copies you'll take with a selector ticket or an SSR crystal instead of pulling. Whether you can afford them is shown once the banner is added to the calculator."
				ariaLabel="Copies obtained without pulling"
				disabled={!hasBanner || !takesCopies}
				onChange={handleReservedChange}
			/>
		</CountStepper>
	)

	return (
		<>
		<MobileBannerCard
			bannerType={bannerType}
			images={images}
			imagesSlot={isStepUp ? imagesCell : undefined}
			imagesHref={timelineHref}
			bannerSelect={mobileBannerSelect}
			paidChoice={
				isStepUp
					? {
							pool: <PaidPoolChoice pool={paidPool} onChoose={handlePoolChoose} size="card" />,
							filter: <PaidTypeFilter kinds={paidKinds} chosen={paidFilter} onChoose={setPaidFilter} size="card" />,
							asking: asksPool,
						}
					: undefined
			}
			dates={dateDisplay}
			summary={confirmButton}
			pullsInput={pullsInput}
			reservedInput={renderReservedInput("w-14")}
			onRemove={onDiscard}
			removeLabel="Discard staged banner"
			staged
			paid={paid}
			steps={plannedSteps(stagedBanner)}
			paidPool={paidPool}
			unpicked={!hasBanner}
		/>

		{/* Column widths come from .banner-grid + .banner-grid--staged (App.css),
		    shared with the staging header row — never re-declare a width on a cell
		    here. The staged variant drops the derived-stats column and gives its
		    width to the select, so this row has EIGHT cells where BannerRow has
		    nine. Pulls, copies, confirm and discard sit in the same tracks as the
		    sheet's pulls, copies, MLB odds and delete, so they line up with the
		    rows below. */}
		<div data-plan-row="" className={`banner-grid banner-grid--staged staged-surface hidden w-full items-stretch @banner-table:grid ${isStepUp ? "min-h-16" : "h-16"}`}>
			{/* === Type badge === */}
			<BannerTypeBadge type={bannerType} paid={paid} unpicked={!hasBanner} paidPool={paidPool} steps={plannedSteps(stagedBanner)} />

			{/* === Images section === */}
			<div className="relative flex items-center justify-center gap-1.5 py-1 px-1">
				{timelineHref ? (
					<Link
						to={timelineHref}
						// The banner's own name, as the select shows it: the timeline
						// card is shared with a concurrent uma banner and named after it.
						title={`View ${currentBanner?.name ?? "this banner"} on the timeline`}
						className="flex items-center justify-center gap-1.5"
					>
						{imagesCell}
					</Link>
				) : (
					imagesCell
				)}
			</div>

			{/* === Banner select === */}
			{/* A paid row's has a line above the select: uma or support, and which
			    kind. That line is the whole cell until the first is answered. */}
			{isStepUp ? (
				<div className="flex min-w-0 flex-col justify-center gap-1.5 p-2">
					<div className="flex items-center justify-between gap-2">
						<PaidPoolChoice pool={paidPool} onChoose={handlePoolChoose} size="row" />
						{!asksPool && <PaidTypeFilter kinds={paidKinds} chosen={paidFilter} onChoose={setPaidFilter} size="row" />}
					</div>
					{!asksPool && bannerSelect}
				</div>
			) : (
				<div className="flex items-center justify-center py-2 px-2">
					{bannerSelect}
				</div>
			)}

			{/* === Start / End Date === */}
			<div className="flex min-w-0 flex-col items-start justify-center gap-0.5 py-2 px-1 text-xs text-gray-400 relative">
				<div className="absolute right-0 top-3 bottom-3 w-px bg-gray-700" />
				{bannerTimeline ? (
					<>
						<span>Start: <span className="text-gray-100">{formatDate(bannerTimeline.start_date)}</span></span>
						<span>End: <span className="text-gray-100">{formatDate(bannerTimeline.end_date)}</span></span>
					</>
				) : (
					<span className="text-gray-600">–</span>
				)}
			</div>

			{/* === # Pulls section === */}
			{/* No left rule, unlike BannerRow's: this cell follows the dates here,
			    whose own right rule already draws that line, and two would read as
			    one 2px rule. */}
			<div className="flex items-center justify-center py-2 px-1 relative">
				<div className="absolute right-0 top-3 bottom-3 w-px bg-gray-700" />
				{pullsInput}
			</div>

			{/* === Reserved copies === */}
			{/* Keeps py-2, unlike BannerRow's cell: with no funding hint beneath
			    it there is nothing here that needs the extra 8px. */}
			<div className="flex items-center justify-center py-2 px-1 relative">
				<div className="absolute right-0 top-3 bottom-3 w-px bg-gray-700" />
				{renderReservedInput("w-14")}
			</div>

			{/* === Add to calculator button (in the sheet's MLB track) === */}
			{/* px-2, the MLB cell's own padding, so the button's edges land on the
			    odds box's edges in the rows below. */}
			<div className="flex min-w-0 items-center justify-center px-2 py-2">
				<button
					onClick={onConfirm}
					disabled={!hasBanner}
					className="add-to-calculator-button w-full h-full rounded-md bg-green-700 hover:bg-green-600 text-white font-semibold text-sm transition disabled:bg-gray-700! disabled:text-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
				>
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
						<polyline points="20 6 9 17 4 12" />
					</svg>
					Add to calculator
				</button>
			</div>

			{/* === Discard button === */}
			<button
				onClick={onDiscard}
				aria-label="Discard staged banner"
				title="Discard staged banner"
				className="banner-delete-btn"
			>
				<TrashIcon />
			</button>
		</div>
		</>
	)
}
