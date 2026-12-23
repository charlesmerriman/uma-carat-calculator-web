/**
 * /app/umas: every trainee outfit, from the PvP catalogue the team builder and
 * Ctrl+K already load (GET /pvp-catalogue, public). Search by name or id,
 * filter by where it is out, starting stars, aptitudes, growth and the year
 * she came out, sort by name,
 * release, game id or one aptitude, either way round; a tile opens the
 * outfit's page.
 */

import { useMemo } from "react"
import { useListAddress } from "../../hooks/useListAddress"
import { useRememberedFilter, useRememberedPicks } from "../../hooks/useRememberedFilter"
import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { umaHref } from "../../utils/encyclopediaRoutes"
import { splitOutfit } from "../../utils/umaName"
import { EncyclopediaFrame } from "./EncyclopediaTabs"
import { GroupedGrid } from "./groups"
import { gradeKey, groupsFor, letterKey, releaseKey, releaseYear, umaIdKey } from "../../utils/encyclopediaGroups"
import { Count, SearchBox, Toolbar } from "./listFilters"
import { Chips, MatchChips, PickChips, SortControl } from "../filters/filterParts"
import { useEntryDates } from "../../hooks/useEntryDates"
import type { AptitudeKey } from "../../types/pvpTeam"
import { EmptyNote, GridSkeleton, JpTag, OwnedMark, Stars, TileLink } from "./pieces"
import { useOwned } from "../../hooks/useOwned"
import {
	APTITUDE_GROUPS, APTITUDE_KEYS, OWNED_OPTIONS, PAGE_CONTAINER, REVERSED_VALUES, SHARED_OWNED_KEY,
	SHARED_WHERE_KEY, SHARED_WHERE_VALUES, STAR_OPTIONS, UMA_SORT_OPTIONS, WHERE_OPTIONS,
	aptitudeFact, colourStyle, countLine, filterUmas, listWhere, ownedMatches, sortAptitude,
	sortByValue, sortFact, sortList, sortsHighFirst, values,
	type OwnedFilter, type SharedWhere, type UmaSortOrder,
} from "../../utils/encyclopedia"
import { DEFAULT_GRADE, GRADE_VALUES, GROWTH_OPTIONS, UMA_ADDRESS, aptitudeTokens, umaDetailsPass, yearOptions } from "../../utils/encyclopediaFilters"
import { MATCH_OPTIONS, choiceTokens, knownPicks, pickTokens, type Match } from "../../utils/listFilters"

export const UmaListPage = () => (
	<EncyclopediaFrame>
		<UmaListBody />
	</EncyclopediaFrame>
)

