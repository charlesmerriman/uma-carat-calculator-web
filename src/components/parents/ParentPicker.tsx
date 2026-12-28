/**
 * Who stands as a parent: the window Team Trials' planned runners and My
 * team's umas share (notes/pvp-parents-plan.md, PR 3), drawn by the page's own
 * skin (parentSkin.ts). Veterans are managed on the Collection page and only
 * picked here.
 */

import { useMemo, useState } from "react"
import { Lock, Trash2 } from "lucide-react"
import { useCandidateAffinity, type CandidateAffinity } from "../../hooks/useCandidateAffinity"
import { useCharacterNicknames } from "../../hooks/useCharacterNicknames"
import { useVeteranFilters } from "../../hooks/useVeteranFilters"
import type { LegacyPosition, PlannedParent } from "../../types/parents"
import type { CatalogueUma } from "../../types/pvpTeam"
import { nicknamesOf } from "../../utils/characterNicknames"
import { canBeParent, parentAbove, parentAt, siblingOf, type ParentBook } from "../../utils/parents"
import { nameMatches } from "../../utils/searchText"
import { SPARK_PLACE_LABELS, tileSparks, type SparkNeed } from "../../utils/veteranFilters"
import { whiteSparkCount, type Spark } from "../../utils/veteranGameData"
import { gradeLabel } from "../../utils/veteranGrade"
import { tileFlag } from "../../utils/veteranLook"
import { SparkChip } from "../collection/LineageCard"
import { PickerFiltersButton } from "../filters/PickerFilters"
import { VeteranBar, VeteranPanel } from "../filters/VeteranFilters"
import { favoriteIconSrc } from "../team-trials/gameArt"
import { AffinityFigure, AffinityLine } from "./AffinityFigure"
import type { ParentSkin } from "./parentSkin"

/** How many tiles a list draws before "Show more": a long Collection is hundreds of portraits. */
const PAGE = 30

type ParentTab = "mine" | "plan"

/**
 * The game's favorite: the export's lock (`is_locked`), confirmed to be what the
 * game marks as a favorite (plan-3, T10). The word is the game's own, as its
 * texture names it (`utx_btn_favorite`) in Global's US spelling. The switch that
 * keeps only them is VeteranBar's.
 */
const FAVORITE_LABEL = "Favorite"

/**
 * A favorite's mark, before her label and memo: the icon the player chose for
 * her in the game (gameArt.ts favoriteIconSrc), or a plain lock from an API
 * that sends no icon. Either way it is named "Favorite" for a screen reader.
 */
function FavoriteMark({ icon, className }: { icon: number | null | undefined; className: string }) {
	const src = favoriteIconSrc(icon)
	if (src) return <img className={className} src={src} alt={FAVORITE_LABEL} />
	return (
		<>
			<Lock aria-hidden="true" />
			<span className="sr-only">{FAVORITE_LABEL}</span>
		</>
	)
}

/** A candidate's affinity, the last line of her row: her figure and the change she makes. */
function CandidateFigure({ value, classes }: { value: CandidateAffinity | null; classes: ParentSkin["classes"] }) {
	if (!value) return null
	return (
		<span className={classes.tileAffinity} data-band={value.affinity.firm ? value.affinity.band : undefined}>
			<AffinityFigure affinity={value.affinity} change={value.change} classes={classes} named />
		</span>
	)
}

/**
 * A veteran's own sparks on her row: the coloured ones and the white ones asked
 * for by name, the other white ones counted, as her parent card reads at rest.
 * Under them the ones asked for that her parents carry, so what she is listed
 * for is on her row.
 */
function CandidateSparks({ sparks, needs, parents, classes }: {
	sparks: readonly Spark[] | null
	needs: readonly SparkNeed[]
	parents: readonly Spark[]
	classes: ParentSkin["classes"]
}) {
	const { named, whites } = tileSparks(sparks ?? [], needs)
	const hers = named.length > 0 || whites > 0
	if (!hers && parents.length === 0) return null
	return (
		<span className={classes.sparksRoot}>
			{hers && (
				<span className={classes.sparks}>
					{named.map((spark) => (
						<SparkChip key={spark.id} spark={spark} small />
					))}
					{whites > 0 && <small>+ {whiteSparkCount(whites)}</small>}
				</span>
			)}
			{parents.length > 0 && (
				<span className={classes.sparks}>
					<small>{SPARK_PLACE_LABELS.parents}</small>
					{/* Both parents may carry the same one. */}
					{parents.map((spark, index) => (
						<SparkChip key={index} spark={spark} small />
					))}
				</span>
			)}
		</span>
	)
}

/** The rows a page's rule allows, then the ones it blocks, each in the order they came. */
function allowedFirst<T extends { uma: CatalogueUma }>(rows: T[], blockReason: ((uma: CatalogueUma) => string | null) | undefined): T[] {
	if (!blockReason) return rows
	return [...rows.filter(({ uma }) => blockReason(uma) === null), ...rows.filter(({ uma }) => blockReason(uma) !== null)]
}

