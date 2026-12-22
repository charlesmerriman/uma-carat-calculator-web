/**
 * The Team Trials planner's server state (TanStack Query): the game's rule
 * tables, the player's two lineups and their planned runners.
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
 * Stored matches are read only when something on the page needs them (the
 * board's match averages, the log, the match file window): the list can run
 * to 500 matches. Storing matches changes the weekly log on the server, and
 * the answer carries the changed weeks, which go into the log's cache the
 * same way a week's own save does. How often each runner's skills fired is
 * its own small read (the list leaves the skill ids out), made only on a race
 * page and Train next, once for each start the player has picked.
 *
 * Account only; the QueryProvider resets every query on a sign-in change.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { getAuthToken } from "./authToken"
import { refusalText } from "./galleryFetchCalls"
import { HttpError } from "./queryClient"
import {
	teamTrialsAffinityFetch,
	teamTrialsLineupPut,
	teamTrialsLineupsFetch,
	teamTrialsMatchDelete,
	teamTrialsMatchSkillsFetch,
	teamTrialsMatchesFetch,
	teamTrialsMatchesPost,
	teamTrialsPlanDelete,
	teamTrialsPlanPut,
	teamTrialsRulesFetch,
	teamTrialsSparksFetch,
	teamTrialsWeekDelete,
	teamTrialsWeekPut,
	teamTrialsWeeksFetch,
} from "./teamTrialsFetchCalls"
import type {
	AffinityTables,
	TeamTrialsRules,
	TrialsLineupKind,
	TrialsLineupPayload,
	TrialsLineupsPayload,
	TrialsMatchPost,
	TrialsMatchesPayload,
	TrialsMatchesSaved,
	TrialsPlannedRunner,
	TrialsRaces,
	TrialsSkillTally,
	TrialsWeek,
	TrialsWeekInput,
	TrialsWeeksPayload,
} from "../types/teamTrials"
import { affinityBook, type AffinityBook } from "../utils/affinity"
import { sparkBook, type SparkBook } from "../utils/typedSparks"
import { withWeek } from "../utils/teamTrialsWeeks"
import type { Spark } from "../utils/veteranGameData"

export const teamTrialsKeys = {
	rules: ["teamTrials", "rules"] as const,
	sparks: ["teamTrials", "sparks"] as const,
	affinity: ["teamTrials", "affinity"] as const,
	lineups: ["teamTrials", "lineups"] as const,
	weeks: ["teamTrials", "weeks"] as const,
	matches: ["teamTrials", "matches"] as const,
	// Under `matches`, so whatever reads the list again reads this again too.
	matchSkills: ["teamTrials", "matches", "skills"] as const,
}

/** How many matches one POST carries: the API's own cap. */
export const MATCHES_PER_SAVE = 50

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
 * The game's spark list, grouped for typing a borrowed parent's sparks
 * (utils/typedSparks.ts). About 1,200 rows, so it is fetched only when a
 * plan has typed sparks to name or the spark window opens, then kept like
 * the rules.
 */
export function useTeamTrialsSparks(enabled: boolean) {
	return useQuery<SparkBook>({
		queryKey: teamTrialsKeys.sparks,
		enabled,
		staleTime: RULES_STALE_MS,
		queryFn: async () => {
			const response = await teamTrialsSparksFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "The spark list didn't load."))
			return sparkBook(((await response.json()) as { sparks: Spark[] }).sparks)
		},
	})
}

/**
 * The game's affinity tables, indexed for the sum (utils/affinity.ts). About
 * a thousand small groups, so they are fetched only once a plan has both
 * parents, then kept like the rules.
 */
