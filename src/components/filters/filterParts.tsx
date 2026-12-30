/**
 * The controls a list or a picker filters and sorts with: rows of chips, a
 * menu that adds a choice, the Sort menu, the Filters button and the active
 * choices as tokens. Each takes its value and a callback and knows nothing of
 * what it filters. Used by the Encyclopedia's lists (encyclopedia/listFilters.tsx,
 * which adds their bar) and by the card and uma pickers (PickerFilters.tsx,
 * which adds theirs). The look is encyclopedia.css, "The filters"; the matching
 * is utils/listFilters.ts.
 *
 * `bare` leaves a row's visible label off, for a picker's one always-visible
 * line, where icons and rarities say what they are. The group keeps its name
 * for a screen reader.
 */

import type { CSSProperties, ReactNode, Ref } from "react"
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronDown, SlidersHorizontal, X } from "lucide-react"
import { useCardEffects } from "../../services/encyclopediaQueries"
import type { CardEffectsData } from "../../types/encyclopedia"
import { GRADE_OPTIONS, directionWords, effectValue, type EffectReading } from "../../utils/encyclopedia"
import { effectChoices } from "../../utils/encyclopediaFilters"
import { MATCH_OPTIONS, togglePick, type FilterToken, type Match } from "../../utils/listFilters"

/** "Filters", with how many are on and which way it is folded. */
export function FiltersButton({ ref, className = "enc-finder__toggle", expanded, controls, count, onClick }: {
	ref?: Ref<HTMLButtonElement>
	/** A list passes `btn` (pieces.css); a picker keeps its own look. */
	className?: string
	expanded: boolean
	/** The id of what it opens. */
	controls: string
	count: number
	onClick: () => void
}) {
	return (
		<button
			ref={ref}
			type="button"
			className={className}
			aria-expanded={expanded}
			aria-controls={controls}
			aria-label={count > 0 ? `Filters, ${count} on` : undefined}
			onClick={onClick}
		>
			<SlidersHorizontal aria-hidden="true" />
			Filters
			{count > 0 && <span className="enc-finder__on">{count}</span>}
			<ChevronDown aria-hidden="true" className="enc-finder__chevron" />
		</button>
	)
}

/** Every active choice, whichever filter it came from, each with its own way off. Nothing while nothing is on. */
export function FilterTokens({ tokens, end }: { tokens: readonly FilterToken[]; /** After the last one. */ end?: ReactNode }) {
	if (tokens.length === 0) return null
	return (
		<ul className="enc-tokens" aria-label="Active filters">
			{tokens.map((token) => (
				<li key={token.key} className="enc-token">
					{token.grade ? <GradeSelect {...token.grade} /> : token.icon ? <img src={token.icon} alt={token.label} /> : token.label}
					<button type="button" aria-label={`Remove ${token.label}`} onClick={token.remove}>
						<X aria-hidden="true" />
					</button>
				</li>
			))}
			{end && <li className="flex items-center pl-1">{end}</li>}
		</ul>
	)
}

/** A filter's name, with its narrow-screen word when it has one ("Dist."). */
function FilterLabel({ label, short }: { label: string; short?: string }) {
	// The group is already named for a screen reader; this is the same name for the eye.
	return (
		<span className="enc-filter__label" aria-hidden="true">
			{short ? <Words label={label} short={short} /> : label}
		</span>
	)
}

/** A word and its short form; CSS shows one by the screen's width (".enc-word"). */
function Words({ label, short }: { label: string; short: string }) {
	return (
		<>
			<span className="enc-word">{label}</span>
			<span className="enc-word enc-word--short">{short}</span>
		</>
	)
}

/**
 * One filter with a single choice (Where, Collection, the effect sort's
 * limit break): its name, then a chip per choice. `dot` is a choice's own
 * colour, always beside its word.
 */
export function Chips<T extends string>({ label, options, value, onChange }: {
	label: string
	options: { value: T; label: string; dot?: string }[]
	value: T
	onChange: (value: T) => void
}) {
	return (
		<div role="group" aria-label={label} className="enc-filter">
			<FilterLabel label={label} />
			<div className="enc-filter__chips">
				{options.map((option) => (
					<button
						key={option.value}
						type="button"
						aria-pressed={value === option.value}
						onClick={() => onChange(option.value)}
						className="enc-chip"
					>
						{option.dot && <span className="enc-dot" style={{ "--dot": option.dot } as CSSProperties} aria-hidden="true" />}
						{option.label}
					</button>
				))}
			</div>
		</div>
	)
}

