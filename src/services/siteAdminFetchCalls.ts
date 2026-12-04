/**
 * Admin mode's API (backend views/site_admin.py, api-reference "Admin mode").
 *
 * One fetch for every route: the path under /site-admin/, the sign-in token,
 * JSON both ways. It answers the parsed body, or throws a SiteAdminError that
 * carries the status and the body, so a caller can read the API's refusal
 * shape ({error, errors: [{path, message}]}, and on a 409 `current` or a
 * `preview`) without a second parse. Every refusal the gate gives is a 404.
 */

import { authHeaders } from "./authToken"

const API_URL = import.meta.env.VITE_API_URL

export interface SiteAdminFieldError {
	path: string
	message: string
}

/** The API's refusal, as thrown by `siteAdminFetch`. */
export class SiteAdminError extends Error {
	readonly status: number
	readonly body: { error?: string; errors?: SiteAdminFieldError[]; code?: string; [key: string]: unknown }

	constructor(status: number, body: SiteAdminError["body"]) {
		super(body.error ?? `The admin answered ${status}.`)
		this.status = status
		this.body = body
	}
}

export async function siteAdminFetch<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
	const response = await fetch(`${API_URL}/site-admin/${path}`, {
		method: init.method ?? "GET",
		headers: { "Content-Type": "application/json", ...authHeaders() },
		body: init.body === undefined ? undefined : JSON.stringify(init.body),
		signal: init.signal,
	})
	const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
	if (!response.ok) throw new SiteAdminError(response.status, body)
	return body as T
}

/** GET /site-admin/schema: what this account may open. */
export interface SiteAdminResource {
	name: string
	label: string
	label_plural: string
	section: string | null
	/** The panel page the table is listed on, its group in the Library, and how many rows it holds (the overhaul's API). */
	page?: string | null
	group?: string | null
	count?: number
	tier: "A" | "B" | "C"
	can: { view: boolean; add: boolean; change: boolean; delete: boolean }
	actions: Array<{ name: string; label: string }>
	/** The fields set-field may set on many rows here (site_admin/bulk.py). */
	bulk: BulkField[]
}

/** One field the Library offers to set on many rows at once. */
export interface BulkField {
	name: string
	label: string
	type: "boolean" | "choice"
	choices?: Array<[string, string]>
}

/** One group of the Library's list, with its tables' names in the order they are listed. */
export interface SiteAdminGroup {
	key: string
	label: string
	resources: string[]
}

export interface SiteAdminSchema {
	sections: string[]
	/** The Library's groups in order (the overhaul's API). Absent: the list falls back to one group per section. */
	groups?: SiteAdminGroup[]
	resources: SiteAdminResource[]
}
