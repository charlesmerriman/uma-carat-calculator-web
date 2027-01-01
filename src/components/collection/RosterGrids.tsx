/**
 * The Collection's Umas and Support cards tabs: every uma or card on Global as
 * a tile, with a summary of what the player owns above it (the redesign, owner
 * 2026-10-27; notes/collection-redesign-plan.md, PR 3).
 *
 * A tile shows its state on the art: an uma's stars and potential, a card's
 * limit break and spare copies. Tapping one the player doesn't own adds it (an
 * uma at her base stars); tapping an owned one opens a small editor under it
 * (stars and potential, or limit break and spares, and Remove). Search, All /
 * Owned / Missing, sorts that combine (utils/rosterSort.ts, newest released
 * first to start) and, in the ⋯ menu, "Start over", which empties the list
 * after a confirmation (owner, 2026-10-26). No "mark everything" button: too
 * easy to fill a collection with things the player doesn't have.
 *
 * Every change is a grid edit through services/rosterQueries.ts: on screen at
 * once, saved in order a moment later, several taps to a request
 * (services/rosterSaveQueue.ts). An import later REPLACES the list (ImportPanel
 * says so).
 *
 * JP-only umas and cards (`on_global: false`) are not offered: nobody owns
 * them on Global. Unowned tiles are greyed; the uma tiles keep the site's
 * frame (FramedUma), the rule for every uma, and an open editor rings it.
 *
 * Every tile is drawn, hundreds of them, so one draws again only when its own
 * stars, copies or editor changed (memo). It is handed those as plain values
 * and never its roster row, which is a new object after most edits (the query
 * cache compares rows by their place in the list). What the player asks
 * the grid for (the search, All / Owned / Missing, the chips, the sorts)
 * reaches the tiles a moment after its control (useDeferredValue), so typing
 * never waits for them. What they own never lags: a tap shows at once.
 */

import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react"
import { Link } from "react-router-dom"
import { ArrowDown, ArrowUp, Minus, MoreHorizontal, Plus, Search, X } from "lucide-react"
import { EmptyBox } from "../EmptyBox"
import { FramedUma } from "../FramedUma"
import { FramedCard } from "../FramedCard"
import { RollingCount } from "../RollingCount"
import { GlidingList } from "../../motion/library/GlidingList"
import { useColourIn } from "../../motion/library/useColourIn"
import { useMarksLand } from "../../motion/library/useMarksLand"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { LIMIT_BREAKS, STAR_LEVELS, cardSummary, limitBreakLabel, umaSummary, type RosterView } from "../../utils/roster"
import {
	CARD_SORTS,
	DEFAULT_SORT,
	UMA_SORTS,
	addStep,
	directionLabel,
	sortBySteps,
	typeRank,
	type CardSortKey,
	type SortStep,
	type UmaSortKey,
} from "../../utils/rosterSort"
import { collectionCardRelease, earliestRelease } from "../../utils/cardRelease"
import { parseApiDate } from "../../utils/dateFormat"
import { CARD_TYPE_COLORS } from "../../utils/cardTypes"
import type { CatalogueSupportCard, CatalogueUma } from "../../types/pvpTeam"
import type { OwnedCardRow, OwnedUmaRow, RosterChanges } from "../../types/roster"
import { CARD_LINK_TITLE, hoverCardProps } from "../../utils/hoverCards"
import { nameMatches } from "../../utils/searchText"
import { nicknamesOf } from "../../utils/characterNicknames"
import { useCharacterNicknames } from "../../hooks/useCharacterNicknames"
import { growMenu } from "../../utils/growFrom"

const CARD_TYPES = ["speed", "stamina", "power", "guts", "wit", "friend", "group"] as const
const CARD_TYPE_LABELS: Record<string, string> = {
	speed: "Speed", stamina: "Stamina", power: "Power", guts: "Guts", wit: "Wit", friend: "Friend", group: "Group",
}
const RARITIES = [
	{ rarity: 3, label: "SSR" },
	{ rarity: 2, label: "SR" },
	{ rarity: 1, label: "R" },
]
const RARITY_LABELS: Record<number, string> = { 3: "SSR", 2: "SR", 1: "R" }
/** The API's ceiling on spare copies (ROSTER_SPARE_COPIES_MAX). */
const SPARE_COPIES_MAX = 99

/** A name, or one of her nicknames (never shown), holds the query. */
const matches = (name: string, query: string, nicknames: readonly string[] = []) => nameMatches(query, name, ...nicknames)
const time = (iso: string | null | undefined) => (iso ? (parseApiDate(iso)?.getTime() ?? null) : null)
const inView = (view: RosterView, owned: boolean) => view === "all" || (view === "owned") === owned

