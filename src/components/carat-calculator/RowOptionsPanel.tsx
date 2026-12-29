import { useRef } from "react"
import { Link } from "react-router-dom"
import { CalendarCheck, ClipboardPen, NotebookPen, Percent, RotateCcw, SlidersHorizontal } from "lucide-react"
import type { ReactNode } from "react"
import { NumberField, OptionalNumberField } from "../NumberField"
import { ToggleSwitch } from "../ToggleSwitch"
import type { CountTo, PaidCaratUse, UserPlannedBanner } from "../../types"
import { BalanceDatePrompt } from "./BalanceDate"
import { useBalanceDateQuestion } from "../../hooks/useBalanceDateQuestion"
import { CountStepper } from "./CountStepper"
import { formatDate } from "../../utils/dateFormat"
import { plannedCountDate } from "../../utils/bannerHelpers"
import { PAID_COUNT_DAYS } from "../../utils/paidBanner"
import { dailyPullSteps, freePullSteps, pulledSoFarSteps, ticketSteps } from "../../utils/countChips"
import type { BoxSteps } from "../../utils/countChips"
import {
	MAX_ROW_COUNT,
	isCountTo,
	isPaidCaratUse,
	pullsAlreadyMade,
	rowCountTo,
	rowDailyPullLimit,
	rowFreePullsLeft,
	rowTicketLimit,
	withPulledSoFar,
} from "../../utils/rowOptions"

/**
 * The row options: per-row overrides of the projection's defaults, in the
 * strip that used to hold only the row's note (the note editor is passed in
 * as `children` and still sits at the bottom).
 *
 * Presentational. BannerRow owns every number shown here (the automatic
 * ticket figure, the quick pull counts) because it already holds the row's
 * projection and odds; this component only lays them out and reports changes
 * as a partial row, which BannerRow merges into the plan.
 */

/** One "set my pulls to this" button: a label and the count it sets. */
export interface PullShortcut {
	label: string
	pulls: number
	title: string
}

/** The fields this panel may change on a row. */
export type RowOptionsChange = Partial<
	Pick<
		UserPlannedBanner,
		| "number_of_pulls"
		| "tickets_to_use"
		| "paid_carat_use"
		| "pulls_already_made"
		| "free_pulls_left"
		| "daily_pulls_to_use"
		| "count_to"
		| "excluded_from_projection"
	>
>

interface RowOptionsPanelProps {
	plannedBanner: UserPlannedBanner
	/** A step-up spends paid carats only, so the ticket and paid choices don't apply. */
	isStepUp: boolean
	/** "uma" or "support": which tickets the row spends, for the label. */
	ticketKind: "uma" | "support"
	/** Tickets the row uses right now, as the automatic figure to show. */
	ticketsSpent: number
	/** The banner's own free pulls; 0 when it has none (or is a step-up). */
	bannerFreePulls: number
	/** Whether the banner has dates: without them there is no other date to count to. */
	hasDates: boolean
	/** Days in the banner's window: the most daily paid pulls it can take. */
	dailyPullDays: number
	/** Daily paid pulls the row may use right now, as the automatic figure to show. */
	dailyPullsAllowed: number
	/**
	 * Whether the banner is running today, or was on the day the balances are
	 * from. "Pulled so far" and "Free pulls left" are offered only then (or while
	 * one still holds a value, so it can be cleared).
	 */
	isLive: boolean
	/**
	 * Sets "Free pulls left" and "Daily paid pulls" to what remains from now, or
	 * from the day the balances are from when one is set. Absent when the row has
	 * neither to set, which draws no button.
	 */
	onUpdateToToday?: () => void
	/** The day the balances are from, when the player set one: the button names it, and a changed count asks about it. */
	balancesAt?: Date | null
	onBalancesFromNow?: () => void
	/** The banner's record in the Collection: only on a banner that has ended, signed in. */
	recordHref?: string
	/** The pull simulator's button on a paid banner's row, which has no Odds title to hold it. */
	simulateButton?: ReactNode
	pullShortcuts: PullShortcut[]
	onChange: (change: RowOptionsChange) => void
	onSetPulls: (pulls: number) => void
	/** The note editor, last in the panel. */
	children?: ReactNode
	/** The odds picker, the desktop drawer's middle column (BannerRow); "columns" layout only. */
	aside?: ReactNode
	/** A button at the right end of the Odds title. */
	asideAction?: ReactNode
	/**
	 * "wrap" is the phone card's one wrapping row. "columns" is the desktop
	 * drawer: three titled columns of fixed width (This banner, Odds, Note), so
	 * every row's drawer lines up with the next and nothing wraps. The odds
	 * picker comes in as `aside`; without it the note takes its column too.
	 */
	layout?: "wrap" | "columns"
	/** The planner's last row: its pads open upward, as # Pulls' does (CountStepper). */
	preferAbove?: boolean
	className?: string
}

