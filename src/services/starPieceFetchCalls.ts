import type { StarPieces } from "../types"
import { authHeaders } from "./authToken"

const API_URL = import.meta.env.VITE_API_URL

/**
 * Save the account's Star Piece counts, goals and order (`PUT /star-pieces`).
 * 200 is the list as stored. 409 is `{ error, current }`, with nothing written:
 * the account has changed since `version`.
 *
 * `keepalive`: the last one often goes out as the page closes.
 */
export function starPiecesPut(list: StarPieces): Promise<Response> {
	return fetch(`${API_URL}/star-pieces`, {
		method: "PUT",
		headers: { "Content-Type": "application/json", ...authHeaders() },
		body: JSON.stringify(list),
		keepalive: true
	})
}