/** Close something open on Escape or a press outside `ref`. Re-subscribes per render, which is cheap. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
	useEffect(() => {
		if (!open) return
		const onPointer = (event: PointerEvent) => {
			if (!ref.current?.contains(event.target as Node)) onClose()
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose()
		}
		document.addEventListener("pointerdown", onPointer)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("pointerdown", onPointer)
			document.removeEventListener("keydown", onKey)
		}
	}, [ref, open, onClose])
}

/** The sorts in use as chips (flip, remove), plus "Add a sort" and Reset. */
function SortBar<Key extends string>({ steps, options, onChange }: {
	steps: Array<SortStep<Key>>
	options: Array<{ key: Key; label: string; desc: boolean }>
	onChange: (steps: Array<SortStep<Key>>) => void
}) {
	const label = (key: Key) => options.find((option) => option.key === key)?.label ?? key
	const unused = options.filter((option) => !steps.some((step) => step.key === option.key))
	const isDefault = steps.length === 1 && steps[0].key === DEFAULT_SORT[0].key && steps[0].desc === DEFAULT_SORT[0].desc
	return (
		<div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sort">
			<span className="field-label">Sort</span>
			{steps.map((step, position) => (
				<span key={step.key} className={`chip max-sm:min-h-8 ${steps.length > 1 ? "pr-1" : ""}`}>
					{position > 0 && <span className="text-gray-400">then</span>}
					<button
						type="button"
						onClick={() => onChange(steps.map((each) => (each.key === step.key ? { ...each, desc: !each.desc } : each)))}
						className="flex items-center gap-1 hover:text-brand"
						title="Flip the order"
					>
						{label(step.key)}, {directionLabel(step.key, step.desc)}
						{step.desc ? <ArrowDown className="h-3 w-3" aria-hidden="true" /> : <ArrowUp className="h-3 w-3" aria-hidden="true" />}
					</button>
					{steps.length > 1 && (
						<button
							type="button"
							aria-label={`Stop sorting by ${label(step.key)}`}
							onClick={() => onChange(steps.filter((each) => each.key !== step.key))}
							className="-my-1 rounded-full p-1.5 text-gray-400 hover:text-highlight"
						>
							<X className="h-3 w-3" />
						</button>
					)}
				</span>
			))}
			{unused.length > 0 && (
				<select
					aria-label="Add a sort"
					value=""
					onChange={(change) => change.target.value && onChange(addStep(steps, change.target.value as Key, options))}
					className="field"
				>
					<option value="">+ Then by…</option>
					{unused.map((option) => (
						<option key={option.key} value={option.key}>
							{option.label}
						</option>
					))}
				</select>
			)}
			{!isDefault && (
				<button type="button" onClick={() => onChange([{ ...DEFAULT_SORT[0] } as SortStep<Key>])} className="px-1 text-xs text-gray-400 hover:text-brand">
					Reset
				</button>
			)}
		</div>
	)
}

/** All / Owned / Missing, each with its count. */
function ViewSwitch({ view, onView, owned, total }: { view: RosterView; onView: (view: RosterView) => void; owned: number; total: number }) {
	const views: Array<{ id: RosterView; label: string; count: number }> = [
		{ id: "all", label: "All", count: total },
		{ id: "owned", label: "Owned", count: owned },
		{ id: "missing", label: "Missing", count: total - owned },
	]
	return (
		<div role="group" aria-label="Show" className="switch-tray">
			{views.map((entry) => (
				<button
					key={entry.id}
					type="button"
					aria-pressed={view === entry.id}
					onClick={() => onView(entry.id)}
				>
					{entry.label} <span className={`font-medium ${view === entry.id ? "" : "text-gray-400"}`}>{entry.count}</span>
				</button>
			))}
		</div>
	)
}