/** What every pad in the panel shares. */
interface PadLook {
	roomy: boolean
	preferAbove: boolean
}

const PAID_OPTIONS: { value: PaidCaratUse | ""; label: string }[] = [
	{ value: "", label: "Your settings" },
	{ value: "none", label: "Don't use paid" },
	{ value: "discount", label: "Daily discount only" },
	{ value: "all", label: "Discount and full price" },
]

/** In date order; the last is the default, saved as null. */
const COUNT_TO_OPTIONS: { value: CountTo | ""; label: string }[] = [
	{ value: "start", label: "Start" },
	{ value: "free_pulls", label: "End of free pulls" },
	{ value: "", label: "End" },
]

// Neither depends on the row, so built once. The API's own bound is their only ceiling.
const PULLED_SO_FAR_STEPS = pulledSoFarSteps(MAX_ROW_COUNT)
const TICKET_STEPS = ticketSteps(MAX_ROW_COUNT)

const LABEL = "whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide text-gray-400"

/** The drawer's two columns of fields. The split is explained where they are laid out. */
const DRAWER_COLUMNS = "grid grid-cols-[7.75rem_minmax(0,1fr)] gap-x-4"

export const RowOptionsPanel = ({
	plannedBanner,
	isStepUp,
	ticketKind,
	ticketsSpent,
	bannerFreePulls,
	hasDates,
	dailyPullDays,
	dailyPullsAllowed,
	isLive,
	onUpdateToToday,
	balancesAt = null,
	onBalancesFromNow,
	recordHref,
	simulateButton,
	pullShortcuts,
	onChange,
	onSetPulls,
	children,
	aside,
	asideAction,
	layout = "wrap",
	preferAbove = false,
	className = "",
}: RowOptionsPanelProps) => {
	const ticketLimit = rowTicketLimit(plannedBanner)
	const paidUse = isPaidCaratUse(plannedBanner.paid_carat_use)
		? plannedBanner.paid_carat_use
		: ""
	const alreadyMade = pullsAlreadyMade(plannedBanner)
	const freeLeft = rowFreePullsLeft(plannedBanner)
	const dailyLimit = rowDailyPullLimit(plannedBanner)
	const excluded = plannedBanner.excluded_from_projection === true
	// A ticket debt (see MaxPullBreakdown) can make the raw figure negative;
	// "uses -2 tickets" means nothing to a player.
	const autoTickets = Math.max(0, ticketsSpent)
	// Every control in the panel is one height, so the labels above them line up:
	// 36px in the drawer, which stacks three deep, and 44px on the phone card, a
	// comfortable tap.
	const controlHeight = layout === "columns" ? "h-9" : "h-11"
	// `!` because .pull-input sets a height of its own. `pull-input--neutral` is the
	// status style the other count fields use: the bare .pull-input has no colours.
	const countBox = `pull-input pull-input--neutral w-14 ${layout === "columns" ? "h-9!" : "h-11!"}`
	// The phone card's pads get 44px buttons, like everything else on it.
	const pad: PadLook = { roomy: layout === "wrap", preferAbove }
	const selectBox = `${controlHeight} min-w-0 rounded-md border border-gray-600 bg-gray-900 px-2 text-sm text-gray-100 focus:border-gray-400 focus:outline-none`
	// What was pulled is from the same day as the balances. Changing it under a
	// set date asks about the date, as changing a balance does (IncomeForm).
	const balanceQuestion = useBalanceDateQuestion(balancesAt)
	const changeProgress = (change: RowOptionsChange) => {
		onChange(change)
		balanceQuestion.ask()
	}
	const balanceDay = balancesAt && formatDate(balancesAt.toISOString())
	const prompt = balanceQuestion.asked && balancesAt && onBalancesFromNow && (
		<BalanceDatePrompt
			date={balancesAt}
			onSetNow={onBalancesFromNow}
			className={layout === "wrap" ? "basis-full" : ""}
		/>
	)
	const setTickets = (value: number) => onChange({ tickets_to_use: Math.min(value, MAX_ROW_COUNT) })

	// Each field once, laid out by `layout` below. The phone card keeps the
	// original wrapping row; the desktop drawer arranges the same fields.
	const ticketsField = !isStepUp && (
		<div className="flex flex-col gap-1">
			<span className={LABEL}>{ticketKind === "uma" ? "Uma tickets" : "Support tickets"}</span>
			<div className="flex items-center gap-1.5">
				{/* Shows the automatic figure until the player types over
				    it, so the field starts at "what it would be now" and
				    keeps following the plan until they change it. */}
				<CountStepper
					value={ticketLimit ?? autoTickets}
					onChange={setTickets}
					chips={TICKET_STEPS.chips}
					label="Tickets"
					{...pad}
				>
					<NumberField
						value={ticketLimit ?? autoTickets}
						onChange={setTickets}
						{...TICKET_STEPS.arrows}
						className={countBox}
						ariaLabel="Most tickets to use on this banner"
						title={
							ticketLimit === null
								? `Automatic: this banner uses ${autoTickets}. Type a number to set your own limit.`
								: `Uses at most ${ticketLimit} here, whatever the ticket setting says.`
						}
					/>
				</CountStepper>
				{ticketLimit === null ? (
					<span className="text-xs text-gray-500">Auto</span>
				) : (
					<button
						type="button"
						onClick={() => onChange({ tickets_to_use: null })}
						className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-gray-300 hover:bg-gray-700"
						title="Go back to the automatic number"
					>
						<RotateCcw className="h-3 w-3" />
						Auto
					</button>
				)}
			</div>
		</div>
	)

	const paidField = !isStepUp && (
		// On the phone card it takes what the switch leaves of the line, so the two
		// share it in every theme's font.
		<label className={`flex min-w-0 flex-col gap-1 ${layout === "wrap" ? "max-w-60 flex-1 basis-32" : ""}`}>
			<span className={LABEL}>Paid carats</span>
			<select
				value={paidUse}
				onChange={(event) => {
					const value = event.target.value
					onChange({ paid_carat_use: isPaidCaratUse(value) ? value : null })
				}}
				className={selectBox}
			>
				{PAID_OPTIONS.map((option) => (
					<option key={option.value} value={option.value}>
						{option.label}
					</option>
				))}
			</select>
		</label>
	)

	const pulledSoFarField = !isStepUp && (isLive || alreadyMade > 0) && (
		<div className="flex flex-col gap-1">
			<span className={LABEL}>Pulled so far</span>
			<PulledSoFarInput
				made={alreadyMade}
				planned={plannedBanner.number_of_pulls}
				boxClass={countBox}
				pad={pad}
				onChange={changeProgress}
			/>
		</div>
	)

	const freePullsField = !isStepUp && bannerFreePulls > 0 && (isLive || freeLeft !== null) && (
		<LimitField
			label="Free pulls left"
			ariaLabel="Free pulls you have left on this banner"
			title="Free pulls you haven't used yet. Leave it empty for all of them."
			value={freeLeft}
			automatic={bannerFreePulls}
			most={bannerFreePulls}
			steps={freePullSteps(bannerFreePulls)}
			boxClass={countBox}
			pad={pad}
			onChange={(value) => changeProgress({ free_pulls_left: value })}
		/>
	)

	// No days means no dates yet: a limit typed now would be held to 0.
	const dailyPullsField = !isStepUp && dailyPullDays > 0 && (
		<LimitField
			label="Daily paid pulls"
			ariaLabel="Most daily paid pulls to use on this banner"
			title={
				paidUse === "none"
					? "This banner doesn't use paid carats."
					: "The discounted paid pull, once a day. Type a number to set your own limit."
			}
			// The row's own "Don't use paid" beats a number (rowSpendSettings), so
			// the box shows the 0 it really uses and waits.
			value={paidUse === "none" ? null : dailyLimit}
			automatic={dailyPullsAllowed}
			most={dailyPullDays}
			steps={dailyPullSteps(dailyPullDays)}
			boxClass={countBox}
			pad={pad}
			disabled={paidUse === "none"}
			onChange={(value) => onChange({ daily_pulls_to_use: value })}
		/>
	)

	// The panel's one action, tinted: in the same grey as the boxes around it,
	// players took it for part of the heading and hunted for it.
	// On a phone, a line of its own under the two fields it sets: beside a
	// field it left a hole where that field has its label.
	const actionClass = `${layout === "columns" ? "h-8" : "h-11 basis-full @card-wide:basis-auto"} flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-brand/60 bg-brand/15 px-3 text-[13px] font-semibold text-gray-100 transition hover:bg-brand/25`
	const updateButton = onUpdateToToday && (
		<button
			type="button"
			onClick={onUpdateToToday}
			title={
				balanceDay
					? `Set what was left on this banner on ${balanceDay}, with that day's counted as used`
					: "Set what's left on this banner, with today's counted as used"
			}
			className={actionClass}
		>
			<CalendarCheck className="h-4 w-4 text-brand" aria-hidden="true" />
			Update to {balanceDay ?? "today"}
		</button>
	)

	// Never beside "Update to today", which a banner that has ended doesn't have.
	const recordLink = recordHref && (
		<Link to={recordHref} title="Write down what you spent and got here, in your Collection" className={actionClass}>
			<ClipboardPen className="h-4 w-4 text-brand" aria-hidden="true" />
			Record pulls
		</Link>
	)

	const countField = (
		<div className="flex flex-col gap-1">
			<span className={LABEL}>Count this banner</span>
			<div
				className={`flex ${controlHeight} items-center`}
				title="Turn off to keep this banner in the plan without spending anything on it."
			>
				<ToggleSwitch
					checked={!excluded}
					onChange={(checked) => onChange({ excluded_from_projection: !checked })}
					ariaLabel="Count this banner in the projection"
				/>
			</div>
		</div>
	)

	// On a step-up too, which has no free pulls: Start and End only.
	// A guaranteed scout or a Stamp Banner in a long window stops before its end (plannedCountDate),
	// so the last choice is named for the day it really counts to.
	const endIsCapped = plannedCountDate({ ...plannedBanner, count_to: null }) !== null
	const countToField = hasDates && (
		// The drawer's own line under its two columns, whose fields and order are the
		// team's: the label over the left one, the box over the right.
		<label
			className={
				layout === "wrap"
					? "flex min-w-0 max-w-60 flex-1 basis-32 flex-col gap-1"
					: `${DRAWER_COLUMNS} items-center`
			}
		>
			<span className={LABEL}>Count to</span>
			<select
				value={rowCountTo(plannedBanner) ?? ""}
				onChange={(event) => {
					const value = event.target.value
					onChange({ count_to: isCountTo(value) ? value : null })
				}}
				title="The carats and tickets you'll have by this date, its own rewards included."
				className={selectBox}
			>
				{COUNT_TO_OPTIONS.filter((option) => option.value !== "free_pulls" || bannerFreePulls > 0).map((option) => (
					<option key={option.value} value={option.value}>
						{option.value === "" && endIsCapped ? `${PAID_COUNT_DAYS} days in` : option.label}
					</option>
				))}
			</select>
		</label>
	)

	const shortcutsField = pullShortcuts.length > 0 && (
		<div className="flex flex-col gap-1">
			<span className={LABEL}>Set pulls</span>
			<div className="flex flex-wrap gap-1.5">
				{pullShortcuts.map((shortcut) => (
					<button
						key={shortcut.label}
						type="button"
						onClick={() => onSetPulls(shortcut.pulls)}
						title={shortcut.title}
						className="h-9 rounded-md border border-gray-600 bg-gray-700 px-2.5 text-xs font-semibold text-gray-100 transition hover:bg-gray-600"
					>
						{shortcut.label}
					</button>
				))}
			</div>
		</div>
	)

	// The desktop drawer (owner's pick of the two prototyped on the canvas,
	// 2026-11-16). The column widths are fixed, not sized to content: sized to
	// content, a row with a long card name or a live banner's extra fields pushed its
	// columns sideways and the drawers stopped lining up down the plan.
	if (layout === "columns") {
		// With nothing live-only to show, the tickets come over under the switch: a
		// 2 by 2 block, where the layout's own place left one field against three.
		const ticketsOnLeft = !freePullsField && !pulledSoFarField && Boolean(dailyPullsField)
		return (
			<div className={className}>
				<div className="grid w-full grid-cols-[22rem_32rem_minmax(14rem,1fr)] py-1">
					<DrawerSection icon={<SlidersHorizontal />} title="This banner" action={updateButton || recordLink || simulateButton}>
						{/* Two columns, each a flow of its own (the team's layout). On the
						    left the switch, then (live banners only) the free pulls left and
						    the pulls already made. On the right the paid carats, how many
						    daily pulls they buy, and the tickets. The split is measured in
						    Tracen's font, the widest the site ships: "Count this banner"
						    takes 121px on one line (wrapped, it pushed its column out of
						    line with the other), and the paid carats' longest choice 180px. */}
						<div className={DRAWER_COLUMNS}>
							<div className="flex min-w-0 flex-col gap-3">
								{countField}
								{freePullsField}
								{pulledSoFarField}
								{ticketsOnLeft && ticketsField}
							</div>
							<div className="flex min-w-0 flex-col gap-3">
								{paidField}
								{dailyPullsField}
								{!ticketsOnLeft && ticketsField}
							</div>
						</div>
						{prompt}
						{countToField}
						{shortcutsField}
					</DrawerSection>
					{aside && (
						<DrawerSection icon={<Percent />} title="Odds" action={asideAction}>
							{aside}
						</DrawerSection>
					)}
					<DrawerSection icon={<NotebookPen />} title="Note" span={aside ? 1 : 2}>
						{children}
					</DrawerSection>
				</div>
			</div>
		)
	}

	return (
		<div className={`flex flex-col gap-3 ${className}`}>
			<div className="flex flex-wrap items-end gap-x-5 gap-y-3">
				{/* The drawer's rows, read across: two fields a line on a phone. */}
				{countField}
				{countToField}
				{paidField}
				{freePullsField}
				{dailyPullsField}
				{updateButton}
				{pulledSoFarField}
				{prompt}
				{ticketsField}
				{shortcutsField}
				{recordLink}
				{simulateButton}
			</div>
			{children}
		</div>
	)
}

