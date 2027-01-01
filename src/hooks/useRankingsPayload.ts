/**
 * One GET /rankings/* payload (backend views/rankings.py), for a Rankings
 * tab or the pinned window. Every route answers anyone: early access gets the
 * whole payload, anyone else a `limited` cut (types/rankingsTabs.ts
 * isLimited). A 401/403 (a stale token) is "refused", never an error to retry.
 *
 * ONE URL, TWO ANSWERS. The fetch runs again when early access changes (a
 * sign-in or sign-out on the page), so a reader never keeps the other
 * version's answer. A free reader's filters ride in `path`'s query string
 * (Pull plans, Guides); a supporter's path has none, so their filters never
 * refetch.
 *
 * Fetched when the tab mounts, never on /app load, and not cached here: the
 * server builds each payload at most once every half day and keeps it, so a refetch
 * on the next visit is cheap and picks up the newer build. A new `path` (the
 * PvP page's next event) shows loading, never the last path's numbers. With `keeps`
 * it is the same list under other filters, and the last answer stays until the new one
 * is here, its own `path` beside it.
 */

import { useContext, useEffect, useState } from "react"
import { authHeaders } from "../services/authToken"
import { AuthContext } from "../services/AuthContext"

const API_URL = import.meta.env.VITE_API_URL

export type RankingsState<T> =
	| { status: "loading" }
	| { status: "refused" }
	| { status: "error" }
	/** `path`: what it is the answer to. */
	| { status: "ready"; payload: T; path: string }

/** `path` after the API root, e.g. "/rankings/guides". */
export function useRankingsPayload<T>(path: string, { keeps = false }: { keeps?: boolean } = {}): RankingsState<T> {
	const earlyAccess = Boolean(useContext(AuthContext)?.account?.early_access)
	// The answer belongs to the path AND who asked for it.
	const key = `${earlyAccess ? "full" : "limited"} ${path}`
	const [state, setState] = useState<{ key: string; value: RankingsState<T> }>({ key, value: { status: "loading" } })

	useEffect(() => {
		let live = true
		const done = (value: RankingsState<T>) => {
			if (live) setState({ key, value })
		}
		fetch(`${API_URL}${path}`, { method: "GET", headers: authHeaders() })
			.then(async (response) => {
				if (response.status === 401 || response.status === 403) done({ status: "refused" })
				else if (!response.ok) done({ status: "error" })
				else done({ status: "ready", payload: (await response.json()) as T, path })
			})
			.catch((error: unknown) => {
				console.error(error)
				done({ status: "error" })
			})
		return () => {
			live = false
		}
	}, [path, key])

	const isSameReader = state.key.split(" ")[0] === key.split(" ")[0]
	return state.key === key || (keeps && isSameReader && state.value.status === "ready") ? state.value : { status: "loading" }
}
