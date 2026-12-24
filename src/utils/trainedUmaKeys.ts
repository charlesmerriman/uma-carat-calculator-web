/**
 * Finding a veteran by the game's number for her (`import_key`).
 *
 * A number is unique only inside one game account. After the Collection was
 * overwritten with another account, two held veterans can share one: the
 * current one, and one kept for a logged CM run (`missing_from_import`). At
 * most one of them is unflagged, and she is the one a new file means.
 */

import type { CatalogueUma } from "../types/pvpTeam"
import type { TrainedUma } from "../types/trainedUma"

/** The veterans by their number, the current one where two share it. */
export function veteransByNumber(veterans: Iterable<TrainedUma>): Map<number, TrainedUma> {
	const byNumber = new Map<number, TrainedUma>()
	for (const veteran of veterans) {
		if (veteran.import_key == null) continue
		const held = byNumber.get(veteran.import_key)
		if (!held || held.missing_from_import) byNumber.set(veteran.import_key, veteran)
	}
	return byNumber
}

/** The veterans by their number and outfit (`runnerKey`), the current one where two share both. */
export function veteransByRunner(veterans: Iterable<TrainedUma>, umasById: ReadonlyMap<number, CatalogueUma>): Map<string, TrainedUma> {
	const byRunner = new Map<string, TrainedUma>()
	for (const veteran of veterans) {
		const key = runnerKeyOf(veteran, umasById)
		if (key !== null && byRunner.get(key)?.missing_from_import !== false) byRunner.set(key, veteran)
	}
	return byRunner
}

/**
 * One runner over many stored matches: her number AND her outfit (`card`, the
 * game's id for it). Matches stay when the Collection is overwritten, so by
 * number alone the old account's games would count for the new account's uma.
 */
export const runnerKey = (importKey: number, card: number): string => `${importKey}:${card}`

/**
 * The same key for a veteran in the Collection. Her row says the outfit in the
 * site's id; the catalogue has the game's. Null for one typed in by hand (no
 * number), and for an outfit the catalogue has no game id for: she then shows
 * no figures, which is right, since nothing says which runner she was.
 */
export function runnerKeyOf(veteran: TrainedUma | null | undefined, umasById: ReadonlyMap<number, CatalogueUma>): string | null {
	const card = veteran && umasById.get(veteran.uma)?.game_id
	return veteran?.import_key != null && card != null ? runnerKey(veteran.import_key, card) : null
}