/** The ⋯ menu: Start over, which asks once before emptying the list. The Pulls tab has it too, with Download. */
export function MoreMenu({ ownedCount, what, hint = `Empties your ${what}, to mark them again or import them fresh.`, onDownload, onClear }: {
	ownedCount: number
	/** "umas" / "support cards", for the confirmation. */
	what: string
	/** The line under the button; null for none. */
	hint?: string | null
	/** Saves the list as a file. */
	onDownload?: () => void
	onClear: () => void
}) {
	const [open, setOpen] = useState(false)
	const [confirming, setConfirming] = useState(false)
	const ref = useRef<HTMLDivElement>(null)
	const close = () => {
		setOpen(false)
		setConfirming(false)
	}
	useDismiss(ref, open, close)
	return (
		<div ref={ref} className="relative">
			<button
				type="button"
				aria-label="More list actions"
				aria-expanded={open}
				onClick={() => (open ? close() : setOpen(true))}
				className="btn btn-icon"
			>
				<MoreHorizontal aria-hidden="true" />
			</button>
			{open && (
				<div ref={growMenu} className="popup absolute right-0 top-full z-30 mt-2 flex w-72 flex-col gap-2 p-3">
					{confirming ? (
						<>
							<p className="text-sm text-gray-200">Remove {ownedCount > 1 && "all "}{ownedCount} {what}? This can&apos;t be undone.</p>
							<div className="btn-row">
								<button
									type="button"
									className="btn btn-danger"
									onClick={() => {
										close()
										onClear()
									}}
								>
									Remove all
								</button>
								<button type="button" className="btn" onClick={() => setConfirming(false)}>
									Keep
								</button>
							</div>
						</>
					) : (
						<>
							<div className="btn-row">
								{onDownload && (
									<button
										type="button"
										className="btn"
										disabled={ownedCount === 0}
										onClick={() => {
											close()
											onDownload()
										}}
									>
										Download
									</button>
								)}
								<button type="button" className="btn" disabled={ownedCount === 0} onClick={() => setConfirming(true)}>
									Start over
								</button>
							</div>
							{(ownedCount === 0 || hint) && <p className="text-xs text-gray-400">{ownedCount === 0 ? "Nothing to remove yet." : hint}</p>}
						</>
					)}
				</div>
			)}
		</div>
	)
}

/** Search, the view switch, anything else the grid adds, and the ⋯ menu; then the sorts. */
function Toolbar({ query, onQuery, placeholder, view, onView, ownedCount, total, what, onClear, extra, children }: {
	query: string
	onQuery: (query: string) => void
	placeholder: string
	view: RosterView
	onView: (view: RosterView) => void
	ownedCount: number
	total: number
	what: string
	onClear: () => void
	/** More controls on the first line (the cards' rarity chips). */
	extra?: ReactNode
	/** Lines under it (type chips, the sorts). */
	children?: ReactNode
}) {
	return (
		<div className="flex flex-col gap-2.5">
			<div className="flex flex-wrap items-center gap-2">
				<label className="field-search min-w-48 flex-[0_1_19rem]">
					<span className="sr-only">Search</span>
					<Search aria-hidden="true" />
					<input type="search" value={query} onChange={(change) => onQuery(change.target.value)} placeholder={placeholder} className="field" />
				</label>
				<ViewSwitch view={view} onView={onView} owned={ownedCount} total={total} />
				{extra}
				<span className="flex-1" />
				<MoreMenu ownedCount={ownedCount} what={what} onClear={onClear} />
			</div>
			{children}
		</div>
	)
}

/** A summary card above a grid: what the player owns at a glance, and the save line. */
function Summary({ label, children, status }: { label: string; children: ReactNode; status: ReactNode }) {
	return (
		<section aria-label={label} className="card-panel flex flex-wrap items-center gap-x-7 gap-y-3 px-5 py-3.5">
			{children}
			<span className="ml-auto">{status}</span>
		</section>
	)
}

function Figure({ value, label }: { value: number; label: ReactNode }) {
	return (
		<span className="flex flex-col">
			<span className="num-label whitespace-normal leading-4">{label}</span>
			{/* On the bottom edge: a label that wraps on a phone leaves the row's numbers level. */}
			<span className="num-value mt-auto"><RollingCount value={value} /></span>
		</span>
	)
}

/**
 * The editor an owned tile opens, under it: a non-modal dialog that closes on
 * Escape, a press outside the tile, Done or ×. Centred under the tile and
 * nudged back inside the screen at the grid's edges.
 */
function TileEditor({ label, title, subtitle, onClose, onRemove, removeText, children }: {
	/** The dialog's accessible name. */
	label: string
	title: string
	subtitle?: string
	onClose: () => void
	onRemove: () => void
	removeText: string
	children: ReactNode
}) {
	const ref = useRef<HTMLDivElement>(null)
	useLayoutEffect(() => {
		const node = ref.current
		if (!node) return
		growMenu(node)
		// Inside the /app gate, so the window is there to measure against.
		const box = node.getBoundingClientRect()
		const margin = 8
		const shift = box.left < margin ? margin - box.left : box.right > window.innerWidth - margin ? window.innerWidth - margin - box.right : 0
		node.style.marginLeft = `${shift}px`
		node.focus()
	}, [])
	return (
		<div
			ref={ref}
			role="dialog"
			aria-label={label}
			tabIndex={-1}
			className="popup absolute left-1/2 top-full z-20 mt-2.5 flex w-64 -translate-x-1/2 flex-col gap-3 p-3.5 text-left outline-none"
		>
			<div className="flex items-start justify-between gap-2">
				<span className="flex min-w-0 flex-col">
					<span className="card-heading">{title}</span>
					{subtitle && <span className="truncate text-xs text-gray-400">{subtitle}</span>}
				</span>
				<button type="button" aria-label="Close" onClick={onClose} className="-m-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:text-gray-100">
					<X className="h-4 w-4" />
				</button>
			</div>
			{children}
			<div className="flex items-center justify-between gap-2 border-t border-edge pt-2.5">
				<button type="button" onClick={onRemove} className="min-h-9 px-1 text-sm font-semibold text-highlight hover:underline">
					{removeText}
				</button>
				<button type="button" onClick={onClose} className="btn btn-main">
					Done
				</button>
			</div>
		</div>
	)
}

