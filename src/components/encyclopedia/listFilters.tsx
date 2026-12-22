/**
 * The filter parts the three lists share: the bar and its card (Toolbar), and
 * each filter as a small caps label with its chips, so nobody has to work out
 * what a bare row of chips does (encyclopedia.css, ".enc-toolbar"). Every part
 * but Toolbar takes its value and a callback and knows nothing of these lists,
 * so another picker can use it; the matching is utils/listFilters.ts.
 *
 * The board's "Encyclopedia Filter Changes" (2026-11-17) set the
 * look: the chips of every row start at one left edge, whatever the label's
 * length (a grid, label above on a phone); the first chip of every row says
 * "All"; a type is its icon and a rarity lights up in its metal; and Sort is a
 * menu with a button that turns it round. A wide screen has two such columns
 * (2026-12-22); a filter never changes column, so nothing shifts sideways.
 */

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { ArrowDownUp, ChevronDown, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react"
import { useNarrowScreen } from "../../hooks/useNarrowScreen"
import { resetRememberedFilters, useHasRememberedFilters, useRememberedFilter } from "../../hooks/useRememberedFilter"
import { directionWords } from "../../utils/encyclopedia"
import { MATCH_OPTIONS, togglePick, type FilterToken, type Match } from "../../utils/listFilters"

/**
 * A list's search, filters and sort. Two parts:
 *
 *   - THE BAR: the search box, the Filters button with how many are on, Reset
 *     and the count. It stays in view under the screen's bar while the list
 *     scrolls (team board "Encyclopedia sticky nav", 2026-11-25).
 *   - THE CARD under it: `quick`, the filters most visits want, always there;
 *     `more`, which the Filters button opens and folds (remembered for the tab,
 *     per list); then `tokens`, every active choice as a chip that takes it off.
 *
 * Until 2026-12-22 the button folded every filter away at once, and the
 * deeper ones hid inside the sort; a player's post said they were hard to find.
 *
 * SCROLLED DOWN, with the card out of sight above, the button drops the whole
 * card down from the bar instead, over the list, scrolling inside itself when
 * tall. Why not one block that pins with its filters: they would cover a third
 * of the screen all the way down, and folding them when the bar pinned would
 * pull the list up under the reader by their height.
 *
 * `data-popup-top-bar` keeps a skill's card below the bar (pvp/hoverPopup.tsx).
 */
export function Toolbar({ scope, search, count, quick, more, startOpen = true, sort, tokens }: {
	/** The list's remembered-filter scope ("cards"): what Reset clears, and whose panel this is. */
	scope: string
	search: ReactNode
	count?: ReactNode
	quick: ReactNode
	/** Mounted only while on show, so what it fetches waits for that too. */
	more: ReactNode
	/** Whether `more` starts open on a screen with room for it. A phone always starts folded: the list comes first. */
	startOpen?: boolean
	/** Last, after whichever filters show: it orders what they left. */
	sort: ReactNode
	tokens: readonly ListToken[]
}) {
	const narrow = useNarrowScreen()
	// Outside the list's own scope ("cards:"), so Reset leaves it alone. "" is "never touched".
	const [openFlag, setOpenFlag] = useRememberedFilter<"" | "0" | "1">(`enc-panel:${scope}`, "", FLAG_VALUES)
	const open = openFlag === "" ? startOpen && !narrow : openFlag === "1"
	const barRef = useRef<HTMLDivElement>(null)
	const cardRef = useRef<HTMLDivElement>(null)
	const buttonRef = useRef<HTMLButtonElement>(null)
	// True while the bar is pinned and the card is out of sight under it: the button then works the drop-down.
	const [away, setAway] = useState(false)
	const [dropped, setDropped] = useState(false)
	useEffect(() => {
		let frame = 0
		const measure = () => {
			frame = 0
			if (!barRef.current || !cardRef.current) return
			const bar = barRef.current.getBoundingClientRect()
			// Pinned: sitting right under the screen's bar, whichever scroller moves. Read off
			// the bar's ruler, which is the bar's full height whether or not the bar has
			// shown yet (components/ScreenHeader.tsx, `data-screen-bar-line`).
			const tabs = document.querySelector("[data-screen-bar-line]")?.getBoundingClientRect()
			const pinnedNow = tabs !== undefined && bar.height > 0 && Math.abs(bar.top - tabs.bottom) < 1
			const card = cardRef.current.getBoundingClientRect()
			// Open, the last of it counts as in sight: the button folds it. Folded, half of
			// it gone is gone: opening the rest up there would show the reader nothing.
			const left = card.bottom - bar.bottom
			const next = pinnedNow && card.height > 0 && left <= (open ? 8 : card.height / 2)
			setAway(next)
			if (!next) setDropped(false)
		}
		const later = () => {
			if (!frame) frame = requestAnimationFrame(measure)
		}
		// Capture: the desktop shell scrolls an inner box, and a scroll doesn't bubble.
		window.addEventListener("scroll", later, { capture: true, passive: true })
		window.addEventListener("resize", later)
		measure()
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener("scroll", later, { capture: true })
			window.removeEventListener("resize", later)
		}
	}, [open])
	const cardId = useId()
	const dropId = useId()
	const expanded = away ? dropped : open
	const rows = (showMore: boolean) => (
		<>
			{/* One grid for both, so every row's chips start at the same left edges. */}
			<div className="enc-filters">
				{quick}
				{showMore && more}
				{sort}
			</div>
			<FilterTokens tokens={tokens} />
		</>
	)
	return (
		<>
			<div
				ref={barRef}
				className="enc-finder"
				data-popup-top-bar=""
				onKeyDown={(event) => {
					if (event.key !== "Escape" || !dropped) return
					setDropped(false)
					buttonRef.current?.focus()
				}}
			>
				<div className="enc-finder__bar">
					{search}
					<button
						ref={buttonRef}
						type="button"
						className="enc-finder__toggle"
						aria-expanded={expanded}
						aria-controls={away ? dropId : cardId}
						aria-label={tokens.length > 0 ? `Filters, ${tokens.length} on` : undefined}
						onClick={() => (away ? setDropped(!dropped) : setOpenFlag(open ? "0" : "1"))}
					>
						<SlidersHorizontal aria-hidden="true" />
						Filters
						{tokens.length > 0 && <span className="enc-finder__on">{tokens.length}</span>}
						<ChevronDown aria-hidden="true" className="enc-finder__chevron" />
					</button>
					<div className="enc-toolbar__end">
						<ResetFilters scope={scope} />
						{count}
					</div>
				</div>
				{away && dropped && (
					<div id={dropId} className="enc-finder__drop enc-toolbar">
						{rows(true)}
					</div>
				)}
			</div>
			{/* Out of reach while the drop-down holds the same chips. */}
			<div ref={cardRef} id={cardId} className="enc-toolbar" inert={away && dropped}>
				{rows(open)}
			</div>
		</>
	)
}

