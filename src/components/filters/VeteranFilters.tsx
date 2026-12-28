/**
 * The filters of a window that lists the player's veterans, in the three places
 * the uma and card pickers keep theirs (PickerFilters.tsx says why): the
 * Filters button beside the search (that file's PickerFiltersButton),
 * VeteranBar always in view, and VeteranPanel, the FIRST THING INSIDE the
 * list's scroller. What is picked stays under the panel, folded or not: a
 * letter or an icon as a token, a spark as a line of its own (SparkFilters.tsx).
 *
 * Which rows the panel has is the window's kind (utils/veteranFilters.ts
 * VETERAN_ROWS); the state is hooks/useVeteranFilters.ts.
 */

import type { ReactNode } from "react"
import type { VeteranFilters } from "../../hooks/useVeteranFilters"
import { APTITUDE_GROUPS } from "../../utils/encyclopedia"
import { DEFAULT_GRADE, aptitudeTokens } from "../../utils/encyclopediaFilters"
import type { FilterToken } from "../../utils/listFilters"
import { aptitudeColumns, withAptitudes } from "../../utils/pickerFilters"
import { VETERAN_ROWS, VETERAN_SORTS, onlyFavorites, type FavoritePick } from "../../utils/veteranFilters"
import { favoriteIconSrc } from "../team-trials/gameArt"
import { FilterTokens, PickChips, SortControl, type PickOption } from "./filterParts"
import { PickerBarLine, PickerSwitch } from "./PickerFilters"
import { SparkNeeds, SparkRows } from "./SparkFilters"

/** The icons these veterans wear, then "No icon". The game shows its icons without names, so a number stands in for a screen reader. */
function iconOptions(icons: readonly number[]): PickOption<FavoritePick>[] {
	return [
		...icons.map((icon) => ({ value: `${icon}` as const, label: `Favorite ${icon}`, icon: favoriteIconSrc(icon) ?? undefined })),
		{ value: "none", label: "No icon" },
	]
}

/**
 * The Favorites switch and Sort, over `sorts`. `lead` comes before them: the
 * list's own control. `children` is the line under them: how many show, and the
 * window's own figure.
 */
export function VeteranBar({ filters, sorts = VETERAN_SORTS, lead, children }: {
	filters: VeteranFilters
	sorts?: typeof VETERAN_SORTS
	lead?: ReactNode
	children?: ReactNode
}) {
	const { picks, change, offer, panelId } = filters
	return (
		<PickerBarLine panelId={panelId}>
			{lead}
			{offer.favorites && (
				<PickerSwitch label="Favorites" on={onlyFavorites(picks.favorites)} onChange={(on) => change({ favorites: on ? ["any"] : [] })} />
			)}
			<SortControl
				options={sorts}
				value={picks.sort}
				onChange={(sort) => change({ sort })}
				reversed={picks.reversed}
				onReverse={() => change({ reversed: !picks.reversed })}
				bare
			/>
			{children}
		</PickerBarLine>
	)
}

/** `className`: the window's own look for these pieces, as on its bar. */
export function VeteranPanel({ filters, className = "" }: { filters: VeteranFilters; className?: string }) {
	const { window, picks, change, offer, open, panelId } = filters
	const icons = offer.icons.length > 0 ? iconOptions(offer.icons) : []
	const tokens: FilterToken[] = [
		...aptitudeTokens({
			picksOf: (group) => picks.aptitudes.filter((key) => aptitudeColumns(group).includes(key)),
			onChange: (group, next) => change({ aptitudes: withAptitudes(picks.aptitudes, group, next) }),
			minOf: (key) => picks.mins[key] ?? DEFAULT_GRADE,
			onMin: (key, grade) => change({ mins: { ...picks.mins, [key]: grade } }),
		}),
		...icons.filter((option) => picks.favorites.includes(option.value)).map((option) => ({
			key: `icon:${option.value}`,
			label: option.label,
			icon: option.icon,
			remove: () => change({ favorites: picks.favorites.filter((pick) => pick !== option.value) }),
		})),
	]
	return (
		<div id={panelId} className={`pick-panel pick-panel--inset ${className}`}>
			{open && (
				<div className="enc-filters">
					{VETERAN_ROWS[window].map((row) => {
						if (row === "sparks") return <SparkRows key={row} filters={filters} />
						if (row === "icon") {
							if (icons.length === 0) return null
							return (
								<PickChips
									key={row}
									label="Icon"
									options={icons}
									// "any" has no chip of its own, so while the switch alone is on "All" isn't lit either.
									picks={picks.favorites}
									onChange={(next) => change({ favorites: next.filter((pick) => pick !== "any") })}
									wide
								/>
							)
						}
						const group = APTITUDE_GROUPS.find((entry) => entry.id === row)
						if (!group) return null
						return (
							<PickChips
								key={row}
								label={group.label}
								options={group.keys}
								picks={picks.aptitudes.filter((key) => aptitudeColumns(row).includes(key))}
								onChange={(next) => change({ aptitudes: withAptitudes(picks.aptitudes, row, next) })}
								even
								wide
							/>
						)
					})}
				</div>
			)}
			<FilterTokens tokens={tokens} />
			<SparkNeeds filters={filters} />
		</div>
	)
}