/** One row of buttons in a tile editor (Stars, Potential, Limit break), one pressed. */
function Choices<Value extends number>({ label, values, current, onPick, face, name }: {
	label: string
	values: readonly Value[]
	current: Value | null
	onPick: (value: Value) => void
	face: (value: Value) => ReactNode
	name: (value: Value) => string
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<span className="field-label">{label}</span>
			<div role="group" aria-label={label} className="grid grid-cols-5 gap-1">
				{values.map((value) => (
					<button
						key={value}
						type="button"
						aria-pressed={current === value}
						aria-label={name(value)}
						onClick={() => onPick(value)}
						className={`h-10 rounded-lg border text-sm font-bold transition ${
							current === value ? "border-brand bg-brand/15 text-brand" : "border-gray-600 bg-gray-900/50 text-gray-200 hover:border-gray-500"
						}`}
					>
						{face(value)}
					</button>
				))}
			</div>
		</div>
	)
}

/**
 * A tile's open/close: the editor is open while `open`, and closing it by
 * keyboard or a button hands focus back to the tile. A press outside the tile
 * closes it and leaves focus where the press went.
 */
function useTileEditor(id: number, open: boolean, onToggle: OnToggle) {
	const tileRef = useRef<HTMLLIElement>(null)
	const buttonRef = useRef<HTMLButtonElement>(null)
	const close = () => {
		onToggle(id, false)
		buttonRef.current?.focus()
	}
	useDismiss(tileRef, open, () => onToggle(id, false))
	return { tileRef, buttonRef, close }
}

/** Opens or closes a tile's editor. One function for every tile, so it never makes one draw again. */
type OnToggle = (id: number, open: boolean) => void

/** The tile whose editor is open, one at a time. */
function useOpenTile(): [number | null, OnToggle] {
	const [editing, setEditing] = useState<number | null>(null)
	return [editing, useCallback((id, open) => setEditing(open ? id : null), [])]
}

/** An outfit's base stars, what a tap adds her at: her rarity (1 to 3) in the game. */
const baseStars = (uma: CatalogueUma): number | null => (uma.rarity && uma.rarity >= 1 && uma.rarity <= 3 ? uma.rarity : null)

