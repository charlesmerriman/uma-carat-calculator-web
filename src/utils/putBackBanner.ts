import type { UserPlannedBanner } from "../types"
import { nextTempId, plannedBannerKey, type BannerKey } from "./bannerHelpers"

/** A row by the banner it is on, which it keeps when a save gives it another id. */
const rowKey = (row: UserPlannedBanner): BannerKey | number | null => plannedBannerKey(row) ?? row.tempId ?? row.id ?? null

/** A deleted row and the rows it sat between, nearest last in `before` and first in `after`. */
export interface DeletedBanner {
	row: UserPlannedBanner
	before: (BannerKey | number | null)[]
	after: (BannerKey | number | null)[]
}

/** The same planned row, by the number it was given. */
export const isSameRow = (a: UserPlannedBanner, b: UserPlannedBanner): boolean =>
	a.id !== undefined || b.id !== undefined ? a.id === b.id : a.tempId === b.tempId

/** Null when it is already gone: a row on its way out can still be clicked. */
export function rememberBanner(rows: UserPlannedBanner[], deleted: UserPlannedBanner): DeletedBanner | null {
	const at = rows.findIndex((row) => isSameRow(row, deleted))
	if (at === -1) return null
	return { row: rows[at], before: rows.slice(0, at).map(rowKey), after: rows.slice(at + 1).map(rowKey) }
}

/**
 * `rows` with a deleted one back in its place, or null when its banner has
 * been added again since (a banner is on the sheet once).
 *
 * WHETHER IT KEEPS ITS ID is the caller's to say. The server deletes the rows a
 * save leaves out, and refuses a whole save that names an id it no longer has:
 *
 *   deleted, undone, then saved    the server never knew: same id, same row
 *   deleted, saved, then undone    the row is gone there: no id, so the next
 *                                  save makes it again, with everything in it
 *
 * Sending no id is right even when nobody knows whether that save landed: a
 * stored row the body doesn't name is deleted as the new one is made, so there
 * is one row either way.
 */
export function putBackBanner(
	rows: UserPlannedBanner[],
	{ row, before, after }: DeletedBanner,
	{ keepId, staged }: { keepId: boolean; staged: UserPlannedBanner[] }
): UserPlannedBanner[] | null {
	const key = plannedBannerKey(row)
	if (key !== null && rows.some((other) => plannedBannerKey(other) === key)) return null

	const { id, tempId: _tempId, ...rest } = row
	// A row added meanwhile may have been handed this one's number (nextTempId counts up from the highest there is).
	const taken = [...rows, ...staged].some((other) => other.tempId === id)
	const back: UserPlannedBanner =
		keepId && id !== undefined && !taken ? { ...rest, id } : { ...rest, tempId: nextTempId(rows, staged) }

	// Beside its nearest neighbour still here: others may have been added, moved or deleted since.
	const keys = rows.map(rowKey)
	const next = after.find((neighbour) => keys.includes(neighbour))
	const last = [...before].reverse().find((neighbour) => keys.includes(neighbour))
	const at = next !== undefined ? keys.indexOf(next) : last !== undefined ? keys.indexOf(last) + 1 : rows.length
	return [...rows.slice(0, at), back, ...rows.slice(at)]
}
