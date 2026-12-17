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
 * The weekly log is the ordinary kind of server state: a short list, read
 * when the page opens, and each change is one request whose answer is
 * written into the cached list.
 *
 * Account only; the QueryProvider resets every query on a sign-in change.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { refusalText } from "./galleryFetchCalls"
import { HttpError } from "./queryClient"
import {
	teamTrialsLineupPut,
	teamTrialsLineupsFetch,
	teamTrialsRulesFetch,
	teamTrialsWeekDelete,
	teamTrialsWeekPut,
	teamTrialsWeeksFetch,
} from "./teamTrialsFetchCalls"
import type {
	TeamTrialsRules,
	TrialsLineupKind,
	TrialsLineupPayload,
	TrialsLineupsPayload,
	TrialsRaces,
	TrialsWeek,
	TrialsWeekInput,
	TrialsWeeksPayload,
} from "../types/teamTrials"
import { withWeek } from "../utils/teamTrialsWeeks"

export const teamTrialsKeys = {
	rules: ["teamTrials", "rules"] as const,
	lineups: ["teamTrials", "lineups"] as const,
	weeks: ["teamTrials", "weeks"] as const,
}

const HOUR_MS = 60 * 60 * 1000

/** How long the game's tables stay fresh: they change only with a game update. */
export const RULES_STALE_MS = HOUR_MS

/** The fetch behind the rules query, exported for code that is not a hook (the Collection's match import). */
export async function fetchTeamTrialsRules(): Promise<TeamTrialsRules> {
	const response = await teamTrialsRulesFetch()
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, "The Team Trials tables didn't load."))
	return (await response.json()) as TeamTrialsRules
}

/** The game's tables. Every sum on the page takes them as a parameter. */
export function useTeamTrialsRules() {
	return useQuery({ queryKey: teamTrialsKeys.rules, staleTime: RULES_STALE_MS, queryFn: fetchTeamTrialsRules })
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
		queryFn: fetchTeamTrialsLineups,
	})
}

/** Both lineups from the server. The hook above reads it; so does the Collection's import, to know what a match replaces. */
export async function fetchTeamTrialsLineups(): Promise<TrialsLineupsPayload> {
	const response = await teamTrialsLineupsFetch()
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your lineups didn't load."))
	return (await response.json()) as TrialsLineupsPayload
}

/** Save one lineup whole. Throws an HttpError carrying the API's own sentence when it refuses. */
export async function saveTeamTrialsLineup(kind: TrialsLineupKind, races: TrialsRaces): Promise<TrialsLineupPayload> {
	const response = await teamTrialsLineupPut(kind, races)
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your lineup wasn't saved."))
	return (await response.json()) as TrialsLineupPayload
}

/** The weekly log: the running week's Monday and every logged week, newest first. */
export function useTeamTrialsWeeks(enabled: boolean) {
	return useQuery({
		queryKey: teamTrialsKeys.weeks,
		enabled,
		queryFn: async (): Promise<TrialsWeeksPayload> => {
			const response = await teamTrialsWeeksFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your weekly log didn't load."))
			return (await response.json()) as TrialsWeeksPayload
		},
	})
}

/**
 * Save one week's row whole (the caller works out the row: utils/teamTrialsWeeks).
 * The API's answer replaces that week in the cached list, so the table and
 * the tab's figure follow without a second read.
 */
export function useSaveTrialsWeek() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async ({ week, row }: { week: string; row: TrialsWeekInput }): Promise<TrialsWeek> => {
			const response = await teamTrialsWeekPut(week, row)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That week wasn't saved."))
			return (await response.json()) as TrialsWeek
		},
		onSuccess: (saved) =>
			client.setQueryData<TrialsWeeksPayload>(teamTrialsKeys.weeks, (log) => log && { ...log, weeks: withWeek(log.weeks, saved) }),
	})
}

export function useRemoveTrialsWeek() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (week: string): Promise<string> => {
			const response = await teamTrialsWeekDelete(week)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That week wasn't removed."))
			return week
		},
		onSuccess: (removed) =>
			client.setQueryData<TrialsWeeksPayload>(
				teamTrialsKeys.weeks,
				(log) => log && { ...log, weeks: log.weeks.filter((week) => week.week_start !== removed) }
			),
	})
}
