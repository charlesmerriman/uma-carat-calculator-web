/**
 * The Collection's veterans as tiles, under the search and the filters every
 * list of the player's veterans has (components/filters/VeteranFilters.tsx,
 * notes/veteran-pickers-plan.md), with a menu of her umas and her five stats
 * to sort by. A tile is a button: tapping one opens her card (VeteranCard.tsx)
 * beside the list on a wide screen, in its place on a phone. The search and
 * the Uma menu are utils/veteranList.ts, the rest utils/veteranFilters.ts.
 *
 * A tile tells two veterans of one uma apart at a glance: her label or game
 * memo (else the uma's name, with the outfit on its own line so a narrow tile
 * never cuts it off), the game's grade and score (the way the game names
 * one), and her five stats in their colours. While a spark is asked for, the
 * ones she is listed for come last. Every uma is FramedUma, the rainbow frame
 * for a favorite.
 *
 * EVERY VETERAN IS DRAWN, with no "Show more": a link and the way back from
 * her card scroll to her tile, so it has to be there. A Collection can hold a
 * thousand, so a tile draws again only when something on it changed (memo),
 * and the tiles follow the controls a moment later (useDeferredValue): a chip
 * lights at once, however many tiles its answer brings back. Another order
 * draws the first of them and adds the rest a few at a time (useFirstFew).
 */

