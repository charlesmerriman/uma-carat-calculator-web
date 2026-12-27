/**
 * Affinity's hooks for every page that plans parents (utils/affinity.ts is the
 * sum, utils/parents.ts who stands where): the figure of an uma's family as it
 * is, and what each candidate in the parent window would make of it. The
 * figure is drawn by components/parents/AffinityFigure.tsx.
 */

import { useMemo } from "react"
import { useTeamTrialsAffinity } from "../services/teamTrialsQueries"
import type { LegacyPosition, PlannedParent } from "../types/parents"
import type { CatalogueUma } from "../types/pvpTeam"
import { affinityChange, affinityOf, type Affinity } from "../utils/affinity"
import { parentAt, placeParent, plannedLineage, type ParentBook, type ParentGames } from "../utils/parents"
import type { Spark } from "../utils/veteranGameData"
import { useParentGames } from "./useParentGames"

/**
 * The affinity of an uma with her two parents, once both are picked; null
 * until then, and while the tables or a linked veteran's file load, so the
 * line waits rather than showing a floor that jumps.
 */
export function useFamilyAffinity({ trainee, parents, games, book }: {
	trainee: Pick<CatalogueUma, "character_id">
	parents: readonly PlannedParent[]
	/** The linked veterans' files (useParentGames). */
	games: ParentGames
	book: ParentBook
}): Affinity | null {
	const both = parentAt(parents, 1) !== undefined && parentAt(parents, 2) !== undefined
	const tables = useTeamTrialsAffinity(both).data
	return useMemo(() => {
		const lineage = both ? plannedLineage(trainee.character_id ?? null, parents, games, book) : null
		return tables && lineage ? affinityOf(tables, lineage) : null
	}, [both, tables, trainee.character_id, parents, games, book])
}

/** A candidate's figure and the change she makes; null while anything it needs loads. */
export interface CandidateAffinity {
	affinity: Affinity
	change: number | null
}

/**
 * The parent window's affinity (plan-3 item 7): the figure as it stands, with
 * whoever is in the place now (null with nobody there, or while it loads),
 * and, for each candidate, the figure with her in this place and the change
 * from now.
 *
 * `shownVeterans` are the veterans the window draws right now (a page of the
 * list): their records are fetched for their wins and parents, all in one
 * request, never the whole Collection's.
 */
export function useCandidateAffinity({ book, trainee, parents, position, shownVeterans }: {
	book: ParentBook
	trainee: Pick<CatalogueUma, "character_id">
	parents: readonly PlannedParent[]
	/** The place the window fills. */
	position: LegacyPosition
	shownVeterans: readonly number[]
}): {
	now: Affinity | null
	of: (candidate: Pick<PlannedParent, "uma" | "trained_uma">) => CandidateAffinity | null
	/** A shown veteran's own sparks, from the same record; null while it loads or with no game file. */
	sparksOf: (veteran: number) => readonly Spark[] | null
} {
	const tables = useTeamTrialsAffinity(true).data
	const chara = trainee.character_id ?? null
	const games = useParentGames([...parents.map((parent) => parent.trained_uma), ...shownVeterans], book)
	const withFamily = (family: readonly PlannedParent[]) => {
		const lineage = tables ? plannedLineage(chara, family, games, book) : null
		return tables && lineage ? affinityOf(tables, lineage) : null
	}
	const now = parentAt(parents, position) ? withFamily(parents) : null
	const of = (candidate: Pick<PlannedParent, "uma" | "trained_uma">): CandidateAffinity | null => {
		const affinity = withFamily(placeParent(parents, position, candidate))
		return affinity ? { affinity, change: now ? affinityChange(now, affinity) : null } : null
	}
	const sparksOf = (veteran: number) => games.get(veteran)?.sparks ?? null
	return { now, of, sparksOf }
}