/** A choice in a multi-pick row. One of `icon` (drawn alone, the word kept for a screen reader), `dot` or `tone` may dress it. */
export interface PickOption<T extends string> {
	value: T
	label: string
	/** The chip's word on a narrow screen ("Med."). */
	short?: string
	dot?: string
	/** A picture that stands for the word: a card type's icon. */
	icon?: string
	/** A look the chip takes when picked: "ssr", "sr", "r" light up in the rarity's metal. */
	tone?: string
}

/**
 * One filter that takes several picks at once (board "Allow Encyclopedia
 * Filtering to select multiple items", 2026-11-17): "All", then a chip per
 * choice that turns on and off. Nothing picked is "All". `even` gives every
 * chip one width, so the uma list's aptitude rows line up as a grid.
 * `after` follows the chips: how several picks combine (MatchChips).
 * `onToggle` replaces the plain on/off for a row whose picks hold more than
 * its chips (the skills' Type, whose picks may be sub-types).
 */
export function PickChips<T extends string>({ label, short, options, picks, onChange, onToggle, even = false, wide = false, bare = false, after }: {
	label: string
	short?: string
	options: PickOption<T>[]
	picks: readonly T[]
	onChange: (picks: T[]) => void
	onToggle?: (value: T) => void
	even?: boolean
	/** Too long for half the card: a row of its own at every width. */
	wide?: boolean
	/** No visible label (see the header). */
	bare?: boolean
	after?: ReactNode
}) {
	const toggle = onToggle ?? ((value: T) => onChange(togglePick(picks, value)))
	return (
		<div role="group" aria-label={label} className={bare ? undefined : wide ? "enc-filter enc-filter--wide" : "enc-filter"}>
			{!bare && <FilterLabel label={label} short={short} />}
			<div className={`enc-filter__chips${even ? " enc-filter__chips--even" : ""}`}>
				<button type="button" aria-pressed={picks.length === 0} onClick={() => onChange([])} className="enc-chip">
					All
				</button>
				{options.map((option) => (
					<button
						key={option.value}
						type="button"
						aria-pressed={picks.includes(option.value)}
						// A short word or an icon would otherwise rename the chip for a screen reader.
						aria-label={option.short || option.icon ? option.label : undefined}
						title={option.icon ? option.label : undefined}
						onClick={() => toggle(option.value)}
						className={`enc-chip${option.icon ? " enc-chip--icon" : ""}${option.tone ? ` enc-chip--${option.tone}` : ""}`}
					>
						{option.icon ? (
							<img src={option.icon} alt="" aria-hidden="true" />
						) : (
							<>
								{option.dot && <span className="enc-dot" style={{ "--dot": option.dot } as CSSProperties} aria-hidden="true" />}
								{option.short ? <Words label={option.label} short={option.short} /> : option.label}
							</>
						)}
					</button>
				))}
				{after}
			</div>
		</div>
	)
}

/**
 * How several picks in one filter combine, for an entry that can hold more
 * than one of them (utils/listFilters.ts says why it is the reader's choice).
 * Drawn beside the picks, and only once there are two to combine.
 */
export function MatchChips({ label, value, onChange }: { label: string; value: Match; onChange: (value: Match) => void }) {
	return (
		<div role="group" aria-label={label} className="enc-match">
			{MATCH_OPTIONS.map((option) => (
				<button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)} className="enc-chip">
					{option.label}
				</button>
			))}
		</div>
	)
}

/**
 * A filter with too many choices for chips (a card's 25 effects): a native
 * menu, which a phone shows as its own picker, that ADDS the one chosen and
 * goes back to `prompt`. What is on is in the tokens under the filters.
 */
export function AddFilter<T extends string>({ label, prompt, options, picks, onChange, after, selectClass }: {
	label: string
	prompt: string
	options: readonly { value: T; label: string }[]
	picks: readonly T[]
	onChange: (picks: T[]) => void
	after?: ReactNode
	selectClass?: string
}) {
	return (
		<div role="group" aria-label={label} className="enc-filter">
			<FilterLabel label={label} />
			<div className="enc-filter__chips">
				<label className="enc-grade">
					<select className={selectClass} aria-label={prompt} value="" onChange={(event) => onChange([...picks, event.target.value as T])}>
						<option value="">{prompt}</option>
						{options.filter((option) => !picks.includes(option.value)).map((option) => (
							<option key={option.value} value={option.value}>{option.label}</option>
						))}
					</select>
				</label>
				{after}
			</div>
		</div>
	)
}

