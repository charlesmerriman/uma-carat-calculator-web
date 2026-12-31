/**
 * /app/umas: every trainee outfit, from the PvP catalogue the team builder and
 * Ctrl+K already load (GET /pvp-catalogue, public). Search by name or id,
 * filter by where it is out, starting stars, aptitudes, growth and the year
 * she came out, sort by name,
 * release, game id or one aptitude, either way round; a tile opens the
 * outfit's page. Under her name a tile says what the list is sorted by, then
 * her value for each picked filter (utils/encyclopediaFacts.ts).
 *
 * A tile draws again only when something on it changed (memo, UmaTile), and the
 * grid follows the controls a moment later (useDeferredValue), as the Support
 * cards list does.
 */

import { memo, useDeferredValue, useMemo, useRef } from "react"
import { useRememberedFilter, useRememberedPicks } from "../../hooks/useRememberedFilter"
import { useCollectionFilter, useSharedWhere } from "../../hooks/useSharedFilters"
import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { GlidingList } from "../../motion/library/GlidingList"
import { umaHref } from "../../utils/encyclopediaRoutes"
import { splitOutfit } from "../../utils/umaName"
import { EncyclopediaFrame } from "./EncyclopediaTabs"
import { GroupedGrid } from "./groups"
import { TileFacts } from "./TileFacts"
import { gradeKey, groupsFor, letterKey, releaseKey, releaseYear, umaIdKey } from "../../utils/encyclopediaGroups"
import { Count, SearchBox, Toolbar } from "./listFilters"
import { MatchChips, PickChips, SortControl } from "../filters/filterParts"
import { useEntryDates } from "../../hooks/useEntryDates"
import type { AptitudeKey, CatalogueUma } from "../../types/pvpTeam"
import { EmptyNote, GridSkeleton, JpTag, OwnedMark, Stars, TileLink } from "./pieces"
import {
	APTITUDE_GROUPS, APTITUDE_KEYS, LIST_CONTAINER, REVERSED_VALUES, STAR_OPTIONS, UMA_SORT_OPTIONS,
	colourStyle, countLine, filterUmas, listWhere, ownedMatches, sortAptitude,
	sortByValue, sortList, sortsHighFirst, values,
	type ReleaseDates, type UmaSortOrder,
} from "../../utils/encyclopedia"
import { DEFAULT_GRADE, GRADE_VALUES, GROWTH_OPTIONS, aptitudeTokens, umaDetailsPass, yearOptions, type UmaPicks } from "../../utils/encyclopediaFilters"
import { umaFacts } from "../../utils/encyclopediaFacts"
import { MATCH_OPTIONS, knownPicks, pickTokens, type Match } from "../../utils/listFilters"

export const UmaListPage = () => (
	<EncyclopediaFrame column="96rem">
		<UmaListBody />
	</EncyclopediaFrame>
)

