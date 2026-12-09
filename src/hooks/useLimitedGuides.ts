/**
 * A free reader's Guides tab (notes/rankings-public-plan.md): the server
 * counts under the reader's filters (backend rankings_guides.py), so each
 * filter change is a request (about 4 ms on the server). The answer on
 * screen stays until the next one lands, so a tick box never blanks the page;
 * `loading` says one is on its way. The first answer is the one the tab
 * opened with (`initial`: the opening window and tiers, openingQuery). The
 * opening scenarios need that answer's `guide_scenarios`, so when a scenario
 * is past, opening the tab is two requests, the second counting the same
 * guides (the window already starts after every ended event).
 */

import { useEffect, useState } from "react"
import { authHeaders } from "../services/authToken"
import type { LimitedGuideRankings } from "../types/guideRankings"

const API_URL = import.meta.env.VITE_API_URL

export function useLimitedGuides(initial: LimitedGuideRankings, initialQuery: string, query: string): {
	answer: LimitedGuideRankings
	loading: boolean
	failed: boolean
} {
	const [state, setState] = useState({ query: initialQuery, answer: initial, failed: false })

	useEffect(() => {
		if (query === state.query) return
		let live = true
		fetch(`${API_URL}/rankings/guides?${query}`, { method: "GET", headers: authHeaders() })
			.then(async (response) => {
				if (!response.ok) throw new Error(`GET /rankings/guides ${response.status}`)
				const answer = (await response.json()) as LimitedGuideRankings
				if (live) setState({ query, answer, failed: false })
			})
			.catch((error: unknown) => {
				console.error(error)
				// The last answer stays on screen; the page says this one didn't load.
				if (live) setState((last) => ({ ...last, query, failed: true }))
			})
		return () => {
			live = false
		}
	}, [query, state.query])

	return { answer: state.answer, loading: query !== state.query, failed: state.failed }
}
