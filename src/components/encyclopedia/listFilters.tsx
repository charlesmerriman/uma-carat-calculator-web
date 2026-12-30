/**
 * What the three lists' filters sit in: the bar and its card (Toolbar), with
 * the search box, the count and Reset (encyclopedia.css, ".enc-toolbar"). The
 * chips, the menus and Sort are components/filters/filterParts.tsx, shared with
 * the card and uma pickers; the matching is utils/listFilters.ts.
 *
 * The board's "Encyclopedia Filter Changes" (2026-11-17) set the
 * look: the chips of every row start at one left edge, whatever the label's
 * length (a grid, label above on a phone); the first chip of every row says
 * "All"; a type is its icon and a rarity lights up in its metal; and Sort is a
 * menu with a button that turns it round. A wide screen has two such columns
 * (2026-12-22); a filter never changes column, so nothing shifts sideways.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { RotateCcw, Search } from "lucide-react"
import { useNarrowScreen } from "../../hooks/useNarrowScreen"
import { resetRememberedFilters, useHasRememberedFilters, useRememberedFilter } from "../../hooks/useRememberedFilter"
import type { EncyclopediaList } from "../../utils/encyclopediaRoutes"
import type { FilterToken } from "../../utils/listFilters"
import { FilterTokens, FiltersButton } from "../filters/filterParts"
import { SharedFilters } from "./SharedFilters"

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
 * pull the list up under the reader by their height. The header's Where and
 * Collection have scrolled away by then too, so they lead the drop-down, and
 * the button's count takes them in: it counts what the button opens. Neither is
 * ever in the tokens or Reset, which are this list's own.
 *
 * `data-popup-top-bar` keeps a skill's card below the bar (pvp/hoverPopup.tsx).
 */
export function Toolbar({ scope, search, count, quick, more, startOpen = true, sort, tokens, sharedOn }: {
	/** The list's remembered-filter scope ("cards"): what Reset clears, and whose panel this is. */
	scope: EncyclopediaList
	search: ReactNode
	count?: ReactNode
	quick: ReactNode
	/** Mounted only while on show, so what it fetches waits for that too. */
	more: ReactNode
	/** Whether `more` starts open on a screen with room for it. A phone always starts folded: the list comes first. */
	startOpen?: boolean
	/** Last, after whichever filters show: it orders what they left. */
	sort: ReactNode
	tokens: readonly FilterToken[]
	/** How many of Where and Collection are on, for the pinned button's count. */
	sharedOn: number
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
	const [pinned, setPinned] = useState(false)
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
			// It parks one pixel up, under the bar's own line (.enc-finder), and a zoomed page rounds.
			const pinnedNow = tabs !== undefined && bar.height > 0 && Math.abs(bar.top - tabs.bottom) <= 1.5
			setPinned(pinnedNow)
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
	const rows = (showMore: boolean, shared?: ReactNode) => (
		<>
			{/* One grid for both, so every row's chips start at the same left edges. */}
			<div className="enc-filters">
				{shared}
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
				data-pinned={pinned || undefined}
				data-popup-top-bar=""
				onKeyDown={(event) => {
					if (event.key !== "Escape" || !dropped) return
					setDropped(false)
					buttonRef.current?.focus()
				}}
			>
				<div className="field-row enc-finder__bar">
					{search}
					<FiltersButton
						ref={buttonRef}
						className="btn"
						expanded={expanded}
						controls={away ? dropId : cardId}
						count={tokens.length + (away ? sharedOn : 0)}
						onClick={() => (away ? setDropped(!dropped) : setOpenFlag(open ? "0" : "1"))}
					/>
					<div className="enc-toolbar__end">
						<ResetFilters scope={scope} />
						{count}
					</div>
				</div>
				{away && dropped && (
					<div id={dropId} className="enc-finder__drop enc-toolbar">
						{rows(true, <SharedFilters list={scope} />)}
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
		<div className="field-search enc-search">
			<Search aria-hidden="true" />
			<input
				type="search"
				className="field"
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