import { memo, startTransition, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from "react"
import { Search } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import { EmptyBox } from "../EmptyBox"
import { FramedUma } from "../FramedUma"
import { FlagChip, GradeBadge } from "./veteranBadges"
import { PickerFiltersButton } from "../filters/PickerFilters"
import { SparkLines } from "../filters/SparkLines"
import { VeteranBar, VeteranPanel } from "../filters/VeteranFilters"
import { STAT_COLORS, tileFlag, tileLines } from "../../utils/veteranLook"
import { formatScore, gradeLabel, statsTitle } from "../../utils/veteranGrade"
import { STAT_KEYS, STAT_LABELS } from "../../utils/trainedUmas"
import { COLLECTION_SORTS } from "../../utils/veteranFilters"
import { GlidingList } from "../../motion/library/GlidingList"
import { LandingVeterans } from "../../motion/library/LandingVeterans"
import { RollingCount } from "../RollingCount"
import type { VeteranFind, umaChoices } from "../../utils/veteranList"
import type { VeteranFilters } from "../../hooks/useVeteranFilters"
import type { PvpCatalogueIndex } from "../../hooks/usePvpCatalogue"
import type { TrainedUma } from "../../types/trainedUma"
import type { PortraitLayers } from "../../types/portraitLayers"
import type { Spark } from "../../utils/veteranGameData"

/** More tiles than this window holds: one is about 120 pixels tall, and they stand in four columns at most. */
const fillWindow = () => Math.ceil(window.innerHeight / 30)
/** The first of them have stopped moving by then, on a slow phone as well (motion/library/filterGlide.ts). */
const REST_AFTER_MS = 900
/** How many of the rest at a time: each lot is laid out in one go. */
const MORE = 20

/**
 * How many tiles to draw. All of them, but for the moment after `turn` changed: putting three
 * hundred in another order is a tenth of a second in which nothing on the page moves, and only the
 * first few are ever seen do it. The rest follow in handfuls, and the list is whole again.
 */
function useFirstFew(turn: string, count: number): number {
	const [drawn, setDrawn] = useState(Infinity)
	const [drawnFor, setDrawnFor] = useState(turn)
	if (drawnFor !== turn) {
		setDrawnFor(turn)
		setDrawn(fillWindow())
	}
	useEffect(() => {
		if (drawn >= count) return
		const more = setTimeout(() => startTransition(() => setDrawn(drawn + MORE)), drawn === fillWindow() ? REST_AFTER_MS : 0)
		return () => clearTimeout(more)
	}, [drawn, count])
	return drawn
}

export function VeteranList({ veterans, choices, shown, filters, find, onFind, index, oshiIds, openId, onOpen, isImporting, wasEmptyRef }: {
	/** All of them, before anything narrows them. Kept between renders. */
	veterans: readonly TrainedUma[]
	/** The Uma menu's. */
	choices: ReturnType<typeof umaChoices>
	/** The ones everything lets through, in order. Kept between renders. */
	shown: readonly TrainedUma[]
	filters: VeteranFilters
	find: VeteranFind
	onFind: (find: VeteranFind) => void
	index: PvpCatalogueIndex
	oshiIds: ReadonlySet<number>
	/** The veteran whose card is open, ringed. */
	openId: number | null
	onOpen: (veteran: number) => void
	/** The import panel is open over the list. */
	isImporting: boolean
	/** There were no veterans until now. */
	wasEmptyRef: RefObject<boolean>
}) {
	const { asked, picks } = filters
	const listRef = useRef<HTMLUListElement>(null)
	// Everything asked of the list but the search: what the tiles slide for.
	const order = JSON.stringify([picks, find.uma])
	const rows = useMemo(() => shown.map((veteran) => ({ veteran, asked: asked(veteran.id) })), [shown, asked])
	const list = useMemo(() => ({ rows, order, veterans }), [rows, order, veterans])
	const drawn = useDeferredValue(list)
	// An import moves them as its panel goes (LandingVeterans).
	const few = useFirstFew(`${drawn.order} ${isImporting}`, drawn.rows.length)
	return (
		<section className="flex min-w-0 flex-col gap-3" aria-label="Your veterans">
			{/* On the page there is no window edge to stand off from. */}
			<div className="pick-head p-0">
				<div className="pick-find">
					{/* The shared search box, 16px on a phone: iOS zooms the page into anything smaller. */}
					<label className="field-search">
						<Search aria-hidden="true" />
						<input
							type="search"
							aria-label="Search veterans"
							placeholder="Search a name, label or memo"
							value={find.query}
							onChange={(change) => onFind({ ...find, query: change.target.value })}
							className="field text-ellipsis max-md:h-10 max-md:text-base"
						/>
					</label>
					<PickerFiltersButton filters={filters} />
				</div>
				<VeteranBar
					filters={filters}
					sorts={COLLECTION_SORTS}
					lead={
						<label className="enc-grade">
							<select
								aria-label="Uma"
								value={find.uma ?? ""}
								onChange={(change) => onFind({ ...find, uma: change.target.value ? Number(change.target.value) : null })}
								className="max-w-44"
							>
								<option value="">All umas</option>
								{choices.map((choice) => (
									<option key={choice.uma} value={choice.uma}>
										{choice.name} ({choice.count})
									</option>
								))}
							</select>
						</label>
					}
				>
					<div className="pick-tally">
						{!filters.waiting && <span>Showing <RollingCount value={shown.length} on={`${order} ${veterans.length}`} duration={340} /> of {veterans.length}</span>}
					</div>
				</VeteranBar>
			</div>
			<VeteranPanel filters={filters} className="p-0 empty:hidden" />

			{shown.length === 0 ? (
				// Waiting with the panel open, its spark rows say so already.
				filters.waiting ? !filters.open && <OguriLoading in="panel">Loading</OguriLoading> : <EmptyBox>No match</EmptyBox>
			) : (
				<LandingVeterans veterans={drawn.veterans} list={listRef} isImporting={isImporting} wasEmptyRef={wasEmptyRef}>
					<GlidingList on={drawn.order} list={listRef}>
						<ul ref={listRef} className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2.5">
							{drawn.rows.slice(0, few).map(({ veteran, asked: sparks }) => {
								const uma = index.umasById.get(veteran.uma)
								return (
									<li key={veteran.id}>
										<VeteranTile
											veteran={veteran}
											umaName={uma?.name ?? "Unknown uma"}
											portrait={uma?.portrait ?? null}
											layers={uma?.portrait_layers} small={uma?.portrait_layers_small}
											oshi={oshiIds.has(veteran.uma)}
											her={sparks?.her}
											parents={sparks?.parents}
											open={veteran.id === openId}
											onOpen={onOpen}
										/>
									</li>
								)
							})}
						</ul>
					</GlidingList>
				</LandingVeterans>
			)}
		</section>
	)
}

const VeteranTile = memo(function VeteranTile({ veteran, umaName, portrait, layers, small, oshi, her, parents, open, onOpen }: {
	veteran: TrainedUma
	umaName: string
	portrait: string | null
	layers?: PortraitLayers | null
	small?: PortraitLayers | null
	oshi: boolean
	her?: readonly Spark[]
	parents?: readonly Spark[]
	open: boolean
	onOpen: (veteran: number) => void
}) {
	const grade = gradeLabel(veteran.rank_grade)
	const flag = tileFlag(veteran)
	const { title, sub } = tileLines(veteran, umaName)
	return (
		<button
			type="button"
			id={`veteran-${veteran.id}`}
			aria-pressed={open}
			onClick={() => onOpen(veteran.id)}
			className={`flex w-full min-w-0 flex-col gap-2.5 rounded-xl border p-2.5 pr-3 text-left transition ${
				open ? "border-brand bg-brand/10 ring-1 ring-brand" : "border-edge bg-(--card-fill) hover:border-gray-500"
			}`}
		>
			<span className="flex min-w-0 items-center gap-3">
				<span className="relative shrink-0">
					<FramedUma src={portrait} layers={layers} small={small} oshi={oshi} alt="" className="w-15" />
					{grade && (
						<GradeBadge
							grade={grade}
							className={`absolute -bottom-1.5 -left-1.5 h-7 w-8 ${grade.length > 2 ? "text-[10px]" : "text-xs"}`}
						/>
					)}
				</span>
				<span className="flex min-w-0 flex-1 flex-col gap-px">
					<span className="truncate text-sm font-semibold text-gray-100">{title}</span>
					<span className="truncate text-xs text-gray-400">{sub}</span>
					{veteran.rank_score != null && (
						<span className="font-display mt-0.5 text-[15px] font-bold text-gray-100">{formatScore(veteran.rank_score)}</span>
					)}
					{flag && (
						<FlagChip tone={flag.tone} title={flag.title} className="mt-1 self-start">
							{flag.text}
						</FlagChip>
					)}
				</span>
			</span>
			{/* Her stats in the game's order, each over its colour, across the whole
			    tile: under the name alone, four-digit stats ran into each other. */}
			<span className="grid grid-cols-5 gap-1.5" title={statsTitle(veteran)}>
				{STAT_KEYS.map((key) => (
					<span
						key={key}
						className="border-t-2 pt-0.5 text-center text-[11px] font-semibold tabular-nums text-gray-200"
						style={{ borderTopColor: STAT_COLORS[key] }}
					>
						<span className="sr-only">{STAT_LABELS[key]} </span>
						{veteran[key]}
					</span>
				))}
			</span>
			{her && parents && <SparkLines hers={her} parents={parents} className="block min-w-0" line="pvp-kin-tile__sparks" />}
		</button>
	)
})
