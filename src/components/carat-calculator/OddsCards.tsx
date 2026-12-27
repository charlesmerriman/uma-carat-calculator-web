import { useId } from "react"
import type { ReactNode } from "react"
import { ChevronDown, Minus, Plus } from "lucide-react"
import type { RateUpCard } from "../../utils/rateUpRates"
import { formatRate, oddsCaptionText, type OddsTarget } from "../../utils/oddsDisplay"
import { MAX_COPIES } from "../../utils/probabilityCalculations"

/**
 * The two pieces of the "which card are these odds for" control:
 *
 *   - OddsCaption: the line at the top of the odds strip. It names the card the
 *     strip is about, and doubles as the button that opens the panel, so the
 *     control costs no space of its own in the fixed-height table row.
 *   - OddsCardsPanel: the strip under the row (a band of the card on phones)
 *     where the player picks that card, ticks a second one for two-card
 *     odds, chooses how far the first card is taken (one copy up to MLB),
 *     and says how many copies of each card they already own. A banner with
 *     one rate-up card has nothing to pick, so its panel is that last
 *     control alone. Every control is always rendered, the second-card ones greyed
 *     out until the box is ticked, so nothing moves when it is. Laid out like
 *     the note editor, for the same reason: the table row keeps its height
 *     and its columns.
 *
 * Both are plain view code. The owned copies are this visit's only
 * (services/ownedCopiesStore.ts); the other choices are saved on the planned
 * row (`primary_card` / `second_card` / `primary_target`), resolved by
 * `oddsCards()` in utils/rateUpRates and `oddsTarget()` in utils/oddsDisplay,
 * and turned into numbers by the row.
 */

interface OddsCaptionProps {
	primary: RateUpCard
	second: RateUpCard | null
	/** Whether the banner has another card to choose, for the hover title. */
	canChoose: boolean
	/**
	 * The cell the first card is taken to on a two-card row, "MLB" for a
	 * support or "1x" for an uma (oddsTarget), so the caption matches the strip.
	 */
	targetLabel: string
	open: boolean
	onToggle: () => void
}

