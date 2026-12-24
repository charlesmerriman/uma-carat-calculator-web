/**
 * The Collection's Umas and Support cards routes. Shapes and refusals:
 * backend/docs/api-reference.md ("/roster"). Raw Responses, like the other
 * fetch modules; services/rosterQueries.ts reads them.
 */
import { authHeaders } from "./authToken"
import type { RosterChanges, RosterList } from "../types/roster"
import type { PackedBody } from "../utils/gameImport/collectionWork"

const API_URL = import.meta.env.VITE_API_URL

const jsonHeaders = (): HeadersInit => ({
	"Content-Type": "application/json",
	...authHeaders(),
})

export function rosterFetch(): Promise<Response> {
	return fetch(`${API_URL}/roster`, { method: "GET", headers: jsonHeaders() })
}

/**
 * The largest body sent with `keepalive`. A browser refuses a keepalive
 * request once the bodies of those still out pass 64 KiB together, so half of
 * that leaves room for two. A batch of grid edits is far smaller
 * (rosterSaveQueue.ts, BATCH_MAX_CHANGES); anything bigger goes as an ordinary
 * request, which is better than one the browser throws away.
 */
const KEEPALIVE_MAX_BYTES = 32 * 1024

/**
 * Grid edits, several taps to a request: every change applies or none does.
 *
 * `keepalive` lets the request finish after the page has gone. Taps wait a
 * moment before they are sent, so the last ones often leave as the tab closes
 * or the phone switches apps, and without it the browser may drop them.
 */
export function rosterPatch(changes: RosterChanges): Promise<Response> {
	const body = JSON.stringify(changes)
	return fetch(`${API_URL}/roster`, {
		method: "PATCH",
		headers: jsonHeaders(),
		body,
		// `length` counts characters, and these are all one byte each: ids,
		// true/false and small numbers.
		keepalive: body.length <= KEEPALIVE_MAX_BYTES,
	})
}

/**
 * A game export's umas and/or cards, packed off the page
 * (utils/gameImport/collectionWork.ts). Each list sent REPLACES that list on the account; a list left out is untouched.
 */
export function rosterImport({ body, gzipped }: PackedBody): Promise<Response> {
	return fetch(`${API_URL}/roster/import`, {
		method: "POST",
		headers: gzipped ? { ...jsonHeaders(), "Content-Encoding": "gzip" } : jsonHeaders(),
		body,
	})
}

/** Start over: empty one list. */
export function rosterClear(list: RosterList): Promise<Response> {
	const path = list === "umas" ? "umas" : "support-cards"
	return fetch(`${API_URL}/roster/${path}`, { method: "DELETE", headers: jsonHeaders() })
}