/**
 * One of an uma's two parents, or one of a parent's own two: "My veterans", an
 * uma the player has trained (linked, so her sparks count), or "Any uma", an
 * outfit alone (a friend's veteran, or one not trained yet).
 *
 * What the server would refuse is never offered (calculatorapi/parents.py):
 * the child's own character and the other parent's, in any outfit, on both
 * lists (canBeParent), and on My veterans the veteran already picked beside
 * her. Every outfit in the catalogue can be trained (pvp_catalogue sends
 * trainees only). `blockReason` is a page's own rule on top, My team's release
 * date: those tiles stay in the list, last, with the reason in place of a press.
 *
 * My veterans sort and filter with the site's shared veteran filters
 * (notes/veteran-pickers-plan.md): newest first until another sort is picked,
 * by her sparks and where they sit, by her letters and by the favorites the
 * player set in the game. A parent's place remembers its picks apart from a
 * place under one, where only her own sparks count. An uma the page
 * blocks stays last whatever the sort. "Any uma" is by name, with the search
 * alone. Opens on My veterans when there are any; not remembered, so the slot
 * picker's remembered tab is left alone.
 *
 * Round 3 (notes/team-trials-plan-3.md, 2026-12-18): a favorite wears the icon
 * the player gave her in the game (T10), a row shows her label and the
 * game's memo, and the search reads both. Each row shows the affinity she
 * would make in this place and the change from whoever is there now, and the
 * bar shows the figure as it stands (item 7, hooks/useCandidateAffinity.ts).
 * Since 2026-12-26 a veteran's row shows her own sparks too, from the record
 * that figure is worked out from, and says when she was added by Partner ID.
 */