const UmaListBody = () => {
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	// Remembered for the tab, so a trip to an uma's page and back keeps them (useRememberedFilter).
	const [query, setQuery] = useRememberedFilter<string>("umas:query", "")
	// Where and Collection are every list's; their controls are in the screen's header (SharedFilters).
	const [sharedWhere] = useSharedWhere()
	const where = listWhere(sharedWhere)
	const { owned, showOwned, ownedFilter } = useCollectionFilter()
	const [stars, setStars] = useRememberedPicks("umas:stars", values(STAR_OPTIONS))
	const [sort, setSort] = useRememberedFilter<UmaSortOrder>("umas:sort", "name", values(UMA_SORT_OPTIONS))
	const [reversedFlag, setReversed] = useRememberedFilter<string>("umas:sort-reversed", "0", REVERSED_VALUES)
	const reversed = reversedFlag === "1"
	const aptitudes = useAptitudeFilter()
	const [growth, setGrowth] = useRememberedPicks("umas:growth", values(GROWTH_OPTIONS))
	const [growthMatch, setGrowthMatch] = useRememberedFilter<Match>("umas:growth-match", "all", values(MATCH_OPTIONS))
	const [yearText, setYearText] = useRememberedFilter<string>("umas:year", "")
	const years = useMemo(() => (yearText ? yearText.split(",") : []), [yearText])
	const setYears = (picks: string[]) => setYearText(picks.join(","))
	const sortedAptitude = sortAptitude(sort)
	const dates = useEntryDates("uma")
	const all = catalogue.status === "ready" ? catalogue.catalogue : null
	// Read off the whole list, before the filtering: a pick it doesn't offer is ignored.
	const growthPicks = useMemo(() => (all?.umas.some((uma) => uma.growth) ? GROWTH_OPTIONS : []), [all])
	const yearPicks = useMemo(
		() => yearOptions((all?.umas ?? []).filter((uma) => uma.game_id != null).map((uma) => releaseYear(dates.get(uma.id)))),
		[all, dates]
	)
	const picked = useMemo(
		() => ({ aptitudes: aptitudes.picks, growth: knownPicks(growthPicks, growth), growthMatch, years: knownPicks(yearPicks, years) }),
		[aptitudes.picks, growthPicks, growth, growthMatch, yearPicks, years]
	)
	const umas = useMemo(() => {
		if (catalogue.status !== "ready") return []
		const found = filterUmas(catalogue.catalogue.umas, query, where, stars, catalogue.catalogue.character_nicknames)
			.filter((uma) => ownedMatches(ownedFilter, owned.umas, uma.id))
			.filter((uma) => umaDetailsPass(uma, picked, dates))
		// An aptitude sort reads the grade, best first; an unimported one goes last.
		return sortedAptitude
			? sortByValue(found, (uma) => uma.apt[sortedAptitude] ?? null, sortsHighFirst(sort, reversed))
			: sortList(found, sort as "name" | "release" | "game_id", dates, reversed)
	}, [catalogue, query, where, stars, owned, ownedFilter, picked, sort, sortedAptitude, dates, reversed])

	// Headings for the whole list, whatever it is sorted by: a letter, a quarter,
	// an id block or a grade (utils/encyclopediaGroups.ts), filtered or not.
	const groups = useMemo(
		() => groupsFor(umas, (uma) => {
			if (sortedAptitude) return gradeKey(uma.apt[sortedAptitude])
			if (sort === "release") return releaseKey(dates.get(uma.id))
			if (sort === "game_id") return umaIdKey(uma.game_id)
			return letterKey(uma.name)
		}),
		[umas, sort, sortedAptitude, dates]
	)
	const tokens = [
		...pickTokens({ filter: "stars", options: STAR_OPTIONS, picks: stars, onChange: setStars }),
		...aptitudeTokens({
			picksOf: (group) => aptitudes.columns[group],
			onChange: (group, picks) => aptitudes.setColumns[group](picks),
			minOf: (key) => aptitudes.mins[key],
			onMin: aptitudes.setMin,
		}),
		...pickTokens({ filter: "growth", options: growthPicks, picks: growth, onChange: setGrowth, word: (label) => `${label} growth` }),
		...pickTokens({ filter: "year", options: yearPicks, picks: years, onChange: setYears }),
	]
	const aptitudeRow = (group: (typeof APTITUDE_GROUPS)[number]) => (
		<PickChips
			key={group.id}
			label={group.label}
			short={group.short}
			options={group.keys}
			picks={aptitudes.columns[group.id]}
			onChange={aptitudes.setColumns[group.id]}
			even
		/>
	)

	// Matched by "any", each has some of the picked stats, so the tiles have different numbers of lines.
	const uneven = picked.growthMatch === "any" && picked.growth.length > 1

	// What every tile reads besides its own uma: the same object until one of these changes.
	const look = useMemo<UmaLook>(() => ({ sort, picked, dates }), [sort, picked, dates])
	// Everything asked of the list but the search: what the tiles slide for (GlidingList).
	const asked = JSON.stringify([where, ownedFilter, stars, sort, reversed, aptitudes.picks, growth, growthMatch, years])
	// Everything under the controls, as one answer (CardListPage.tsx).
	const answer = useMemo(
		() => ({
			state: catalogue.status, asked, umas, groups, uneven, look,
			ownedUmas: showOwned ? owned.umas : null, colours: all?.character_colours,
		}),
		[catalogue.status, asked, umas, groups, uneven, look, showOwned, owned, all]
	)
	const drawn = useDeferredValue(answer)
	const listRef = useRef<HTMLUListElement>(null)

	// One element while its answer is the same, so a letter doesn't walk every tile to find none changed.
	const grid = useMemo(() => (
		<GroupedGrid
			scope="umas"
			listRef={listRef}
			items={drawn.umas}
			groups={drawn.groups}
			tile={(uma) => (
				<UmaTile
					key={uma.id}
					uma={uma}
					look={drawn.look}
					owned={drawn.ownedUmas?.has(uma.id) ?? false}
					oshi={oshiIds.has(uma.id)}
					colours={drawn.colours?.[String(uma.character_id)]}
				/>
			)}
			noun={["uma", "umas"]}
			className={`enc-grid enc-grid--umas${drawn.uneven ? " enc-grid--uneven" : ""}`}
		/>
	), [drawn, oshiIds])

	return (
		<div className={LIST_CONTAINER}>
			<Toolbar
				scope="umas"
				search={<SearchBox label="Search umas" placeholder="Search by name or ID..." value={query} onChange={setQuery} />}
				count={drawn.state === "ready" && <Count>{countLine(drawn.umas.length, "uma", "umas")}</Count>}
				tokens={tokens}
				sharedOn={Number(where !== "all") + Number(ownedFilter !== "all")}
				quick={
					<>
						<PickChips label="Stars" options={STAR_OPTIONS} picks={stars} onChange={setStars} />
						{/* The chips in even columns, so Distance and Style line up on a phone (the team, 2026-11-17).
						    Surface beside Stars keeps them side by side on a computer too. */}
						{APTITUDE_GROUPS.map(aptitudeRow)}
					</>
				}
				more={
					<>
						{/* Hidden on an API that doesn't send growth yet. */}
						{growthPicks.length > 0 && (
							<PickChips
								label="Growth"
								options={growthPicks}
								picks={growth}
								onChange={setGrowth}
								after={growth.length > 1 && <MatchChips label="Match growth" value={growthMatch} onChange={setGrowthMatch} />}
							/>
						)}
						{yearPicks.length > 0 && <PickChips label="Released" options={yearPicks} picks={years} onChange={setYears} />}
					</>
				}
				sort={
					<SortControl
						selectClass="field"
						options={UMA_SORT_OPTIONS}
						value={sort}
						onChange={setSort}
						reversed={reversed}
						onReverse={() => setReversed(reversed ? "0" : "1")}
					/>
				}
			/>
			{drawn.state === "loading" ? (
				<GridSkeleton label="Loading umas" />
			) : drawn.state === "error" ? (
				<EmptyNote>The uma list didn't load. Reload the page to try again.</EmptyNote>
			) : drawn.umas.length === 0 ? (
				<EmptyNote>No uma matches that.</EmptyNote>
			) : <GlidingList on={drawn.asked} list={listRef}>{grid}</GlidingList>}
		</div>
	)
}

