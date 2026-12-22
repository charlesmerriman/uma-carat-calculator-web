/**
 * The Collection page's routes: a signed-in player's veterans. Shapes and
 * refusals: backend/docs/api-reference.md ("/trained-umas"). Raw Responses,
 * like the other fetch modules; services/trainedUmaQueries.ts reads them.
 */
import { authHeaders } from "./authToken"
import { gzipText } from "./gzipBody"
import type { VeteranInput } from "../types/trainedUma"

const API_URL = import.meta.env.VITE_API_URL

const jsonHeaders = (): HeadersInit => ({
	"Content-Type": "application/json",
	...authHeaders(),
})

export function trainedUmasFetch(): Promise<Response> {
	return fetch(`${API_URL}/trained-umas`, { method: "GET", headers: jsonHeaders() })
}

/** One veteran, with her raw game data and the names of her sparks. */
export function trainedUmaFetch(id: number): Promise<Response> {
	return fetch(`${API_URL}/trained-umas/${id}`, { method: "GET", headers: jsonHeaders() })
}

/** The most ids one GET /trained-umas/details takes (the API's DETAILS_MAX_IDS); past it the API answers 400. */
export const VETERAN_DETAILS_MAX_IDS = 100

/**
 * Many veterans in one request, each as trainedUmaFetch gives her, in the
 * API's order (never the order asked). An id that isn't the caller's, or
 * doesn't exist, is left out of the list: there is no 404 for it.
 */
export function trainedUmaDetailsFetch(ids: readonly number[]): Promise<Response> {
	return fetch(`${API_URL}/trained-umas/details?ids=${ids.join(",")}`, { method: "GET", headers: jsonHeaders() })
}

export function trainedUmaCreate(input: VeteranInput): Promise<Response> {
	return fetch(`${API_URL}/trained-umas`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify(input) })
}

/** Only what is sent changes. A veteran from the game takes `label` only. */
export function trainedUmaPatch(id: number, changes: Partial<VeteranInput>): Promise<Response> {
	return fetch(`${API_URL}/trained-umas/${id}`, { method: "PATCH", headers: jsonHeaders(), body: JSON.stringify(changes) })
}

export function trainedUmaDelete(id: number): Promise<Response> {
	return fetch(`${API_URL}/trained-umas/${id}`, { method: "DELETE", headers: jsonHeaders() })
}

/**
 * Save the veteran a Partner ID found. `item` is ONE item in the import's
 * shape (toImportItem). 201 with the new veteran, or 200 with the one this
 * account already held. Not gzipped: one veteran is a few KB.
 */
export function trainedUmaAddLookup(item: unknown): Promise<Response> {
	return fetch(`${API_URL}/trained-umas/lookup`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify(item) })
}

/**
 * Write a game export's veterans: update by the game's id, add new ones, and
 * remove the ones not in `items` unless a logged run links them. The items are
 * built in the browser from the player's file (utils/gameImport).
 *
 * Gzipped: a long-time account's raw veterans run to megabytes, past the
 * API's 2.5 MB body limit, and to about 90 KB gzipped. The API reads
 * `Content-Encoding: gzip` (views/trained_uma.GzipJSONParser).
 */
export async function trainedUmaImport(items: unknown[]): Promise<Response> {
	const text = JSON.stringify({ items })
	const packed = await gzipText(text)
	return fetch(`${API_URL}/trained-umas/import`, {
		method: "POST",
		headers: packed ? { ...jsonHeaders(), "Content-Encoding": "gzip" } : jsonHeaders(),
		body: packed ?? text,
	})
}