const UmaTile = memo(function UmaTile({ uma, owned, stars, potential, oshi, veterans, open, onToggle, onEdit }: {
	uma: CatalogueUma
	owned: boolean
	/** Null when she isn't owned, or the player never set them. */
	stars: number | null
	potential: number | null
	oshi: boolean
	/** How many of the player's veterans are this outfit: a link to them. */
	veterans: number
	open: boolean
	onToggle: OnToggle
	onEdit: (changes: RosterChanges) => void
}) {
	const { tileRef, buttonRef, close } = useTileEditor(uma.id, open, onToggle)
	// Her Encyclopedia page (early access). The tile is the add/edit button, so
	// the name under it is the link: a link inside a button is invalid.
	const page = useEncyclopediaHrefs().uma(uma.id)
	const set = (change: { stars?: number; talent_level?: number }) => onEdit({ umas: [{ uma: uma.id, owned: true, ...change }] })
	return (
		<li ref={tileRef} className={`relative flex min-w-0 flex-col items-center gap-1.5 ${open ? "" : "tile-lift"}`}>
			<button
				ref={buttonRef}
				type="button"
				data-tile={uma.id}
				aria-label={owned ? `${uma.name}, owned` : uma.name}
				aria-haspopup={owned ? "dialog" : undefined}
				aria-expanded={owned ? open : undefined}
				title={owned ? "Tap to change her stars or potential." : "Tap to add her."}
				onClick={() => (owned ? onToggle(uma.id, !open) : onEdit({ umas: [{ uma: uma.id, owned: true, stars: baseStars(uma) }] }))}
				className={`relative w-full rounded-[10.75%] transition ${open ? "ring-2 ring-brand ring-offset-2 ring-offset-gray-900" : ""}`}
			>
				<FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} small={uma.portrait_layers_small} sizes={144} oshi={oshi} alt="" className={`w-full transition ${owned ? "" : "opacity-40 grayscale hover:opacity-70"}`} />
				{owned ? (
					<>
						<span className="art-badge absolute inset-x-[9%] bottom-[8%] flex justify-center rounded-md text-xs leading-4 tracking-tighter" aria-hidden="true">
							{STAR_LEVELS.map((star) => (
								<span key={star} className={star <= (stars ?? 0) ? "art-on" : "art-off"}>
									★
								</span>
							))}
						</span>
						{potential !== null && (
							<span className="art-badge absolute right-[8%] top-[8%] rounded-md px-1.5 text-[10.5px] font-bold leading-[17px]" aria-hidden="true">
								P{potential}
							</span>
						)}
					</>
				) : (
					<AddBadge />
				)}
			</button>
			{page ? (
				// The tile's click edits her, so her name is what opens her card.
				<Link
					to={page}
					{...hoverCardProps("uma", uma.id)}
					title={CARD_LINK_TITLE}
					className={`tile-lift__under line-clamp-2 min-h-8 w-full text-center text-xs leading-tight transition hover:text-brand hover:underline ${owned ? "text-gray-100" : "text-gray-400"}`}
				>
					{uma.name}
				</Link>
			) : (
				<span className={`tile-lift__under line-clamp-2 min-h-8 w-full text-center text-xs leading-tight transition ${owned ? "text-gray-100" : "text-gray-400"}`}>{uma.name}</span>
			)}
			{veterans > 0 && (
				<Link to={`/app/collection?uma=${uma.id}`} className="tile-lift__under -mt-1 text-[11.5px] font-medium text-brand transition hover:underline">
					{veterans === 1 ? "1 veteran" : `${veterans} veterans`}
				</Link>
			)}
			{open && owned && (
				<TileEditor
					label={`${uma.name}: stars and potential`}
					title={uma.name}
					onClose={close}
					onRemove={() => {
						close()
						onEdit({ umas: [{ uma: uma.id, owned: false }] })
					}}
					removeText="Remove"
				>
					<Choices
						label="Stars"
						values={STAR_LEVELS}
						current={stars}
						onPick={(value) => set({ stars: value })}
						face={(value) => <span className={`text-lg leading-none ${value <= (stars ?? 0) ? "text-brand" : "text-gray-500"}`}>★</span>}
						name={(value) => (value === 1 ? "1 star" : `${value} stars`)}
					/>
					<Choices
						label="Potential"
						values={STAR_LEVELS}
						current={potential}
						onPick={(talent_level) => set({ talent_level })}
						face={(level) => level}
						name={(level) => `Potential ${level}`}
					/>
				</TileEditor>
			)}
		</li>
	)
})

function AddBadge() {
	return (
		<span className="absolute bottom-[7%] right-[7%] flex h-6 w-6 items-center justify-center rounded-full border border-gray-500 bg-gray-800 text-gray-200" aria-hidden="true">
			<Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
		</span>
	)
}

