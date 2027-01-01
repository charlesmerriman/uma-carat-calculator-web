/**
 * "Which veteran is she?": a button under a My team member or a CM Runs
 * runner that opens a picker of the player's veterans of ONE outfit (owner,
 * 2026-10-26: a picker, not a dropdown). Each choice is a card with her
 * portrait, her grade and score ("A+ 13,815", utils/veteranGrade.ts), stats,
 * best aptitudes, skills, memo and when she was trained, so two Oguri Caps can
 * be told apart. The button names her the same way. Drawn only when there is a veteran of that
 * uma to pick (or one is linked): a member with none looks as it always did.
 *
 * From six of that outfit (FILTERS_FROM) the window has the site's shared
 * veteran filters (components/filters/VeteranFilters.tsx,
 * notes/veteran-pickers-plan.md): a search, favorites, two sorts, and by
 * letter, spark or icon. "No veteran" and the one linked now are always listed.
 *
 * An overlay like PvpCardPicker (portal, Escape and a click outside close it),
 * not a native <dialog>: it opens from inside pages that already hold one.
 * Veterans are added and edited on the Collection page, only picked here.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Check, X } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import { FramedUma } from "../FramedUma"
import { useVeteranFilters } from "../../hooks/useVeteranFilters"
import { formatDate } from "../../utils/dateFormat"
import { nameMatches } from "../../utils/searchText"
import { aptitudeSummary, statLine, veteransOf } from "../../utils/trainedUmas"
import { VETERAN_SORTS } from "../../utils/veteranFilters"
import { statsTitle, veteranTag, veteranText } from "../../utils/veteranGrade"
import { PickerFiltersButton } from "../filters/PickerFilters"
import { PickerSearch } from "../filters/PickerSearch"
import { SparkLines } from "../filters/SparkLines"
import { VeteranBar, VeteranPanel } from "../filters/VeteranFilters"
import { FavoriteMark } from "./FavoriteMark"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { TrainedUma } from "../../types/trainedUma"
import { growWindow } from "../../utils/growFrom"

/** The button as My team draws it; a caller with its own look passes `buttonClassName`. */
const BUTTON =
	"mt-1 w-full max-w-full truncate rounded-md border border-gray-600 bg-gray-900 px-1.5 py-0.5 text-left text-[11px] text-gray-200 transition hover:border-brand hover:text-brand"

/** How many of one outfit it takes before the window filters: fewer are all in view. */
const FILTERS_FROM = 6
/** They are all one uma, so not by name. */
const SORTS = VETERAN_SORTS.filter(({ value }) => value !== "name")

type PickerUma = Pick<CatalogueUma, "name" | "portrait" | "portrait_layers" | "portrait_layers_small" | "image">

export function VeteranPicker({ uma, value, veterans, oshi, onChange, buttonClassName = BUTTON }: {
	uma: Pick<CatalogueUma, "id" | "name" | "portrait" | "portrait_layers" | "portrait_layers_small" | "image"> | undefined
	/** The linked veteran's id, or null. */
	value: number | null | undefined
	veterans: TrainedUma[]
	/** Draws the rainbow frame (one of the player's favorites). */
	oshi: boolean
	onChange: (trainedUma: number | null) => void
	/** Replaces the button's classes, given whether a veteran is linked (the CM Runs runner card). */
	buttonClassName?: string | ((linked: boolean) => string)
}) {
	const [open, setOpen] = useState(false)
	const umaId = uma?.id
	const options = useMemo(() => (umaId === undefined ? [] : veteransOf(veterans, umaId)), [veterans, umaId])
	if (!uma || (options.length === 0 && !value)) return null
	const linked = options.find((veteran) => veteran.id === value)
	return (
		<>
			<button
				type="button"
				aria-label={`Veteran for ${uma.name}: ${linked ? veteranText(linked) : "none"}`}
				title={linked ? statsTitle(linked) : undefined}
				onClick={() => setOpen(true)}
				className={typeof buttonClassName === "function" ? buttonClassName(Boolean(linked)) : buttonClassName}
			>
				{linked ? veteranText(linked) : "Pick a veteran"}
			</button>
			{open && (
				<PickerOverlay
					uma={uma}
					options={options}
					value={value ?? null}
					oshi={oshi}
					onPick={(trainedUma) => {
						setOpen(false)
						if (trainedUma !== (value ?? null)) onChange(trainedUma)
					}}
					onClose={() => setOpen(false)}
				/>
			)}
		</>
	)
}

