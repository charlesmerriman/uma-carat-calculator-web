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
 *     column's stars and these letters never fetch her twice). One query per
 *     veteran, but ONE request for all of them: the queries start together
 *     and services/veteranBatch.ts sends their ids as one batch;
 *   - the game's spark list, once any BORROWED parent has typed sparks;
 *   - a Stronger runner's own veteran (`lineageByPlan`), whose game file
 *     holds her copied parents' sparks and their parents'
 *     (teamTrialsLetters.lineageParent). Until it is in, she is left out of
 *     the map and keeps her veteran's letters, so her figure never dips to
 *     the bare outfit's and back.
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
import { parentLegacy, planStartLetters, type Lineage } from "../utils/teamTrialsLetters"
import type { Aptitudes } from "../utils/teamTrialsRating"
import { readVeteranGame } from "../utils/veteranGameData"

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

/**
 * A plan's lineage (teamTrialsLetters.Lineage): her Stronger slot's veteran's
 * game file, once it is in. Null for a plan with none (no Stronger slot holds
 * her, or her veteran has no file to read); "loading" while it comes. A failed
 * fetch stays "loading", so she keeps her veteran's letters.
 */
function lineageOf(
	key: string,
	lineageByPlan: ReadonlyMap<string, number>,
	veteransById: ReadonlyMap<number, TrainedUma> | null,
	details: ReadonlyMap<number, VeteranDetail>,
	umasById: ReadonlyMap<number, CatalogueUma>
): Lineage | null | "loading" {
	const id = lineageByPlan.get(key)
	if (id == null || !veteransById?.get(id)?.has_game_data) return null
	const detail = details.get(id)
	if (!detail) return "loading"
	const game = readVeteranGame(detail.game_data, detail.sparks)
	return game ? { game, umasById } : null
}

export function usePlanLetters(
	plans: readonly TrialsPlannedRunner[],
	veteransById: ReadonlyMap<number, TrainedUma> | null,
	umasById: ReadonlyMap<number, CatalogueUma> | null,
	/** Each Stronger runner's plan to her veteran (teamTrialsLineup.planLineages). */
	lineageByPlan: ReadonlyMap<string, number>
): ReadonlyMap<string, Aptitudes> {
	// Each linked parent, and each Stronger runner's own veteran, with a game file to read, once.
	// A hand entry has none, and a deleted veteran is not fetched.
	const ids = useMemo(() => {
		const seen = new Set<number>()
		const add = (id: number | null | undefined) => {
			if (id != null && veteransById?.get(id)?.has_game_data) seen.add(id)
		}
		for (const plan of plans) {
			for (const parent of plan.parents) add(parent.trained_uma)
			if (plan.parents.length > 0) add(lineageByPlan.get(plan.key))
		}
		return [...seen].sort((a, b) => a - b)
	}, [plans, veteransById, lineageByPlan])
	// A query each, so each has her own cache entry; their fetches leave as one request (veteranBatch.ts).
	const details = useQueries({ queries: ids.map((id) => veteranQuery(id)), combine: byId })
	const typed = plans.some((plan) => plan.parents.some((parent) => parent.trained_uma == null && (parent.sparks?.length ?? 0) > 0))
	const sparkBook = useTeamTrialsSparks(typed).data ?? null

	return useMemo(() => {
		if (!umasById) return NO_LETTERS
		const letters = new Map<string, Aptitudes>()
		for (const plan of plans) {
			const own = umasById.get(plan.uma)?.apt
			if (!own || plan.parents.length === 0) continue
			const lineage = lineageOf(plan.key, lineageByPlan, veteransById, details, umasById)
			// Her veteran's file is on its way: she keeps her veteran's letters until it is in.
			if (lineage === "loading") continue
			const legacies = plan.parents.flatMap((parent) => {
				const legacy = parentLegacy(parent, parent.trained_uma != null ? details.get(parent.trained_uma) : undefined, sparkBook, lineage)
				return legacy ? [legacy] : []
			})
			// Her OUTFIT's letters, a Stronger runner's too: a new career starts from them.
			letters.set(plan.key, planStartLetters(own, plan.parents, legacies))
		}
		return letters
	}, [plans, umasById, details, sparkBook, lineageByPlan, veteransById])
}
