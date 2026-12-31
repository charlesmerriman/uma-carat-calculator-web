/**
 * The umas marked on Legend Races, between the planner's rows: where each one's
 * line goes. A step AFTER `buildPlannerRows`, never a kind of its own in there:
 * the share picture and a posted plan draw that builder's rows, and these are for
 * the calculator alone. So `PlannerRow` doesn't know them, and neither can those.
 *
 * Lines are for show. Every banner's row goes through untouched, with the index
 * its resources are read by, and nothing here is read by the projection.
 *
 * EACH LINE IS A ROW OF ITS OWN, not one row for all that stand together. Deleting
 * the banner between two groups makes them one: with a row per group one of the
 * two would go and its umas be drawn anew in the other, twice on screen for a
 * moment and with a jump. This way each line is the same line, wherever it stands.
 */

import { plannedBannerTimeline } from "./bannerHelpers"
import type { PlannerRow } from "./plannerSections"

/** What placing a line needs: who, and the instant she is ready. */
export interface ReadyUma {
	uma: { id: number }
	at: number
}

/** A row of the calculator's list. Narrow on `kind`. */
export type SheetRow<T extends ReadyUma> =
	| PlannerRow
	| { kind: "legend"; key: string; ready: T; isLast: boolean }
	/** The button under a folded group's first line. `group` is what `openGroups` holds. */
	| { kind: "legend-more"; key: string; group: string; hidden: number; isOpen: boolean }

/** As a scenario band (PlannerSectionBand): more than three in one place fold to the first. */
const FOLD_ABOVE = 3

const startOf = (row: PlannerRow): number => {
	const iso = row.kind === "banner" ? plannedBannerTimeline(row.banner)?.start_date : row.markers[0].startDate
	return iso ? new Date(iso).getTime() : NaN
}

/** `umas`, soonest first, each above the first row that starts after her day, or below the last. */
export function withLegendLines<T extends ReadyUma>(rows: PlannerRow[], umas: T[], openGroups: ReadonlySet<string>): SheetRow<T>[] {
	// No plan, no lines: there is nothing for them to stand between or after.
	if (umas.length === 0 || rows.length === 0) return rows

	const places = new Map<number, T[]>()
	for (const ready of umas) {
		// A row with no date is never "after" anything (NaN).
		const next = rows.findIndex((row) => startOf(row) > ready.at)
		const place = next === -1 ? rows.length : next
		places.set(place, [...(places.get(place) ?? []), ready])
	}

	const linesAt = (place: number): SheetRow<T>[] => {
		const group = places.get(place)
		if (!group) return []
		const name = `legend-${group[0].uma.id}`
		const folds = group.length > FOLD_ABOVE
		const isOpen = openGroups.has(name)
		const lines: SheetRow<T>[] = (folds && !isOpen ? group.slice(0, 1) : group).map((ready, index) => ({
			kind: "legend",
			key: `legend-${ready.uma.id}`,
			ready,
			// The button is the group's last when there is one.
			isLast: !folds && index === group.length - 1,
		}))
		if (folds) lines.push({ kind: "legend-more", key: `${name}-more`, group: name, hidden: group.length - 1, isOpen })
		return lines
	}
	return [...rows.flatMap((row, place) => [...linesAt(place), row]), ...linesAt(rows.length)]
}
