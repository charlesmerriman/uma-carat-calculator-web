/**
 * The Team Trials planner's routes: the game's rule tables (public) and a
 * signed-in player's two lineups. Shapes and refusals:
 * backend/docs/api-reference.md ("/team-trials/rules", "/team-trials/lineups").
 * Raw Responses, like the other fetch modules; services/teamTrialsQueries.ts
 * reads them.
 */
import { authHeaders } from "./authToken"
import type { TrialsLineupKind, TrialsRaces } from "../types/teamTrials"

const API_URL = import.meta.env.VITE_API_URL

const jsonHeaders = (): HeadersInit => ({
	"Content-Type": "application/json",
	...authHeaders(),
})

/** The game's tables. No account needed, and the API lets a browser cache it for an hour. */
export function teamTrialsRulesFetch(): Promise<Response> {
	return fetch(`${API_URL}/team-trials/rules`, { method: "GET" })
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