/**
 * The pulls made here so far. Every change sends the pulls still planned with
 * it, as ONE change to the row, so nothing (a save included) sees half of it.
 */
function PulledSoFarInput({ made, planned, boxClass, pad, onChange }: {
	made: number
	planned: number
	boxClass: string
	pad: PadLook
	onChange: (change: RowOptionsChange) => void
}) {
	// The total to keep, taken when the player enters the field and held until
	// they leave: see withPulledSoFar for why it can't be read off the row.
	const heldTotal = useRef<number | null>(null)
	// Typing, the arrows and the pad all come through here, so a tap past the
	// total and back again lands on the same # Pulls a typed number would.
	const setMade = (value: number) =>
		onChange(withPulledSoFar(heldTotal.current ?? made + planned, Math.min(value, MAX_ROW_COUNT)))
	return (
		<div
			className="flex"
			onFocus={() => {
				heldTotal.current ??= made + planned
			}}
			// The pad is portalled, but React still bubbles its focus through here.
			// Going to one of its buttons is the same visit, so the total stays.
			onBlur={(event) => {
				if ((event.relatedTarget as Element | null)?.closest("[data-count-pad]")) return
				heldTotal.current = null
			}}
		>
			<CountStepper
				value={made}
				onChange={setMade}
				chips={PULLED_SO_FAR_STEPS.chips}
				label="Pulled so far"
				{...pad}
			>
				<NumberField
					value={made}
					onChange={setMade}
					{...PULLED_SO_FAR_STEPS.arrows}
					className={boxClass}
					ariaLabel="Pulled so far on this banner"
					title="The pulls you've made here. Changing it moves # Pulls the other way, so your total stays the same. They count toward the 200-pull exchange: leave out 200 for each one you've used."
				/>
			</CountStepper>
		</div>
	)
}