export function ParentPicker({ skin, guest, book, title, trainee, child, parents, position, blockReason, onPick, onRemove, onClose }: {
	skin: ParentSkin
	/** Not signed in: no veterans, so the window is "Any uma" alone, with no tabs. */
	guest: boolean
	book: ParentBook
	title: string
	/** The uma being planned, whose affinity the figures are. */
	trainee: CatalogueUma
	/** Whose parent this place is: the trainee, or the parent it is under. */
	child: CatalogueUma
	/** Everyone picked so far. */
	parents: readonly PlannedParent[]
	position: LegacyPosition
	/** Why an uma can't be picked here, or null. */
	blockReason?: (uma: CatalogueUma) => string | null
	onPick: (parent: Pick<PlannedParent, "uma" | "trained_uma">) => void
	onRemove: () => void
	onClose: () => void
}) {
	const { Window, Button, Portrait, Chip, SearchBox, classes } = skin
	const current = parentAt(parents, position)
	const other = parentAt(parents, siblingOf(position))
	const nicknames = useCharacterNicknames()
	const [query, setQuery] = useState("")
	const [shown, setShown] = useState(PAGE)
	const text = query.trim().toLowerCase()
	const found = (uma: CatalogueUma, ...more: Array<string | null | undefined>) =>
		!text ||
		[uma.name, uma.title, ...more].some((field) => (field ?? "").toLowerCase().includes(text)) ||
		nameMatches(query, ...nicknamesOf(uma.character_id, nicknames))

	// Undefined when there is no other parent, or her outfit has left the catalogue.
	const otherUma = other ? book.umasById.get(other.uma) : undefined
	const otherVeteran = other?.trained_uma ?? null
	const veterans = useMemo(
		() =>
			[...book.veteransById.values()].flatMap((veteran) => {
				const uma = book.umasById.get(veteran.uma)
				return uma && canBeParent(uma, child, otherUma) && veteran.id !== otherVeteran ? [{ veteran, uma }] : []
			}),
		[book, child, otherUma, otherVeteran]
	)
	const umas = useMemo(
		() => [...book.umasById.values()].filter((uma) => canBeParent(uma, child, otherUma)).sort((a, b) => a.name.localeCompare(b.name)),
		[book, child, otherUma]
	)
	const [chosen, setChosen] = useState<ParentTab | null>(null)
	const tab: ParentTab = guest ? "plan" : (chosen ?? (veterans.length > 0 ? "mine" : "plan"))
	const choose = (next: ParentTab) => {
		setChosen(next)
		setShown(PAGE)
	}
	const offered = useMemo(() => veterans.map(({ veteran }) => veteran), [veterans])
	const filters = useVeteranFilters({
		window: parentAbove(position) === null ? "parent" : "under",
		veterans: offered,
		// A new order or a shorter list starts from its first tiles again.
		onChange: () => setShown(PAGE),
	})
	const { order } = filters
	// Sorted before the search narrows it, so typing never sorts a long Collection again.
	const ordered = useMemo(() => order(veterans), [order, veterans])
	// The search reads her name, title, label and memo (the game's own note on her).
	const vetRows = allowedFirst(ordered.filter(({ veteran, uma }) => filters.passes(veteran) && found(uma, veteran.label, veteran.memo)), blockReason)
	const umaRows = allowedFirst(umas.filter((uma) => found(uma)).map((uma) => ({ uma })), blockReason)
	const rows = tab === "mine" ? vetRows.length : umaRows.length
	// What each candidate does to the affinity (item 7). Only the veterans on screen are read (their wins and parents).
	const shownVeterans = tab === "mine" ? vetRows.slice(0, shown).map(({ veteran }) => veteran.id) : []
	const affinity = useCandidateAffinity({ book, trainee, parents, position, shownVeterans })
	// The filters belong to the veterans, and to a player who has some.
	const filtering = tab === "mine" && veterans.length > 0
	const search = (
		<SearchBox label={tab === "mine" ? "Search veterans" : "Search umas"} hint={tab === "mine" ? "Search a name, label or memo" : "Search an uma"} value={query} onChange={setQuery} />
	)
	/** The figure as it stands: none while this place is empty (nothing to change from). */
	const now = affinity.now && <AffinityLine affinity={affinity.now} classes={classes} />

	return (
		<Window
			title={title}
			wide
			onClose={onClose}
			foot={
				current && (
					<Button icon={Trash2} small onClick={onRemove}>
						Remove
					</Button>
				)
			}
		>
			{!guest && (
				<div className={classes.tabs} role="tablist">
					<button type="button" role="tab" aria-selected={tab === "mine"} onClick={() => choose("mine")}>
						My veterans<small>{veterans.length}</small>
					</button>
					<button type="button" role="tab" aria-selected={tab === "plan"} onClick={() => choose("plan")}>
						Any uma
					</button>
				</div>
			)}
			{filtering ? (
				<div className={`pick-head ${classes.filters}`}>
					<div className="pick-find">
						{search}
						<PickerFiltersButton filters={filters} />
					</div>
					<VeteranBar filters={filters}>
						<div className="pick-tally">
							<span>
								{!filters.waiting && `Showing ${vetRows.length} of ${veterans.length}`}
							</span>
							{now}
						</div>
					</VeteranBar>
				</div>
			) : (
				<div className={classes.bar}>
					{search}
					{now}
				</div>
			)}
			{/* One scroller for the open panel and the tiles, so on a phone the panel never squeezes the list to nothing. */}
			<div className={classes.scroll}>
				{filtering && <VeteranPanel filters={filters} className={classes.filters} />}
				<ul className={classes.list}>
					{tab === "mine"
						? vetRows.slice(0, shown).map(({ veteran, uma }) => {
								// Her label and the game's memo, both when she has both.
								const tag = [veteran.label, veteran.memo].filter(Boolean).join(" · ")
								const here = current?.trained_uma === veteran.id
								const reason = blockReason?.(uma) ?? null
								return (
									<li key={veteran.id}>
										<button type="button" className={classes.tile} aria-pressed={here} disabled={reason !== null} onClick={() => onPick({ uma: uma.id, trained_uma: veteran.id })}>
											<span className={classes.tileTop}>
												<Portrait uma={uma} grade={gradeLabel(veteran.rank_grade)} />
												<span className={classes.tileText}>
													<b title={uma.name}>{uma.name}</b>
													{uma.title && <small>{uma.title}</small>}
													{(tag || veteran.is_locked) && (
														<small className={classes.tag}>
															{veteran.is_locked && <FavoriteMark icon={veteran.favorite_icon} className={classes.favorite} />}
															{tag && <span>{tag}</span>}
														</small>
													)}
													{(veteran.source === "lookup" || veteran.is_borrowed) && <Chip>{tileFlag(veteran)?.text}</Chip>}
													{reason && <small>{reason}</small>}
													<CandidateFigure value={affinity.of({ uma: uma.id, trained_uma: veteran.id })} classes={classes} />
												</span>
											</span>
											<CandidateSparks sparks={affinity.sparksOf(veteran.id)} needs={filters.picks.needs} parents={filters.parentsSparks(veteran.id)} classes={classes} />
										</button>
									</li>
								)
							})
						: umaRows.slice(0, shown).map(({ uma }) => {
								const reason = blockReason?.(uma) ?? null
								const here = current != null && current.trained_uma == null && current.uma === uma.id
								return (
									<li key={uma.id}>
										<button type="button" className={classes.tile} aria-pressed={here} disabled={reason !== null} onClick={() => onPick({ uma: uma.id, trained_uma: null })}>
											<span className={classes.tileTop}>
												<Portrait uma={uma} />
												<span className={classes.tileText}>
													<b title={uma.name}>{uma.name}</b>
													{uma.title && <small>{uma.title}</small>}
													{reason && <small>{reason}</small>}
													<CandidateFigure value={affinity.of({ uma: uma.id, trained_uma: null })} classes={classes} />
												</span>
											</span>
										</button>
									</li>
								)
							})}
				</ul>
				{/* Waiting with the panel open, its spark rows say so already. */}
				{rows === 0 && !(filtering && filters.waiting && filters.open) && (
					<p className={classes.empty}>{tab === "mine" && veterans.length === 0 ? "None" : tab === "mine" && filters.waiting ? "Loading" : "No match"}</p>
				)}
			</div>
			{rows > shown && (
				<div className={classes.more}>
					<Button small onClick={() => setShown(shown + PAGE)}>
						Show more
					</Button>
				</div>
			)}
		</Window>
	)
}
