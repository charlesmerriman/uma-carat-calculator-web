/**
 * The letters each planned runner's Team Rank reads, for the page's
 * TrialsBook (`lettersByPlan`; utils/teamTrialsLineup.plannedLetters).
 *
 * A plan with a parent picked reads the letters she starts her career with
 * (utils/teamTrialsLetters.planStartLetters); a plan with none is left out of
 * the map, so it reads her own. The parents' sparks come from records the
 * page doesn't otherwise hold, so this fetches them:
 *
 *   - every LINKED parent with game data, once per veteran however many plans
 *     name her, through the same query as useVeteran (one cache entry, so the
 *     column's stars and these letters never fetch her twice);
 *   - the game's spark list, once any BORROWED parent has typed sparks.
 *
 * A record still loading (or failed) adds nothing yet: the letters count
 * what is in and rise as the rest arrives, never blank (pinks only raise a
 * letter, so a partial sum is a floor).
 */

import { useMemo } from "react"
import { useQueries, type UseQueryResult } from "@tanstack/react-query"
import { useTeamTrialsSparks } from "../services/teamTrialsQueries"
import { veteranQuery } from "../services/trainedUmaQueries"
import type { CatalogueUma } from "../types/pvpTeam"
import type { TrialsPlannedRunner } from "../types/teamTrials"
import type { TrainedUma, VeteranDetail } from "../types/trainedUma"
import { parentLegacy, planStartLetters } from "../utils/teamTrialsLetters"
import type { Aptitudes } from "../utils/teamTrialsRating"

const NO_LETTERS: ReadonlyMap<string, Aptitudes> = new Map()

/**
 * The records by veteran id. Module scope on purpose: TanStack re-runs a
 * `combine` (and hands back a new object) only when its reference or a result
 * changes, so a stable one keeps the map, and the book built on it, stable
 * across renders.
 */
function byId(results: UseQueryResult<VeteranDetail>[]): ReadonlyMap<number, VeteranDetail> {
	const map = new Map<number, VeteranDetail>()
	for (const result of results) if (result.data) map.set(result.data.id, result.data)
	return map
}

export function usePlanLetters(
	plans: readonly TrialsPlannedRunner[],
	veteransById: ReadonlyMap<number, TrainedUma> | null,
	umasById: ReadonlyMap<number, CatalogueUma> | null
): ReadonlyMap<string, Aptitudes> {
	// Each linked parent with a game file to read, once. A hand entry has none, and a deleted veteran is not fetched.
	const ids = useMemo(() => {
		const seen = new Set<number>()
		for (const plan of plans) {
			for (const parent of plan.parents) {
				if (parent.trained_uma != null && veteransById?.get(parent.trained_uma)?.has_game_data) seen.add(parent.trained_uma)
			}
		}
		return [...seen].sort((a, b) => a - b)
	}, [plans, veteransById])
	const details = useQueries({ queries: ids.map((id) => veteranQuery(id)), combine: byId })
	const typed = plans.some((plan) => plan.parents.some((parent) => parent.trained_uma == null && (parent.sparks?.length ?? 0) > 0))
	const sparkBook = useTeamTrialsSparks(typed).data ?? null

	return useMemo(() => {
		if (!umasById) return NO_LETTERS
		const letters = new Map<string, Aptitudes>()
		for (const plan of plans) {
			const own = umasById.get(plan.uma)?.apt
			if (!own || plan.parents.length === 0) continue
			const legacies = plan.parents.flatMap((parent) => {
				const legacy = parentLegacy(parent, parent.trained_uma != null ? details.get(parent.trained_uma) : undefined, sparkBook)
				return legacy ? [legacy] : []
			})
			letters.set(plan.key, planStartLetters(own, plan.parents, legacies))
		}
		return letters
	}, [plans, umasById, details, sparkBook])
}