/**
 * A count with a ceiling, that may be left empty: "[ 50 ] of 120". Empty shows
 * the automatic number greyed and saves null; anything typed is held to the
 * ceiling, so a value the API would refuse is never sent.
 */
function LimitField({ label, ariaLabel, title, value, automatic, most, steps, boxClass, pad, disabled, onChange }: {
	label: string
	ariaLabel: string
	title: string
	value: number | null
	/** What an empty box stands for right now. */
	automatic: number
	/** The most there can be: the banner's free pulls, or its days. */
	most: number
	/** Its pad and arrow keys. */
	steps: BoxSteps
	/** The count box's look, shared with the panel's other count fields. */
	boxClass: string
	pad: PadLook
	disabled?: boolean
	onChange: (value: number | null) => void
}) {
	// A stored number above the ceiling (an editor shortened the banner) counts
	// as the ceiling in the maths, so that is what it reads.
	const shown = value === null ? null : Math.min(value, most)
	return (
		<div className="flex flex-col gap-1">
			<span className={LABEL}>{label}</span>
			<div className="flex items-center gap-1.5">
				<CountStepper
					// On automatic the pad starts from the number the box shows greyed.
					value={shown ?? automatic}
					onChange={onChange}
					chips={steps.chips}
					label={label}
					auto={{ active: value === null, restore: () => onChange(null) }}
					{...pad}
				>
					<OptionalNumberField
						value={shown}
						automatic={automatic}
						onChange={(next) => onChange(next === null ? null : Math.min(next, most))}
						{...steps.arrows}
						className={`${boxClass} disabled:cursor-not-allowed disabled:opacity-50`}
						ariaLabel={ariaLabel}
						title={title}
						disabled={disabled}
					/>
				</CountStepper>
				<span className="whitespace-nowrap text-xs text-gray-400">of {most}</span>
			</div>
		</div>
	)
}

/** One titled column of the desktop drawer; a hairline divides it from the one before. */
function DrawerSection({ icon, title, action, span = 1, children }: {
	icon: ReactNode
	title: string
	/** A button at the title's right end. */
	action?: ReactNode
	/** Columns it covers: the note takes the odds column too on a banner with no odds. */
	span?: 1 | 2
	children: ReactNode
}) {
	return (
		<section className={`flex min-w-0 flex-col gap-2.5 border-l border-gray-700 px-6 first:border-l-0 first:pl-1 last:pr-1 ${span === 2 ? "col-span-2" : ""}`}>
			{/* h-5 is the title's own height: a taller action overhangs it evenly
			    (-my-1), so a row with the button keeps its fields level with the
			    odds beside them. */}
			<div className="flex h-5 items-center justify-between gap-2">
				<h4 className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-100 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-brand">
					{icon}
					{title}
				</h4>
				{action && <div className="-my-1">{action}</div>}
			</div>
			{children}
		</section>
	)
}
