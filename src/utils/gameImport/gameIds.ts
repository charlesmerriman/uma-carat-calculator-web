/**
 * The game's ids for umas, support cards and skills, each with the site's: what
 * reading an export needs of the catalogue, small enough to hand to the
 * Collection's worker (collectionWork.ts).
 */

import type { PvpCatalogue } from "../../types/pvpTeam"

export interface GameIds {
	umas: Array<[number, number]>
	cards: Array<[number, number]>
	skills: Array<[number, number]>
}

const pairs = (rows: Array<{ id: number; game_id?: number | null }>) =>
	rows.flatMap((row): Array<[number, number]> => (row.game_id != null ? [[row.game_id, row.id]] : []))

export const gameIdsOf = (catalogue: Pick<PvpCatalogue, "umas" | "support_cards" | "skills">): GameIds => ({
	umas: pairs(catalogue.umas),
	cards: pairs(catalogue.support_cards),
	skills: pairs(catalogue.skills),
})