/**
 * The Sort row (board "Make Sort into a Dropdown with reversable directions",
 * 2026-11-17): a menu of sorts, then a button that turns the order round and
 * says which way it runs now ("Newest first"). An option with a `group` goes
 * under that heading in the menu (the uma list's aptitudes). `children` go
 * between the two: which effect "By effect" reads.
 *
 * In a picker (`bare`) they come LAST, so choosing "By effect" adds a menu
 * after the other two and moves neither; and a phone gets the button as its
 * arrow alone, up or down, with the words kept for a screen reader.
 */
export function SortControl<T extends string>({ options, value, onChange, reversed, onReverse, bare = false, selectClass, children }: {
	options: { value: T; label: string; group?: string }[]
	value: T
	onChange: (value: T) => void
	reversed: boolean
	onReverse: () => void
	bare?: boolean
	/** A list passes `field` (pieces.css); a picker keeps its small menus. */
	selectClass?: string
	children?: ReactNode
}) {
	const loose = options.filter((option) => !option.group)
	const groups = [...new Set(options.flatMap((option) => (option.group ? [option.group] : [])))]
	const Arrow = !bare ? ArrowDownUp : reversed ? ArrowUp : ArrowDown
	return (
		<div role="group" aria-label="Sort" className={bare ? "pick-sort" : "enc-filter enc-filter--sort"}>
			{!bare && <FilterLabel label="Sort" />}
			<div className="enc-filter__chips">
				<label className="enc-grade">
					<select className={selectClass} aria-label="Sort by" value={value} onChange={(event) => onChange(event.target.value as T)}>
						{loose.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
						{groups.map((group) => (
							<optgroup key={group} label={group}>
								{options.filter((option) => option.group === group).map((option) => (
									<option key={option.value} value={option.value}>{option.label}</option>
								))}
							</optgroup>
						))}
					</select>
				</label>
				{!bare && children}
				<button type="button" className="enc-chip" title="Turn the order round" onClick={onReverse}>
					<Arrow className="h-3.5 w-3.5" aria-hidden="true" />
					<span className={bare ? "max-[479px]:sr-only" : undefined}>{directionWords(value, reversed)}</span>
				</button>
				{bare && children}
			</div>
		</div>
	)
}

/**
 * "Turf at least [A]": the lowest grade one picked aptitude column lets
 * through, in that pick's token. A native select, so a phone gets its own
 * picker for eight grades rather than eight more chips.
 */
function GradeSelect({ column, value, onChange }: NonNullable<FilterToken["grade"]>) {
	return (
		<label className="enc-grade">
			<span aria-hidden="true">{column} at least</span>
			<select aria-label={`Lowest ${column} grade`} value={value} onChange={(event) => onChange(event.target.value)}>
				{GRADE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
			</select>
		</label>
	)
}

/** The Effect filter for cards. Its own component, so the effects are fetched when it is drawn and not before. */
export function EffectFilter({ picks, onChange, match, onMatch, selectClass }: {
	picks: readonly string[]
	onChange: (picks: string[]) => void
	match: Match
	onMatch: (match: Match) => void
	selectClass?: string
}) {
	const { data } = useCardEffects(true)
	return (
		<AddFilter
			label="Effect"
			prompt="Add an effect"
			options={effectChoices(data ?? null)}
			picks={picks}
			onChange={onChange}
			selectClass={selectClass}
			after={picks.length > 1 && <MatchChips label="Match effects" value={match} onChange={onMatch} />}
		/>
	)
}

/** Which effect "By effect" reads: SortControl's child. */
export function EffectSortSelect({ options, value, onChange, selectClass }: {
	options: readonly { value: string; label: string }[]
	value: string
	onChange: (value: string) => void
	selectClass?: string
}) {
	return (
		<label className="enc-grade">
			<select className={selectClass} aria-label="Effect to sort by" value={value} onChange={(event) => onChange(event.target.value)}>
				{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
			</select>
		</label>
	)
}

/** On a number that counts a unique effect whose unlock level nobody knows yet (utils/encyclopedia.ts, unlockIsAssumed). */
export const EstimateMark = () => <abbr title="We can't tell yet when its unique effect unlocks, so it may give less.">est.</abbr>

/** "Friendship Bonus 35%": what a card gives for the effect the list is sorted by, on its tile. */
export function EffectFact({ type, reading }: { type: CardEffectsData["types"][number]; reading: EffectReading }) {
	return (
		<>
			{type.name} {effectValue(reading.value, type.format)}
			{/* The unique has a part nobody has decoded yet, so it may give more. */}
			{reading.unsure && <abbr title="Its unique effect has a part we can't read yet, so it may give more.">+?</abbr>}
			{reading.estimated && <EstimateMark />}
		</>
	)
}
