/** The game files of the player's veterans who stand as parents or grandparents, read once each (utils/parents.ts ParentGames). */

import { useMemo } from "react"
import { useQueries, type UseQueryResult } from "@tanstack/react-query"
import { veteranQuery } from "../services/trainedUmaQueries"
import type { VeteranDetail } from "../types/trainedUma"
import type { ParentBook, ParentGames } from "../utils/parents"
import { readVeteranGame } from "../utils/veteranGameData"

/**
 * The files of `veterans` as they come in, all in one request
 * (services/veteranBatch.ts). One with no game file (typed by hand), or no
 * longer in the Collection, is never asked for. A missing key means "not in
 * yet"; null means her file couldn't be read.
 */
export function useParentGames(veterans: readonly (number | null)[], book: Pick<ParentBook, "veteransById">): ParentGames {
	// As a string, so a new array of the same veterans asks for nothing new.
	const wanted = [...new Set(veterans)].filter((id) => id != null && book.veteransById.get(id)?.has_game_data).join(",")
	const ids = useMemo(() => (wanted ? wanted.split(",").map(Number) : []), [wanted])
	const records = useQueries({ queries: ids.map((id) => veteranQuery(id)), combine: recordsById })
	return useMemo(() => new Map([...records].map(([id, detail]) => [id, readVeteranGame(detail.game_data, detail.sparks)])), [records])
}

function recordsById(results: UseQueryResult<VeteranDetail>[]): ReadonlyMap<number, VeteranDetail> {
	const map = new Map<number, VeteranDetail>()
	for (const result of results) if (result.data) map.set(result.data.id, result.data)
	return map
}
