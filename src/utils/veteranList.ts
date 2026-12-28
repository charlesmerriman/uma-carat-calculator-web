/**
 * What the Collection's veteran list narrows by beyond the filters every list
 * of veterans has (utils/veteranFilters.ts, which also sorts): the search and
 * the Uma menu. Pure, so each rule has a plain test
 * (src/__tests__/veteranList.test.ts).
 */

import type { TrainedUma } from "../types/trainedUma"
import { nameMatches } from "./searchText"

export interface VeteranFind {
	query: string
	/** One outfit, or null for every uma. */
	uma: number | null
}

/**
 * The veterans the search and the Uma menu keep, in the order they came.
 * `umaName` gives an outfit's name, for the search, and `umaNicknames` her
 * nicknames (never shown).
 */
export function foundVeterans(
	veterans: readonly TrainedUma[],
	{ query, uma }: VeteranFind,
	umaName: (uma: number) => string,
	umaNicknames: (uma: number) => readonly string[] = () => [],
): TrainedUma[] {
	return veterans.filter(
		(veteran) =>
			(uma === null || veteran.uma === uma) &&
			(!query.trim() ||
				nameMatches(query, [umaName(veteran.uma), veteran.label, veteran.memo].join(" "), ...umaNicknames(veteran.uma)))
	)
}

/** Every uma she has veterans of, by name, with how many: the Uma menu's choices. */
export function umaChoices(veterans: readonly TrainedUma[], umaName: (uma: number) => string): Array<{ uma: number; name: string; count: number }> {
	const counts = new Map<number, number>()
	for (const veteran of veterans) counts.set(veteran.uma, (counts.get(veteran.uma) ?? 0) + 1)
	return [...counts]
		.map(([uma, count]) => ({ uma, name: umaName(uma), count }))
		.sort((a, b) => a.name.localeCompare(b.name))
}
