/**
 * The Team Trials planner's routes: the game's rule tables (public), a
 * signed-in player's two lineups and planned runners, their weekly log and
 * their stored matches.
 * Shapes and refusals: backend/docs/api-reference.md ("/team-trials/rules",
 * "/team-trials/sparks", "/team-trials/lineups", "/team-trials/planned-runners", "/team-trials/weeks", "/team-trials/matches", "/team-trials/matches/skills").
 * Raw Responses, like the other fetch modules; services/teamTrialsQueries.ts
 * reads them.
 */
import { authHeaders } from "./authToken"
import type { TrialsLineupKind, TrialsMatchPost, TrialsPlannedRunnerInput, TrialsRaces, TrialsWeekInput } from "../types/teamTrials"

const API_URL = import.meta.env.VITE_API_URL

const jsonHeaders = (): HeadersInit => ({
	"Content-Type": "application/json",
	...authHeaders(),
})

/** The game's tables. No account needed, and the API lets a browser cache it for an hour. */
export function teamTrialsRulesFetch(): Promise<Response> {
	return fetch(`${API_URL}/team-trials/rules`, { method: "GET" })
}

/** Every spark the game has, for typing a borrowed parent's. Public, browser-cached for an hour like the rules. */
export function teamTrialsSparksFetch(): Promise<Response> {
	return fetch(`${API_URL}/team-trials/sparks`, { method: "GET" })
}

/** The game's affinity tables (utils/affinity.ts). Public, browser-cached for an hour like the rules. */
export function teamTrialsAffinityFetch(): Promise<Response> {
	return fetch(`${API_URL}/team-trials/affinity`, { method: "GET" })
}

export function teamTrialsLineupsFetch(): Promise<Response> {
	return fetch(`${API_URL}/team-trials/lineups`, { method: "GET", headers: jsonHeaders() })
}

/**
 * Save one lineup WHOLE: every race as it should be, position by order (the
 * first runner of a race is its Ace, a null is an empty place). The server
 * replaces every slot in one transaction, and a refused save changes nothing.
 */
export function teamTrialsLineupPut(kind: TrialsLineupKind, races: TrialsRaces): Promise<Response> {
	return fetch(`${API_URL}/team-trials/lineups/${kind}`, {
		method: "PUT",
		headers: jsonHeaders(),
		body: JSON.stringify({ races }),
	})
}

/**
 * Create or replace one planned runner, WHOLE (its cards and parents too).
 * `key` is the page's own UUID: a retried PUT updates the same row.
 */
export function teamTrialsPlanPut(key: string, plan: TrialsPlannedRunnerInput): Promise<Response> {
	return fetch(`${API_URL}/team-trials/planned-runners/${key}`, {
		method: "PUT",
		headers: jsonHeaders(),
		body: JSON.stringify(plan),
	})
}

/** Remove one planned runner. Refused (400) while a slot in either lineup holds her. */
export function teamTrialsPlanDelete(key: string): Promise<Response> {
	return fetch(`${API_URL}/team-trials/planned-runners/${key}`, { method: "DELETE", headers: jsonHeaders() })
}

export function teamTrialsWeeksFetch(): Promise<Response> {
	return fetch(`${API_URL}/team-trials/weeks`, { method: "GET", headers: jsonHeaders() })
}

/** Save one week's row WHOLE. `week` is its Monday ("2026-12-14"). */
export function teamTrialsWeekPut(week: string, row: TrialsWeekInput): Promise<Response> {
	return fetch(`${API_URL}/team-trials/weeks/${week}`, {
		method: "PUT",
		headers: jsonHeaders(),
		body: JSON.stringify(row),
	})
}

export function teamTrialsWeekDelete(week: string): Promise<Response> {
	return fetch(`${API_URL}/team-trials/weeks/${week}`, { method: "DELETE", headers: jsonHeaders() })
}

export function teamTrialsMatchesFetch(): Promise<Response> {
	return fetch(`${API_URL}/team-trials/matches`, { method: "GET", headers: jsonHeaders() })
}

/** How often each veteran's skills fired across the stored matches (the race page's "4 of 6"), or only those of the weeks from `since` on. */
export function teamTrialsMatchSkillsFetch(since: string | null): Promise<Response> {
	return fetch(`${API_URL}/team-trials/matches/skills${since === null ? "" : `?since=${since}`}`, { method: "GET", headers: jsonHeaders() })
}

/** Store up to 50 matches. A new one counts into its week on the server; one seen before is updated. */
export function teamTrialsMatchesPost(matches: TrialsMatchPost[]): Promise<Response> {
	return fetch(`${API_URL}/team-trials/matches`, {
		method: "POST",
		headers: jsonHeaders(),
		body: JSON.stringify({ matches }),
	})
}

export function teamTrialsMatchDelete(id: number): Promise<Response> {
	return fetch(`${API_URL}/team-trials/matches/${id}`, { method: "DELETE", headers: jsonHeaders() })
}