export const OddsCaption = ({
	primary,
	second,
	canChoose,
	targetLabel,
	open,
	onToggle,
}: OddsCaptionProps) => {
	const text = oddsCaptionText(primary, second, targetLabel)
	const title = second
		? `Chance of ${primary.name} at ${targetLabel} and ${second.name} at each level. The boxes add up to ${primary.name}'s ${targetLabel} chance.`
		: canChoose
			? "Pick which card these odds are for, or add a second card"
			: `Set how many copies of ${primary.name} you already own`

	return (
		<button
			type="button"
			onClick={onToggle}
			aria-expanded={open}
			title={title}
			// leading-3 keeps the line at 12px: the strip, this caption and the
			// table cell's padding have to fit the row's fixed 64px.
			//
			// The band is a shade lighter than the cells below it (the strip's
			// border colour), so the caption reads as a header over the six
			// cells rather than a seventh one; hover steps up one more shade.
			className="flex w-full min-w-0 cursor-pointer items-center justify-center gap-1 px-1 text-[10px] leading-3 text-gray-100 bg-gray-600 transition hover:bg-gray-500"
		>
			<span className="truncate">{text}</span>
			<ChevronDown
				aria-hidden="true"
				className={`h-3 w-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
			/>
		</button>
	)
}

interface OddsCardsPanelProps {
	cards: RateUpCard[]
	primary: RateUpCard
	second: RateUpCard | null
	/** The first card's target on a two-card row, and the two the toggle offers. */
	target: OddsTarget
	targetChoices: OddsTarget[]
	onPrimaryChange: (id: number) => void
	/** A card id to turn two-card odds on with, or null to turn them off. */
	onSecondChange: (id: number | null) => void
	/** Copies to take the first card to: one of `targetChoices`. */
	onTargetChange: (copies: number) => void
	/** Copies of a card the player already has, 0..MAX_COPIES. */
	ownedOf: (cardId: number) => number
	onOwnedChange: (cardId: number, copies: number) => void
	/** The strip's six cell words, so the steppers read "1LB" where it does. */
	copyLabels: readonly string[]
	/**
	 * A support banner's pickers list its SRs and Rs after the SSRs, under a
	 * rarity heading each (notes/banner-sr-r-plan.md). Off for an uma banner,
	 * whose cards are all one rarity in practice.
	 */
	groupByRarity?: boolean
	/**
	 * "inline" is the phone card's: one line per card, then the target; on a
	 * wide card the three share lines as they fit. "stacked" is the desktop drawer's Odds column: a labelled
	 * form whose controls match the row options' 36px fields.
	 */
	layout?: "inline" | "stacked"
	/** The phone card's last line. The drawer has its own place for it, beside the title. */
	action?: ReactNode
	className?: string
}

/** A support card's rarity as the game names it. */
const RARITY_NAMES: Record<number, string> = { 3: "SSR", 2: "SR", 1: "R" }

/** "once", "2 times", ... : the target as a count, the same on both banner types. */
const timesWord = (copies: number): string => (copies === 1 ? "once" : `${copies} times`)

/**
 * "- Own 1LB +": the copies of one card the player already has. The count is
 * in the strip's own words, so "Own 1LB" is the cell it starts the odds from.
 * Sized to the control beside it: `tall` for the desktop drawer's 36px fields.
 */
const OwnedStepper = ({ card, copies, label, tall, disabled = false, onChange }: {
	card: RateUpCard
	copies: number
	label: string
	tall: boolean
	disabled?: boolean
	onChange: (copies: number) => void
}) => {
	const button =
		"flex w-7 shrink-0 items-center justify-center text-gray-300 transition enabled:hover:bg-gray-700 disabled:cursor-default"
	return (
		<div
			role="group"
			aria-label={`Copies of ${card.name} you own`}
			title={`Copies of ${card.name} you already own. Changes here aren't saved.`}
			className={`flex w-max shrink-0 overflow-hidden rounded-md border border-gray-600 bg-gray-900 text-gray-100 ${
				tall ? "h-9 text-sm" : "h-[26px] text-xs"
			} ${disabled ? "opacity-50" : ""}`}
		>
			<button type="button" className={button} aria-label={`One fewer copy of ${card.name}`} disabled={disabled || copies <= 0} onClick={() => onChange(copies - 1)}>
				<Minus aria-hidden="true" className={`h-3 w-3 ${copies <= 0 ? "opacity-40" : ""}`} />
			</button>
			{/* One width for every value, so the buttons stay under the finger. */}
			<span aria-live="polite" className={`flex items-center justify-center whitespace-nowrap ${tall ? "w-[4.75rem]" : "w-16"}`}>
				Own {copies === 0 ? "none" : label}
			</span>
			<button type="button" className={button} aria-label={`One more copy of ${card.name}`} disabled={disabled || copies >= MAX_COPIES} onClick={() => onChange(copies + 1)}>
				<Plus aria-hidden="true" className={`h-3 w-3 ${copies >= MAX_COPIES ? "opacity-40" : ""}`} />
			</button>
		</div>
	)
}

// The phone card's lines: a full line each, their first words sharing one width
// so the controls line up. A 320px phone can't hold one line, so its last
// control drops under. On a wide card they sit side by side as they fit.
const LINE = "flex min-w-0 basis-full flex-wrap items-center gap-1.5 @card-wide:basis-auto @card-wide:flex-nowrap"
const LINE_LABEL = "w-[5.25rem] shrink-0 @card-wide:w-auto"

export const OddsCardsPanel = ({
	cards,
	primary,
	second,
	target,
	targetChoices,
	onPrimaryChange,
	onSecondChange,
	onTargetChange,
	ownedOf,
	onOwnedChange,
	copyLabels,
	groupByRarity = false,
	layout = "inline",
	action,
	className = "",
}: OddsCardsPanelProps) => {
	const tall = layout === "stacked"
	const primarySelectId = useId()
	const ownedStepper = (card: RateUpCard, disabled = false) => (
		<OwnedStepper
			card={card}
			copies={ownedOf(card.id)}
			label={copyLabels[ownedOf(card.id)]}
			tall={tall}
			disabled={disabled}
			onChange={(copies) => onOwnedChange(card.id, copies)}
		/>
	)

	const others = cards.filter((card) => card.id !== primary.id)
	// One rate-up card: the caption above already names it, and there is
	// nothing to pick or to pair it with.
	if (others.length === 0) {
		return (
			<div className={`flex flex-wrap items-center justify-between gap-2 ${className}`}>
				{ownedStepper(primary)}
				{action}
			</div>
		)
	}

	// What ticking the box turns on: the card already chosen, or the first
	// other one. The select shows it greyed out until then, so the player can
	// see what the box will add.
	const secondChoice = second ?? others[0]

	const option = (card: RateUpCard) => (
		<option key={card.id} value={card.id}>
			{card.name} ({formatRate(card.rate)})
		</option>
	)
	// One heading per rarity once a list holds more than one (an SSR and an SR
	// can share a name, as Jungle Pocket does); a single rarity stays a plain list.
	const options = (list: RateUpCard[]) => {
		const rarities = [...new Set(list.map((card) => card.rarity))].sort((a, b) => b - a)
		if (!groupByRarity || rarities.length < 2) return list.map(option)
		return rarities.map((rarity) => (
			<optgroup key={rarity} label={RARITY_NAMES[rarity] ?? "SSR"}>
				{list.filter((card) => card.rarity === rarity).map(option)}
			</optgroup>
		))
	}

	const LABEL = tall ? "text-[11px] font-semibold uppercase tracking-wide text-gray-400" : ""
	const selectClass = `rounded-md border border-gray-600 bg-gray-900 px-2 text-gray-100 focus:border-gray-400 focus:outline-none disabled:opacity-50 ${
		tall ? "h-9 w-full min-w-0 text-sm" : "min-w-20 flex-1 py-1 text-xs @card-wide:flex-none"
	}`
	// The words are a <label htmlFor>, not a wrapping <label>: useId because the
	// panel renders twice (table row and phone card), and each copy needs its own.
	const primaryLabel = (
		<label htmlFor={primarySelectId} className={`shrink-0 cursor-pointer ${tall ? LABEL : LINE_LABEL}`}>
			{/* Under the drawer's "Odds" heading the row says "Card"; the select keeps "Odds for" as its name. */}
			{tall ? "Card" : "Odds for"}
		</label>
	)
	const primarySelect = (
		<select
			id={primarySelectId}
			aria-label="Odds for"
			value={primary.id}
			onChange={(event) => onPrimaryChange(Number(event.target.value))}
			className={selectClass}
		>
			{options(cards)}
		</select>
	)
	const alsoShow = (
		<label className={`flex shrink-0 cursor-pointer items-center gap-1.5 ${tall ? LABEL : LINE_LABEL}`}>
			<input
				type="checkbox"
				checked={second !== null}
				onChange={(event) => onSecondChange(event.target.checked ? secondChoice.id : null)}
				className="h-3.5 w-3.5 shrink-0 accent-[var(--color-brand)]"
			/>
			<span>Also show</span>
		</label>
	)
	const secondSelect = (
		<select
			value={secondChoice.id}
			disabled={second === null}
			aria-label="Second card"
			onChange={(event) => onSecondChange(Number(event.target.value))}
			className={selectClass}
		>
			{options(others)}
		</select>
	)
	// How far the first card is taken. Always rendered, greyed out until a
	// second card is on (like the second select), so ticking the box moves
	// nothing. On its own the strip shows every level and has no target.
	const targetGroup = (
		<div
			role="radiogroup"
			aria-label="First card target"
			aria-disabled={second === null}
			className={`flex w-max shrink-0 overflow-hidden rounded-md border border-gray-600 ${second === null ? "opacity-50" : ""}`}
		>
			{targetChoices.map((choice) => {
				const chosen = choice.copies === target.copies
				return (
					<button
						key={choice.copies}
						type="button"
						role="radio"
						aria-checked={chosen}
						disabled={second === null}
						title={second ? `Take ${primary.name} to ${choice.label} first` : undefined}
						onClick={() => onTargetChange(choice.copies)}
						className={`${tall ? "h-9 px-2.5 text-sm" : "px-2 py-1 text-xs"} transition ${
							chosen ? "bg-brand/20 font-semibold text-brand" : "bg-gray-900 text-gray-300 enabled:hover:bg-gray-700"
						}`}
					>
						{choice.label}
					</button>
				)
			})}
		</div>
	)
	const helperText = second
		? `Each box shows the chance of getting ${primary.name} ${timesWord(target.copies)} and ${second.name} at the indicated level.`
		: `Each box is the chance of getting ${primary.name} at the indicated level.`

	if (tall) {
		return (
			<div className={`grid grid-cols-[max-content_minmax(0,1fr)_max-content] items-center gap-x-4 gap-y-2.5 ${className}`}>
				{primaryLabel}
				{primarySelect}
				{ownedStepper(primary)}
				{alsoShow}
				{secondSelect}
				{ownedStepper(secondChoice, second === null)}
				<span className={LABEL}>First card to</span>
				<div className="col-span-2">{targetGroup}</div>
				{/* Two lines reserved either way, so ticking "Also show" never changes the drawer's height. */}
				<p className="col-span-3 min-h-[2lh] text-[11px] leading-snug text-gray-400">{helperText}</p>
			</div>
		)
	}

	return (
		<div className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-300 ${className}`}>
			<div className={LINE}>
				{primaryLabel}
				{primarySelect}
				{ownedStepper(primary)}
			</div>
			<div className={LINE}>
				{alsoShow}
				{secondSelect}
				{ownedStepper(secondChoice, second === null)}
			</div>
			<div className={LINE}>
				<span className={LINE_LABEL}>First card to</span>
				{targetGroup}
			</div>
			<p className="w-full text-[11px] leading-snug text-gray-400">{helperText}</p>
			{action}
		</div>
	)
}