export function OwnedUmasGrid({ umas, owned, releases, oshiIds, veteranCounts, isImporting, status, onEdit, onClear }: {
	umas: CatalogueUma[]
	owned: OwnedUmaRow[]
	/** First Global banner start per uma, in ms (utils/cardRelease.ts). */
	releases: ReadonlyMap<number, number>
	oshiIds: ReadonlySet<number>
	/** How many veterans the player has of each outfit. */
	veteranCounts: ReadonlyMap<number, number>
	/** The import panel is open over the grid. */
	isImporting: boolean
	/** The save line (SaveStatus), drawn in the summary. */
	status: ReactNode
	onEdit: (changes: RosterChanges) => void
	onClear: () => void
}) {
	const [query, setQuery] = useState("")
	const nicknames = useCharacterNicknames()
	const [view, setView] = useState<RosterView>("all")
	const [steps, setSteps] = useState<Array<SortStep<UmaSortKey>>>([{ ...DEFAULT_SORT[0] }])
	const [editing, onToggle] = useOpenTile()
	const listRef = useRef<HTMLUListElement>(null)
	const byUma = useMemo(() => new Map(owned.map((row) => [row.uma, row])), [owned])
	useColourIn(listRef, byUma, isImporting)
	useMarksLand(listRef, editing, (editing !== null && byUma.get(editing)?.stars) || 0)
	const offered = useMemo(() => umas.filter((uma) => uma.on_global !== false), [umas])
	const ownedOffered = useMemo(() => offered.flatMap((uma) => byUma.get(uma.id) ?? []), [offered, byUma])
	const summary = useMemo(() => umaSummary(ownedOffered), [ownedOffered])
	const asked = useDeferredValue(useMemo(() => ({ query, view, steps }), [query, view, steps]))
	const shown = useMemo(() => {
		const launch = earliestRelease(releases)
		return sortBySteps(
			offered.filter((uma) => matches(uma.name, asked.query, nicknamesOf(uma.character_id, nicknames)) && inView(asked.view, byUma.has(uma.id))),
			asked.steps,
			(key, uma) => {
				const row = byUma.get(uma.id)
				if (key === "released") return releases.get(uma.id) ?? launch
				if (key === "acquired") return time(row?.obtained_at)
				if (key === "rarity") return uma.rarity
				if (key === "stars") return row?.stars
				if (key === "potential") return row?.talent_level
				return uma.name
			}
		)
	}, [offered, byUma, releases, nicknames, asked])
	return (
		<section className="flex flex-col gap-4" aria-label="Umas you own">
			<Summary label="Your umas at a glance" status={status}>
				{/* Four across, a phone included, so the card stays short. */}
				<span className="grid w-full grid-cols-4 gap-3 sm:flex sm:w-auto sm:gap-6">
					{/* What it counts, then the count under it: "★5 4" on one line read as 54. */}
					<Figure value={summary.five} label={<><span className="text-brand">★</span> five stars</>} />
					<Figure value={summary.four} label={<><span className="text-brand">★</span> four stars</>} />
					<Figure value={summary.threeOrFewer} label={<><span className="text-brand">★</span> three or fewer</>} />
					<Figure value={summary.potentialFive} label="at potential 5" />
				</span>
				<p className="min-w-0 flex-[1_1_16rem] text-sm text-gray-300">
					Tap an uma you own to change her stars or potential, or one you don&apos;t to add her.
				</p>
			</Summary>
			<Toolbar
				query={query}
				onQuery={setQuery}
				placeholder="Search by name"
				view={view}
				onView={setView}
				ownedCount={ownedOffered.length}
				total={offered.length}
				what="umas"
				onClear={onClear}
			>
				<SortBar steps={steps} options={UMA_SORTS} onChange={setSteps} />
			</Toolbar>
			{/* The search is left out: only a filter or a sort slides them. */}
			<GlidingList on={JSON.stringify([asked.view, asked.steps])} list={listRef}>
				<ul ref={listRef} className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-4">
					{shown.map((uma) => (
						<UmaTile
							key={uma.id}
							uma={uma}
							owned={byUma.has(uma.id)}
							stars={byUma.get(uma.id)?.stars ?? null}
							potential={byUma.get(uma.id)?.talent_level ?? null}
							oshi={oshiIds.has(uma.id)}
							veterans={veteranCounts.get(uma.id) ?? 0}
							open={editing === uma.id}
							onToggle={onToggle}
							onEdit={onEdit}
						/>
					))}
				</ul>
			</GlidingList>
			{shown.length === 0 && <EmptyBox>Nothing matches.</EmptyBox>}
		</section>
	)
}