const UmaListBody = () => {
	useListAddress(UMA_ADDRESS)
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	// Remembered for the tab, so a trip to an uma's page and back keeps them (useRememberedFilter).
	const [query, setQuery] = useRememberedFilter<string>("umas:query", "")
	// Where and Collection are the settings every list shares (SHARED_WHERE_KEY).
	const [sharedWhere, setWhere] = useRememberedFilter<SharedWhere>(SHARED_WHERE_KEY, "all", SHARED_WHERE_VALUES)
	const where = listWhere(sharedWhere)
	const [stars, setStars] = useRememberedPicks("umas:stars", values(STAR_OPTIONS))
	const owned = useOwned()
	const [ownedFilter, setOwnedFilter] = useRememberedFilter<OwnedFilter>(SHARED_OWNED_KEY, "all", values(OWNED_OPTIONS))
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
	// The Collection filter and the ticks only for a signed-in player with something in their Collection.
	const showOwned = owned.signedIn && !owned.empty
	const picked = useMemo(
		() => ({ aptitudes: aptitudes.picks, growth: knownPicks(growthPicks, growth), growthMatch, years: knownPicks(yearPicks, years) }),
		[aptitudes.picks, growthPicks, growth, growthMatch, yearPicks, years]
	)
	const umas = useMemo(() => {
		if (catalogue.status !== "ready") return []
		const found = filterUmas(catalogue.catalogue.umas, query, where, stars, catalogue.catalogue.character_nicknames)
			.filter((uma) => ownedMatches(showOwned ? ownedFilter : "all", owned.umas, uma.id))
			.filter((uma) => umaDetailsPass(uma, picked, dates))
		// An aptitude sort reads the grade, best first; an unimported one goes last.
		return sortedAptitude
			? sortByValue(found, (uma) => uma.apt[sortedAptitude] ?? null, sortsHighFirst(sort, reversed))
			: sortList(found, sort as "name" | "release" | "game_id", dates, reversed)
	}, [catalogue, query, where, stars, owned, ownedFilter, showOwned, picked, sort, sortedAptitude, dates, reversed])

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
	const colours = all?.character_colours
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
		...choiceTokens({ filter: "where", options: WHERE_OPTIONS, value: where, none: "all", onChange: setWhere }),
		...(showOwned ? choiceTokens({ filter: "owned", options: OWNED_OPTIONS, value: ownedFilter, none: "all", onChange: setOwnedFilter }) : []),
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

	const tile = (uma: (typeof umas)[number]) => {
		// "Special Week (Summer)": her name, then the outfit on its own quiet line.
		// Her original outfit shows its title instead ("Special Dreamer").
		const { base, outfit } = splitOutfit(uma.name)
		const line = outfit ?? (uma.title ?? "").replace(/^\[|\]$/g, "")
		// What the list is sorted by, under the facts: "ID 100101", a date, "Mile A".
		const fact = sortedAptitude ? aptitudeFact(uma.apt, sortedAptitude) : sortFact(sort, uma, dates)
		return (
			<li key={uma.id}>
				{/* Her character's two colours as the bar under her frame; grey for one the game files don't cover. */}
				<TileLink resource="uma" recordId={uma.id} to={umaHref(uma.game_id as number)} className="enc-tile enc-tile--uma" style={colourStyle(colours?.[String(uma.character_id)])}>
					{showOwned && owned.umas.has(uma.id) && <OwnedMark />}
					<FramedUma src={uma.portrait} layers={uma.portrait_layers} oshi={oshiIds.has(uma.id)} className="enc-tile__art" />
					<span className="enc-tile__silk" aria-hidden="true" />
					<span className="enc-tile__name">{base}</span>
					{line && <span className="enc-tile__sub">{line}</span>}
					<span className="enc-tile__facts">
						<Stars count={uma.rarity ?? 3} />
						{!uma.on_global && <JpTag />}
					</span>
					{fact && <span className="enc-tile__effect">{fact}</span>}
				</TileLink>
			</li>
		)
	}

	return (
		<div className={PAGE_CONTAINER}>
			<Toolbar
				scope="umas"
				search={<SearchBox label="Search umas" placeholder="Search by name or ID..." value={query} onChange={setQuery} />}
				count={catalogue.status === "ready" && <Count>{countLine(umas.length, "uma", "umas")}</Count>}
				tokens={tokens}
				quick={
					<>
						<PickChips label="Stars" options={STAR_OPTIONS} picks={stars} onChange={setStars} />
						<Chips label="Where" options={WHERE_OPTIONS} value={where} onChange={setWhere} />
						{/* The chips in even columns, so Distance and Style line up on a phone (the team, 2026-11-17). */}
						{APTITUDE_GROUPS.filter((group) => group.id !== "surface").map(aptitudeRow)}
					</>
				}
				more={
					<>
						{APTITUDE_GROUPS.filter((group) => group.id === "surface").map(aptitudeRow)}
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
						{showOwned && <Chips label="Collection" options={OWNED_OPTIONS} value={ownedFilter} onChange={setOwnedFilter} />}
					</>
				}
				sort={
					<SortControl
						options={UMA_SORT_OPTIONS}
						value={sort}
						onChange={setSort}
						reversed={reversed}
						onReverse={() => setReversed(reversed ? "0" : "1")}
					/>
				}
			/>
			{catalogue.status === "loading" ? (
				<GridSkeleton label="Loading umas" />
			) : catalogue.status === "error" ? (
				<EmptyNote>The uma list didn't load. Reload the page to try again.</EmptyNote>
			) : umas.length === 0 ? (
				<EmptyNote>No uma matches that.</EmptyNote>
			) : (
				<GroupedGrid scope="umas" items={umas} groups={groups} tile={tile} noun={["uma", "umas"]} className="enc-grid enc-grid--umas" />
			)}
		</div>
	)
}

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
