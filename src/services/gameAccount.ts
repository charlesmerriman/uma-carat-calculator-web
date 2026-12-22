/**
 * The game account the site knows: the one the Collection's last import came
 * from (notes/umadump-watch-plan.md, "A second game account"). Two accounts are
 * never mixed in one Collection; the API guarantees it for the imports
 * (backend game_account.py), and everything that reads a match or a replay
 * compares its own side with this.
 *
 * It is the id in the game's own object of an imported veteran the game still
 * has. The list of veterans leaves that object out, so one veteran is read
 * whole. Both go through the query cache: a page that has them asks nothing.
 */

import type { QueryClient } from "@tanstack/react-query"
import type { TrainedUma } from "../types/trainedUma"
import { accountId } from "../utils/gameImport/gameAccount"
import { HttpError } from "./queryClient"
import { trainedUmasQuery, veteranQuery } from "./trainedUmaQueries"

export interface KnownAccount {
	/** Null: no veteran imported, or only ones from before the site kept their game object. */
	id: number | null
	/** The veterans it rests on. Not one kept only for a logged run: she may be from the account before. */
	veterans: TrainedUma[]
}

/** Read it. `fresh`: from the server, whatever the cache has. Throws an HttpError when either read fails. */
export async function readKnownAccount(client: QueryClient, fresh = false): Promise<KnownAccount> {
	const anew = { retry: false, ...(fresh ? { staleTime: 0 } : {}) }
	const veterans = (await client.fetchQuery({ staleTime: 30_000, ...trainedUmasQuery, ...anew })).filter(
		(veteran) => veteran.source === "import" && !veteran.missing_from_import
	)
	if (veterans.length === 0) return { id: null, veterans }
	// Any one will do: an import replaces the last, so all of them carry the same id.
	try {
		const { game_data } = await client.fetchQuery({ ...veteranQuery(veterans[0].id), ...anew })
		return { id: accountId(game_data?.viewer_id), veterans }
	} catch (error) {
		// Gone since the list was read: an import replaced them.
		if (!fresh && error instanceof HttpError && error.status === 404) return readKnownAccount(client, true)
		throw error
	}
}

/** The known account's id, for a page about to read files the player picked. Throws as `readKnownAccount` does. */
export const knownAccountId = async (client: QueryClient): Promise<number | null> => (await readKnownAccount(client)).id