/** What an uma's lines are worked out from besides her: the list's sort, filters and dates. */
interface UmaLook {
	sort: UmaSortOrder
	picked: UmaPicks
	dates: Map<number, ReleaseDates>
}

const UmaTile = memo(function UmaTile({ uma, look, owned, oshi, colours }: {
	uma: CatalogueUma
	look: UmaLook
	owned: boolean
	oshi: boolean
	/** Her character's two, the bar under her frame; grey for one the game files don't cover. */
	colours: readonly string[] | undefined
}) {
	// "Special Week (Summer)": her name, then the outfit on its own quiet line.
	// Her original outfit shows its title instead ("Special Dreamer").
	const { base, outfit } = splitOutfit(uma.name)
	const line = outfit ?? (uma.title ?? "").replace(/^\[|\]$/g, "")
	return (
		<li>
			<TileLink resource="uma" recordId={uma.id} to={umaHref(uma.game_id as number)} className="enc-tile enc-tile--uma" style={colourStyle(colours)}>
				{owned && <OwnedMark />}
				<FramedUma src={uma.portrait} layers={uma.portrait_layers} small={uma.portrait_layers_small} sizes={160} oshi={oshi} className="enc-tile__art" />
				<span className="enc-tile__silk" aria-hidden="true" />
				<span className="enc-tile__name">{base}</span>
				{line && <span className="enc-tile__sub">{line}</span>}
				<span className="enc-tile__facts">
					<Stars count={uma.rarity ?? 3} />
					{!uma.on_global && <JpTag />}
				</span>
				<TileFacts facts={umaFacts(uma, look.sort, look.picked, look.dates)} />
			</TileLink>
		</li>
	)
})

/**
 * The aptitude rows' remembered picks (utils/encyclopedia.ts APTITUDE_GROUPS):
 * each row's picked columns, and each column's lowest grade, A by default.
 * One remembered grade per column, so "Turf A and Dirt C" is two of them, and
 * a column turned off and on again keeps its grade for the tab.
 *
 * All ten grades share one stored key ("umas:apt-mins"), so one hook reads
 * them and the hooks' order never changes.
 */
function useAptitudeFilter() {
	const [surface, setSurface] = useRememberedPicks("umas:apt-surface", values(APTITUDE_GROUPS[0].keys))
	const [distance, setDistance] = useRememberedPicks("umas:apt-distance", values(APTITUDE_GROUPS[1].keys))
	const [style, setStyle] = useRememberedPicks("umas:apt-style", values(APTITUDE_GROUPS[2].keys))
	const [minsText, setMinsText] = useRememberedFilter<string>("umas:apt-mins", "")
	// "mile:5,turf:8": only the grades moved off A are kept.
	const mins = useMemo(() => {
		const read = Object.fromEntries(APTITUDE_KEYS.map((key) => [key, DEFAULT_GRADE])) as Record<AptitudeKey, string>
		for (const entry of minsText.split(",")) {
			const [key, grade] = entry.split(":")
			if (key in read && GRADE_VALUES.includes(grade)) read[key as AptitudeKey] = grade
		}
		return read
	}, [minsText])
	const setMin = (key: AptitudeKey, grade: string) => {
		const next = { ...mins, [key]: grade }
		setMinsText(APTITUDE_KEYS.filter((column) => next[column] !== DEFAULT_GRADE).map((column) => `${column}:${next[column]}`).join(","))
	}
	const picks = useMemo(
		() => [...surface, ...distance, ...style].map((key) => ({ key, min: mins[key] })),
		[surface, distance, style, mins]
	)
	return {
		columns: { surface, distance, style },
		setColumns: { surface: setSurface, distance: setDistance, style: setStyle },
		mins,
		setMin,
		picks,
	}
}
