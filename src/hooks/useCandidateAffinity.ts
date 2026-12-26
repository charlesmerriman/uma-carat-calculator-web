/**
 * Affinity's hooks for Team Trials (utils/affinity.ts is the sum): one parent
 * as the sum reads her, and the parent window's figures (plan-3 item 7). The
 * components that draw them are in components/team-trials/PlanAffinity.tsx.
 */

import { useMemo } from "react"
import { useQueries, type UseQueryResult } from "@tanstack/react-query"
import { useTeamTrialsAffinity } from "../services/teamTrialsQueries"
import { useVeteran, veteranQuery } from "../services/trainedUmaQueries"
import type { CatalogueUma } from "../types/pvpTeam"
import type { TrialsPlannedParent } from "../types/teamTrials"
import type { VeteranDetail } from "../types/trainedUma"
import { UNKNOWN_PARENT, affinityChange, affinityParent, affinityWith, type Affinity, type AffinityParent } from "../utils/affinity"
import type { TrialsBook } from "../utils/teamTrialsLineup"
import { readVeteranGame, type Spark } from "../utils/veteranGameData"

/**
 * One parent as the sum reads her: her character, and a linked veteran's own
 * wins and parents from her record. Undefined while that record loads (or
 * with no parent), so the line waits rather than showing a floor that jumps.
 */
export function useAffinityParent(parent: Pick<TrialsPlannedParent, "uma" | "trained_uma"> | undefined, book: TrialsBook): AffinityParent | undefined {
	const veteran = parent?.trained_uma != null ? book.veteransById.get(parent.trained_uma) : undefined
	const detail = useVeteran(veteran?.has_game_data ? veteran.id : null)
	const chara = parent ? (book.umasById.get(parent.uma)?.character_id ?? null) : null
	return useMemo(() => {
		if (!parent) return undefined
		if (veteran?.has_game_data) {
			if (!detail.data) return undefined
			return affinityParent(chara, readVeteranGame(detail.data.game_data))
		}
		return affinityParent(chara, null)
	}, [parent, veteran?.has_game_data, detail.data, chara])
}

/** A candidate's figure and the change she makes; null while anything it needs loads. */
export interface CandidateAffinity {
	affinity: Affinity
	change: number | null
}

/**
 * The parent window's affinity (plan-3 item 7): the figure as it stands, with
 * the parent there now (null with none, or while it loads), and, for each
 * candidate, the figure with her in this place and the change from now.
 *
 * `shownVeterans` are the veterans the window draws right now (a page of the
 * list): their records are fetched for their wins and parents, all in one
 * request (services/veteranBatch.ts), never the whole Collection's.
 */
export function useCandidateAffinity({ book, runner, position, current, other, shownVeterans }: {
	book: TrialsBook
	runner: CatalogueUma
	position: 1 | 2
	current: TrialsPlannedParent | undefined
	other: TrialsPlannedParent | undefined
	shownVeterans: readonly number[]
}): {
	now: Affinity | null
	of: (candidate: Pick<TrialsPlannedParent, "uma" | "trained_uma">) => CandidateAffinity | null
	/** A shown veteran's own sparks, from the same record; null while it loads or with no game file. */
	sparksOf: (veteran: number) => readonly Spark[] | null
} {
	const tables = useTeamTrialsAffinity(true).data
	const trainee = runner.character_id ?? null
	const nowParent = useAffinityParent(current, book)
	const otherParent = useAffinityParent(other, book)
	// The other place: her lineage once in, unknown when it is empty; undefined while it loads.
	const beside = other ? otherParent : UNKNOWN_PARENT
	const ids = useMemo(() => shownVeterans.filter((id) => book.veteransById.get(id)?.has_game_data), [shownVeterans, book])
	const records = useQueries({ queries: ids.map((id) => veteranQuery(id)), combine: recordsById })
	const now = useMemo(
		() => (tables && beside && nowParent ? affinityWith(tables, trainee, position, nowParent, beside) : null),
		[tables, beside, nowParent, trainee, position]
	)
	// Her game file read once per record, not on every render of the list.
	const games = useMemo(() => new Map([...records].map(([id, detail]) => [id, readVeteranGame(detail.game_data, detail.sparks)])), [records])

	const of = (candidate: Pick<TrialsPlannedParent, "uma" | "trained_uma">): CandidateAffinity | null => {
		if (!tables || !beside) return null
		const chara = book.umasById.get(candidate.uma)?.character_id ?? null
		const veteran = candidate.trained_uma != null ? book.veteransById.get(candidate.trained_uma) : undefined
		// A veteran with a game file waits for her record; a hand entry or a bare outfit has no lineage to wait for.
		if (veteran?.has_game_data && !games.has(veteran.id)) return null
		const parent = affinityParent(chara, veteran?.has_game_data ? (games.get(veteran.id) ?? null) : null)
		const affinity = affinityWith(tables, trainee, position, parent, beside)
		if (!affinity) return null
		return { affinity, change: now ? affinityChange(now, affinity) : null }
	}
	const sparksOf = (veteran: number) => games.get(veteran)?.sparks ?? null
	return { now, of, sparksOf }
}

function recordsById(results: UseQueryResult<VeteranDetail>[]): ReadonlyMap<number, VeteranDetail> {
	const map = new Map<number, VeteranDetail>()
	for (const result of results) if (result.data) map.set(result.data.id, result.data)
	return map
}