/** Her label, else her game memo, else the uma's name: the card's heading. */
function veteranName(veteran: TrainedUma, uma: Pick<CatalogueUma, "name">): string {
	return veteran.label || veteran.memo || uma.name
}

function PickerOverlay({ uma, options, value, oshi, onPick, onClose }: {
	uma: PickerUma
	options: TrainedUma[]
	value: number | null
	oshi: boolean
	onPick: (trainedUma: number | null) => void
	onClose: () => void
}) {
	useEffect(() => {
		const closeOnEscape = (keydown: KeyboardEvent) => {
			if (keydown.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [onClose])

	const filtering = options.length >= FILTERS_FROM
	const list = { uma, options, value, oshi, onPick }
	return createPortal(
		<div
			className="popup-backdrop fixed inset-0 z-[10000] flex items-center justify-center p-4"
			onMouseDown={(mouse) => {
				if (mouse.target === mouse.currentTarget) onClose()
			}}
		>
			<section
				ref={growWindow}
				role="dialog"
				aria-modal="true"
				aria-label={`Which ${uma.name} is she?`}
				className={`flex w-full max-w-lg flex-col overflow-hidden rounded-xl border border-edge bg-gray-800 shadow-2xl ${
					// A list that filters keeps the window one height, so a chip never moves from under the finger.
					filtering ? "h-[min(40rem,calc(100dvh-2rem))]" : "max-h-[min(40rem,calc(100dvh-2rem))]"
				}`}
			>
				<header className="flex items-center gap-3 border-b border-gray-700 px-4 py-3">
					<h2 className="min-w-0 flex-1 truncate text-base font-semibold text-gray-100">Which {uma.name} is she?</h2>
					<button
						type="button"
						aria-label="Close"
						onClick={onClose}
						className="flex h-8 w-8 items-center justify-center rounded-md border border-gray-600 text-gray-300 hover:bg-gray-700"
					>
						<X className="h-4 w-4" />
					</button>
				</header>
				{filtering ? (
					<FilteredChoices {...list} />
				) : (
					<div className="min-h-0 overflow-y-auto">
						<Choices {...list} />
					</div>
				)}
			</section>
		</div>,
		document.body
	)
}

interface ChoiceList {
	uma: PickerUma
	options: TrainedUma[]
	/** The linked one, or null. */
	value: number | null
	oshi: boolean
	onPick: (trainedUma: number | null) => void
}

/**
 * The list with its filters. A component of its own, so a window with too few
 * to filter never reads what another uma's was left on: it has no bar to say so.
 */
function FilteredChoices({ options, ...list }: ChoiceList) {
	const filters = useVeteranFilters({ window: "one", veterans: options })
	const { order, passes, asked, waiting } = filters
	const [query, setQuery] = useState("")
	const ordered = useMemo(() => order(options.map((veteran) => ({ veteran, uma: list.uma }))), [order, options, list.uma])
	// The one linked now stays whatever is asked for: she is the answer the window opened on.
	const shown = ordered
		.map(({ veteran }) => veteran)
		.filter((veteran) => veteran.id === list.value || (passes(veteran) && nameMatches(query, veteran.label, veteran.memo)))
	return (
		<>
			<div className="pick-head">
				<div className="pick-find">
					<PickerSearch label="Search veterans" hint="Search a label or memo" value={query} onChange={setQuery} />
					<PickerFiltersButton filters={filters} />
				</div>
				<VeteranBar filters={filters} sorts={SORTS} />
			</div>
			{/* One scroller for the open panel and the list, so on a phone the panel never squeezes the list to nothing. */}
			<div className="min-h-0 flex-1 overflow-y-auto">
				<VeteranPanel filters={filters} />
				<Choices
					{...list}
					options={shown}
					sparksOf={(veteran) => {
						const sparks = asked(veteran.id)
						return sparks && <SparkLines hers={sparks.her} parents={sparks.parents} className="mt-1 block min-w-0" line="pvp-kin-tile__sparks" />
					}}
				/>
				{/* Waiting with the panel open, its spark rows say so already. */}
				{waiting
					? !filters.open && <OguriLoading in="panel">Loading</OguriLoading>
					: shown.length === 0 && <p className="px-4 pb-6 pt-3 text-center text-sm text-gray-400">No match</p>}
			</div>
		</>
	)
}

/** "No veteran", then a card for each. */
function Choices({ uma, options, value, oshi, onPick, sparksOf }: ChoiceList & {
	/** Under her card's figures: the sparks asked for. */
	sparksOf?: (veteran: TrainedUma) => ReactNode
}) {
	const choice = (selected: boolean) =>
		`press flex w-full items-center gap-3 rounded-lg border p-2 text-left transition ${
			selected ? "border-brand bg-brand/10" : "border-gray-600 bg-gray-700/40 hover:border-gray-500 hover:bg-gray-700"
		}`

	return (
		// The header's edges; closer under open filters, which bring the room above it.
		<ul className="flex flex-col gap-2 px-4 py-3 [.pick-panel:not(:empty)+&]:pt-1">
			{/* First, always: with a dozen veterans of one uma, "none" at the
			    bottom of a scrolled list was the hardest choice to reach (a tester). */}
			<li>
				<button type="button" aria-pressed={value === null} onClick={() => onPick(null)} className={choice(value === null)}>
					<span className="flex-1 text-sm text-gray-300">No veteran</span>
					{value === null && <Check className="h-4 w-4 text-brand" aria-hidden="true" />}
				</button>
			</li>
			{options.map((veteran) => {
				const strong = aptitudeSummary(veteran.apt)
				return (
					<li key={veteran.id}>
						<button type="button" aria-pressed={veteran.id === value} onClick={() => onPick(veteran.id)} className={choice(veteran.id === value)}>
							<FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} small={uma.portrait_layers_small} oshi={oshi} alt="" className="w-12 shrink-0" />
							<span className="min-w-0 flex-1">
								<span className="flex items-center gap-1.5 text-sm font-semibold text-gray-100">
									{veteran.is_locked && <FavoriteMark icon={veteran.favorite_icon} className="h-5 w-5 shrink-0 object-contain" lockClassName="h-3.5 w-3.5 shrink-0" />}
									<span className="truncate">{veteranName(veteran, uma)}</span>
									{veteranTag(veteran) && <span className="shrink-0 rounded bg-brand/15 px-1.5 py-px text-xs text-brand">{veteranTag(veteran)}</span>}
									{veteran.is_borrowed && <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-gray-400">Borrowed</span>}
								</span>
								<span className="block text-xs text-gray-300">{statLine(veteran)}</span>
								<span className="block text-xs text-gray-400">
									{[strong, `${veteran.skills.length} ${veteran.skills.length === 1 ? "skill" : "skills"}`, veteran.trained_at && `trained ${formatDate(veteran.trained_at)}`]
										.filter(Boolean)
										.join(" · ")}
								</span>
								{veteran.memo && <span className="block text-xs italic text-gray-400">“{veteran.memo}”</span>}
								{sparksOf?.(veteran)}
							</span>
							{veteran.id === value && <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />}
						</button>
					</li>
				)
			})}
		</ul>
	)
}