export function useTeamTrialsAffinity(enabled: boolean) {
	return useQuery<AffinityBook>({
		queryKey: teamTrialsKeys.affinity,
		enabled,
		staleTime: RULES_STALE_MS,
		queryFn: async () => {
			const response = await teamTrialsAffinityFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Affinity didn't load."))
			return affinityBook((await response.json()) as AffinityTables)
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

/**
 * Save one planned runner whole. The hook (useTrialsLineups.ts) sends the
 * plan as the page holds it, cards and parents included, so a target edit
 * never wipes her deck. Throws an HttpError with the API's sentence.
 */
export async function saveTeamTrialsPlan(plan: TrialsPlannedRunner): Promise<TrialsPlannedRunner> {
	const { key, race, uma, style, target_score, cards } = plan
	// Every parent names her sparks, `[]` included: the API reads a parent
	// WITHOUT the key as a page older than the field and keeps what that
	// place held, which would bring back sparks this page has dropped.
	const parents = plan.parents.map((parent) => ({ ...parent, sparks: parent.trained_uma == null ? (parent.sparks ?? []) : [] }))
	// The note only when the plan came with one: an API older than the field
	// never sent it, and a PUT without it keeps whatever note is stored.
	const note = plan.note !== undefined ? { note: plan.note } : {}
	const response = await teamTrialsPlanPut(key, { race, uma, style, target_score, cards, parents, ...note })
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your plan wasn't saved."))
	return (await response.json()) as TrialsPlannedRunner
}

/** Remove one planned runner. A 204 also for a key the server never had. */
export async function removeTeamTrialsPlan(key: string): Promise<void> {
	const response = await teamTrialsPlanDelete(key)
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That plan wasn't removed."))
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

/** The account's stored matches, newest first. Read only while `enabled`. */
export function useTeamTrialsMatches(enabled: boolean) {
	return useQuery({
		queryKey: teamTrialsKeys.matches,
		enabled,
		queryFn: async (): Promise<TrialsMatchesPayload> => {
			const response = await teamTrialsMatchesFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your matches didn't load."))
			return (await response.json()) as TrialsMatchesPayload
		},
	})
}

/**
 * How often each veteran's skills fired, by veteran and race, in the weeks from
 * `since` on (null: every stored match). Read only while `enabled`.
 *
 * `since` is in the key, so another start is another read with nothing in it
 * yet. Never keep the last answer up meanwhile (`placeholderData`): the page
 * would show one set of matches' fire rates beside another's averages.
 */
export function useTeamTrialsMatchSkills(enabled: boolean, since: string | null) {
	return useQuery({
		queryKey: [...teamTrialsKeys.matchSkills, since],
		enabled,
		queryFn: async (): Promise<TrialsSkillTally> => {
			const response = await teamTrialsMatchSkillsFetch(since)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your skills didn't load."))
			return (await response.json()) as TrialsSkillTally
		},
	})
}

/**
 * Store matches, MATCHES_PER_SAVE a request, oldest first so a week's count
 * goes up in the order the matches were played. Each answer's weeks go into
 * the log's cache, and the matches list is read again once all are in.
 * Resolves to when each match new to the account was played (ms), so a
 * caller can name them; `.length` is how many were new.
 */
export function useSaveTrialsMatches() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (matches: TrialsMatchPost[]): Promise<number[]> => {
			const ordered = [...matches].sort((a, b) => a.played_at.localeCompare(b.played_at))
			const added: number[] = []
			// Every request reads the token live, and a long save is several of
			// them: if someone else signs in part way, the rest isn't theirs.
			const token = getAuthToken()
			for (let at = 0; at < ordered.length; at += MATCHES_PER_SAVE) {
				if (getAuthToken() !== token) throw new HttpError(401, "Your matches weren't saved.")
				const response = await teamTrialsMatchesPost(ordered.slice(at, at + MATCHES_PER_SAVE))
				if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your matches weren't saved."))
				const saved = (await response.json()) as TrialsMatchesSaved
				// As moments, not strings: the server writes `played_at` its own way ("Z" for ".000Z").
				for (const match of saved.matches) if (match.new) added.push(new Date(match.played_at).getTime())
				client.setQueryData<TrialsWeeksPayload>(
					teamTrialsKeys.weeks,
					(log) => log && { ...log, weeks: saved.weeks.reduce((weeks, week) => withWeek(weeks, week), log.weeks) }
				)
			}
			return added
		},
		// Not awaited: a failed refetch's retry waits for the tab to be visible
		// (TanStack's focusManager), so awaiting it would hold a hidden tab's
		// folder watch (services/umadumpWatch/) until the player came back.
		onSettled: () => {
			void client.invalidateQueries({ queryKey: teamTrialsKeys.matches })
		},
	})
}

/** Remove one stored match. Its week stays as it is (the API's rule). */
export function useRemoveTrialsMatch() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (id: number): Promise<number> => {
			const response = await teamTrialsMatchDelete(id)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That match wasn't removed."))
			return id
		},
		onSuccess: (removed) => {
			client.setQueryData<TrialsMatchesPayload>(
				teamTrialsKeys.matches,
				(list) => list && { matches: list.matches.filter((match) => match.id !== removed) }
			)
			// The tally is the server's sum, so it is read again, not patched.
			void client.invalidateQueries({ queryKey: teamTrialsKeys.matchSkills })
		},
	})
}