const CardTile = memo(function CardTile({ card, limitBreak, spares, open, onToggle, onEdit }: {
	card: CatalogueSupportCard
	/** Null for a card the player doesn't own. */
	limitBreak: number | null
	spares: number
	open: boolean
	onToggle: OnToggle
	onEdit: (changes: RosterChanges) => void
}) {
	const { tileRef, buttonRef, close } = useTileEditor(card.id, open, onToggle)
	// Its Encyclopedia page, on the name: see UmaTile.
	const page = useEncyclopediaHrefs().card(card.id)
	const named = `${card.name}${card.title ? ` (${card.title})` : ""}`
	const set = (change: { limit_break?: number; spare_copies?: number }) =>
		onEdit({ support_cards: [{ support_card: card.id, owned: true, ...change }] })
	const owned = limitBreak !== null
	const rarity = card.rarity ? RARITY_LABELS[card.rarity] : undefined
	return (
		<li ref={tileRef} className={`relative flex min-w-0 flex-col gap-1.5 ${open ? "" : "tile-lift"}`}>
			<button
				ref={buttonRef}
				type="button"
				data-tile={card.id}
				aria-label={`${named}${owned ? ", owned" : ""}`}
				aria-haspopup={owned ? "dialog" : undefined}
				aria-expanded={owned ? open : undefined}
				title={owned ? "Tap to change its limit break or spare copies." : "Tap to add it."}
				onClick={() => (owned ? onToggle(card.id, !open) : onEdit({ support_cards: [{ support_card: card.id, owned: true }] }))}
				className={`relative block w-full rounded-md transition ${open ? "ring-2 ring-brand ring-offset-2 ring-offset-gray-900" : ""}`}
			>
				{/* An owned card wears the game's limit-break diamonds, bottom left
				    (the team's overlays, owner 2026-11-02); the words are for a
				    screen reader. A card not owned is greyed, with no diamonds. */}
				<FramedCard
					card={card}
					limitBreaks={limitBreak}
					className={`w-full transition ${owned ? "" : "opacity-40 grayscale hover:opacity-70"}`}
				/>
				{owned ? (
					<>
						<span className="sr-only" data-testid="limit-break-badge">
							{limitBreakLabel(limitBreak)}
						</span>
						{spares > 0 && (
							// Top left: the type icon has the top right corner.
							<span className="art-badge absolute left-[6%] top-[5%] rounded-md px-1.5 text-[10.5px] font-bold leading-[17px]" title="Spare copies">
								+{spares}
							</span>
						)}
					</>
				) : (
					<AddBadge />
				)}
			</button>
			<span className="tile-lift__under flex min-w-0 flex-col transition">
				<span className={`flex min-w-0 items-center gap-1.5 text-xs font-semibold ${owned ? "text-gray-100" : "text-gray-400"}`}>
					<span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CARD_TYPE_COLORS[card.card_type ?? ""] ?? "var(--color-gray-500)" }} aria-hidden="true" />
					{page ? (
						<Link to={page} {...hoverCardProps("card", card.id)} title={CARD_LINK_TITLE} className="min-w-0 truncate transition-colors hover:text-brand hover:underline">
							{card.name}
						</Link>
					) : (
						<span className="truncate">{card.name}</span>
					)}
				</span>
				{card.title && <span className="truncate text-[11px] text-gray-400">{card.title}</span>}
			</span>
			{open && owned && (
				<TileEditor
					label={`${card.name}: limit break and spare copies`}
					title={card.name}
					subtitle={[rarity, card.title].filter(Boolean).join(" · ")}
					onClose={close}
					onRemove={() => {
						close()
						onEdit({ support_cards: [{ support_card: card.id, owned: false }] })
					}}
					removeText="Remove"
				>
					<Choices
						label="Limit break"
						values={LIMIT_BREAKS}
						current={limitBreak}
						onPick={(limit_break) => set({ limit_break })}
						face={(value) => (value >= 4 ? "MLB" : value)}
						name={limitBreakLabel}
					/>
					<div className="flex items-center justify-between gap-2">
						<span className="flex min-w-0 flex-col">
							<span className="field-label">Spare copies</span>
							<span className="text-[11px] text-gray-400">Beyond the one in use</span>
						</span>
						<span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-gray-600 bg-gray-900/50 p-0.5">
							<button
								type="button"
								aria-label="One fewer spare copy"
								disabled={spares <= 0}
								onClick={() => set({ spare_copies: spares - 1 })}
								className="flex h-8 w-8 items-center justify-center rounded-md text-gray-200 hover:bg-gray-700 disabled:text-gray-600 disabled:hover:bg-transparent"
							>
								<Minus className="h-4 w-4" />
							</button>
							<span className="min-w-6 text-center text-sm font-bold text-gray-100" aria-live="polite">
								{spares}
							</span>
							<button
								type="button"
								aria-label="One more spare copy"
								disabled={spares >= SPARE_COPIES_MAX}
								onClick={() => set({ spare_copies: spares + 1 })}
								className="flex h-8 w-8 items-center justify-center rounded-md text-gray-200 hover:bg-gray-700 disabled:text-gray-600 disabled:hover:bg-transparent"
							>
								<Plus className="h-4 w-4" />
							</button>
						</span>
					</div>
				</TileEditor>
			)}
		</li>
	)
})

