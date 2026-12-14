/**
 * The Team Trials planner's server state (TanStack Query): the game's rule
 * tables and the player's two lineups.
 *
 * The rules are the same for everyone and change only with a game update, so
 * they are fetched once a visit. The lineups are read once, when the page
 * opens; from then on the page's own copy is the truth and each change is
 * saved whole (hooks/useTrialsLineups.ts), the way the site's other
 * auto-saves work. A save's answer goes back into the cache so leaving the
 * page and coming back shows what was saved, not what was first loaded.
 *
 * Account only; the QueryProvider resets every query on a sign-in change.
 */

import { useQuery } from "@tanstack/react-query"
import { refusalText } from "./galleryFetchCalls"
import { HttpError } from "./queryClient"
import { teamTrialsLineupPut, teamTrialsLineupsFetch, teamTrialsRulesFetch } from "./teamTrialsFetchCalls"
import type { TeamTrialsRules, TrialsLineupKind, TrialsLineupPayload, TrialsLineupsPayload, TrialsRaces } from "../types/teamTrials"

export const teamTrialsKeys = {
	rules: ["teamTrials", "rules"] as const,
	lineups: ["teamTrials", "lineups"] as const,
}

const HOUR_MS = 60 * 60 * 1000

/** The game's tables. Every sum on the page takes them as a parameter. */
export function useTeamTrialsRules() {
	return useQuery({
		queryKey: teamTrialsKeys.rules,
		staleTime: HOUR_MS,
		queryFn: async (): Promise<TeamTrialsRules> => {
			const response = await teamTrialsRulesFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "The Team Trials tables didn't load."))
			return (await response.json()) as TeamTrialsRules
		},
	})
}

/**
 * Both lineups as last saved. `staleTime: Infinity`: nothing but this page's
 * own saves changes them, and a refetch landing mid-edit must never replace
 * what the player is building.
 */
export function useTeamTrialsLineups(enabled: boolean) {
	return useQuery({
		queryKey: teamTrialsKeys.lineups,
		enabled,
		staleTime: Infinity,
		queryFn: async (): Promise<TrialsLineupsPayload> => {
			const response = await teamTrialsLineupsFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your lineups didn't load."))
			return (await response.json()) as TrialsLineupsPayload
		},
	})
}

/** Save one lineup whole. Throws an HttpError carrying the API's own sentence when it refuses. */
export async function saveTeamTrialsLineup(kind: TrialsLineupKind, races: TrialsRaces): Promise<TrialsLineupPayload> {
	const response = await teamTrialsLineupPut(kind, races)
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your lineup wasn't saved."))
	return (await response.json()) as TrialsLineupPayload
}