const FLAG_VALUES = ["0", "1"] as const

/** A token whose choice carries a setting of its own (an aptitude's lowest grade) draws `control` in place of its words. */
export interface ListToken extends FilterToken {
	control?: ReactNode
}

/** Every active choice, whichever filter it came from, each with its own way off. Nothing while nothing is on. */
export function FilterTokens({ tokens }: { tokens: readonly ListToken[] }) {
	if (tokens.length === 0) return null
	return (
		<ul className="enc-tokens" aria-label="Active filters">
			{tokens.map((token) => (
				<li key={token.key} className="enc-token">
					{token.control ?? token.label}
					<button type="button" aria-label={`Remove ${token.label}`} onClick={token.remove}>
						<X aria-hidden="true" />
					</button>
				</li>
			))}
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
 * Clears the search box, every filter and the sort in one go. Hidden while
 * everything is already at its default, so it never sits there doing nothing.
 */
function ResetFilters({ scope }: { scope: string }) {
	const active = useHasRememberedFilters(scope)
	if (!active) return null
	return (
		<button type="button" className="enc-reset" onClick={() => resetRememberedFilters(scope)}>
			<RotateCcw aria-hidden="true" />
			Reset filters
		</button>
	)
}

/** `label` names the box for a screen reader; `placeholder` may say more ("by skill or uma name"). */
export function SearchBox({ label, placeholder, value, onChange }: {
	label: string
	placeholder?: string
	value: string
	onChange: (value: string) => void
}) {
	return (
		<div className="enc-search">
			<Search aria-hidden="true" />
			<input
				type="search"
				aria-label={label}
				placeholder={placeholder ?? `${label}...`}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			/>
		</div>
	)
}

/** "112 umas": how many matched, announced politely as the filters change. */
export function Count({ children }: { children: string }) {
	return <p className="enc-count" aria-live="polite">{children}</p>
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
export function PickChips<T extends string>({ label, short, options, picks, onChange, onToggle, even = false, wide = false, after }: {
	label: string
	short?: string
	options: PickOption<T>[]
	picks: readonly T[]
	onChange: (picks: T[]) => void
	onToggle?: (value: T) => void
	even?: boolean
	/** Too long for half the card: a row of its own at every width. */
	wide?: boolean
	after?: ReactNode
}) {
	const toggle = onToggle ?? ((value: T) => onChange(togglePick(picks, value)))
	return (
		<div role="group" aria-label={label} className={wide ? "enc-filter enc-filter--wide" : "enc-filter"}>
			<FilterLabel label={label} short={short} />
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
export function AddFilter<T extends string>({ label, prompt, options, picks, onChange, after }: {
	label: string
	prompt: string
	options: readonly { value: T; label: string }[]
	picks: readonly T[]
	onChange: (picks: T[]) => void
	after?: ReactNode
}) {
	return (
		<div role="group" aria-label={label} className="enc-filter">
			<FilterLabel label={label} />
			<div className="enc-filter__chips">
				<label className="enc-grade">
					<select aria-label={prompt} value="" onChange={(event) => onChange([...picks, event.target.value as T])}>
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
 */
export function SortControl<T extends string>({ options, value, onChange, reversed, onReverse, children }: {
	options: { value: T; label: string; group?: string }[]
	value: T
	onChange: (value: T) => void
	reversed: boolean
	onReverse: () => void
	children?: ReactNode
}) {
	const loose = options.filter((option) => !option.group)
	const groups = [...new Set(options.flatMap((option) => (option.group ? [option.group] : [])))]
	return (
		<div role="group" aria-label="Sort" className="enc-filter">
			<FilterLabel label="Sort" />
			<div className="enc-filter__chips">
				<label className="enc-grade">
					<select aria-label="Sort by" value={value} onChange={(event) => onChange(event.target.value as T)}>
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
				{children}
				<button type="button" className="enc-chip" title="Turn the order round" onClick={onReverse}>
					<ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
					{directionWords(value, reversed)}
				</button>
			</div>
		</div>
	)
}

/**
 * "Turf at least [A]": the lowest grade one picked aptitude column lets
 * through, in that pick's token. A native select, so a phone gets its own
 * picker for eight grades rather than eight more chips.
 */
export function GradeSelect({ label, column, options, value, onChange }: {
	/** Names the select for a screen reader: "Lowest Mile grade". */
	label: string
	/** The column's word before "at least". */
	column: string
	options: { value: string; label: string }[]
	value: string
	onChange: (value: string) => void
}) {
	return (
		<label className="enc-grade">
			<span aria-hidden="true">{column} at least</span>
			<select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
				{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
			</select>
		</label>
	)
}