export function OwnedCardsGrid({ cards, owned, releases, isImporting, status, onEdit, onClear }: {
	cards: CatalogueSupportCard[]
	owned: OwnedCardRow[]
	/** First Global banner start per card, in ms (utils/cardRelease.ts). */
	releases: ReadonlyMap<number, number>
	/** The import panel is open over the grid. */
	isImporting: boolean
	/** The save line (SaveStatus), drawn in the summary. */
	status: ReactNode
	onEdit: (changes: RosterChanges) => void
	onClear: () => void
}) {
	const [query, setQuery] = useState("")
	const nicknames = useCharacterNicknames()
	const [view, setView] = useState<RosterView>("all")
	const [cardType, setCardType] = useState<string | null>(null)
	const [rarity, setRarity] = useState<number | null>(null)
	const [steps, setSteps] = useState<Array<SortStep<CardSortKey>>>([{ ...DEFAULT_SORT[0] }])
	const [editing, onToggle] = useOpenTile()
	const listRef = useRef<HTMLUListElement>(null)
	const byCard = useMemo(() => new Map(owned.map((row) => [row.support_card, row])), [owned])
	useColourIn(listRef, byCard, isImporting)
	useMarksLand(listRef, editing, (editing !== null && byCard.get(editing)?.limit_break) || 0)
	const offered = useMemo(() => cards.filter((card) => card.on_global !== false), [cards])
	const summary = useMemo(() => cardSummary(offered, owned, CARD_TYPES), [offered, owned])
	const asked = useDeferredValue(
		useMemo(() => ({ query, view, cardType, rarity, steps }), [query, view, cardType, rarity, steps])
	)
	const shown = useMemo(
		() => sortBySteps(
			offered.filter(
				(card) =>
					(matches(card.name, asked.query, nicknamesOf(card.character_id, nicknames)) || matches(card.title, asked.query)) &&
					inView(asked.view, byCard.has(card.id)) &&
					(asked.cardType === null || card.card_type === asked.cardType) &&
					(asked.rarity === null || card.rarity === asked.rarity)
			),
			asked.steps,
			(key, card) => {
				const row = byCard.get(card.id)
				if (key === "released") return collectionCardRelease(card, releases)
				if (key === "acquired") return time(row?.obtained_at)
				if (key === "rarity") return card.rarity
				if (key === "limit_break") return row?.limit_break
				if (key === "type") return typeRank(card.card_type)
				return card.name
			}
		),
		[offered, byCard, releases, nicknames, asked]
	)
	return (
		<section className="flex flex-col gap-4" aria-label="Support cards you own">
			<Summary label="Your support cards at a glance" status={status}>
				{/* Not a Figure: the two lines read as one sentence. */}
				<span className="flex flex-col">
					<span className="num-value"><RollingCount value={summary.mlb} className="text-brand" /> at MLB</span>
					<span className="num-label">of the {summary.owned} you own</span>
				</span>
				{/* Three across on a phone: at four, "Stamina" and "Friend" were cut to "Sta" and "Frien". */}
				<ul className="grid min-w-0 flex-[1_1_28rem] grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-4 lg:grid-cols-7">
					{summary.byType.map((entry) => (
						<li key={entry.type} className="flex min-w-0 flex-col">
							<span className="num-label flex items-center gap-1.5">
								<span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CARD_TYPE_COLORS[entry.type] }} aria-hidden="true" />
								{CARD_TYPE_LABELS[entry.type]}
							</span>
							<span className="text-sm font-semibold tabular-nums text-gray-100">
								{entry.owned}/{entry.total}
							</span>
						</li>
					))}
				</ul>
			</Summary>
			<Toolbar
				query={query}
				onQuery={setQuery}
				placeholder="Search a name or a title"
				view={view}
				onView={setView}
				ownedCount={summary.owned}
				total={offered.length}
				what="support cards"
				onClear={onClear}
				extra={
					<div className="flex gap-1" role="group" aria-label="Rarity">
						{RARITIES.map((entry) => (
							<button
								key={entry.rarity}
								type="button"
								aria-pressed={rarity === entry.rarity}
								onClick={() => setRarity(rarity === entry.rarity ? null : entry.rarity)}
								className="chip max-sm:min-h-8"
							>
								{entry.label}
							</button>
						))}
					</div>
				}
			>
				<div className="flex flex-wrap gap-1.5" role="group" aria-label="Card type">
					{CARD_TYPES.map((type) => (
						<button key={type} type="button" aria-pressed={cardType === type} onClick={() => setCardType(cardType === type ? null : type)} className="chip max-sm:min-h-8">
							<span className="h-2 w-2 rounded-full" style={{ background: CARD_TYPE_COLORS[type] }} aria-hidden="true" />
							{CARD_TYPE_LABELS[type]}
						</button>
					))}
				</div>
				<SortBar steps={steps} options={CARD_SORTS} onChange={setSteps} />
			</Toolbar>
			{/* The search is left out: only a filter or a sort slides them. */}
			<GlidingList on={JSON.stringify([asked.view, asked.cardType, asked.rarity, asked.steps])} list={listRef}>
				<ul ref={listRef} className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-x-3 gap-y-4">
					{shown.map((card) => (
						<CardTile
							key={card.id}
							card={card}
							limitBreak={byCard.get(card.id)?.limit_break ?? null}
							spares={byCard.get(card.id)?.spare_copies ?? 0}
							open={editing === card.id}
							onToggle={onToggle}
							onEdit={onEdit}
						/>
					))}
				</ul>
			</GlidingList>
			{shown.length === 0 && <EmptyBox>Nothing matches.</EmptyBox>}
		</section>
	)
}
