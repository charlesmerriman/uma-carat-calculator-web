/**
 * Admin mode's API (backend views/site_admin.py, api-reference "Admin mode").
 *
 * One fetch for every route: the path under /site-admin/, the sign-in token,
 * JSON both ways. It answers the parsed body, or throws a SiteAdminError that
 * carries the status and the body, so a caller can read the API's refusal
 * shape ({error, errors: [{path, message}]}, and on a 409 `current` or a
 * `preview`) without a second parse. The gate refuses someone who may not be
 * here with a 404, and someone who has not typed the authenticator code with
 * a 403 `code_required`.
 *
 * THE CODE IS ASKED FOR HERE, FOR EVERY CALL (adminUnlock.ts). A refused call
 * waits for the dialog and is then sent again as it was. The server refuses
 * before it reads or writes anything, so the second send can't save twice. A
 * caller sees only a slow answer, or on Cancel an ordinary SiteAdminError, so
 * a form keeps its typed edits the way it does for any refusal.
 */

import { isAdminPath } from "../components/admin/adminRoutes"
import { adminViewNow } from "./adminModeStore"
import { adminUnlock, noteCodeNeeded, readMayAsk, setAdminUnlock, waitForAdminCode } from "./adminUnlock"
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

interface SiteAdminInit {
	method?: string
	/** Sent as JSON, or as it is when it is a FormData (an upload). */
	body?: unknown
	signal?: AbortSignal
	/**
	 * Whether a refusal for want of a code opens the dialog:
	 *   "always"  what someone pressed a button for. The default of a write.
	 *   "once"    a read: only in Admin view or on the Admin panel, and not
	 *             again after a Cancel. The default of a GET.
	 *   "never"   what runs while someone types.
	 */
	ask?: "always" | "once" | "never"
}

interface Answer {
	ok: boolean
	status: number
	body: Record<string, unknown>
}

async function send(path: string, init: SiteAdminInit): Promise<Answer> {
	const unlock = adminUnlock()
	const isForm = init.body instanceof FormData
	const response = await fetch(`${API_URL}/site-admin/${path}`, {
		method: init.method ?? "GET",
		headers: {
			// A form's own type carries its boundary, which only the browser knows.
			...(isForm ? {} : { "Content-Type": "application/json" }),
			...authHeaders(),
			// Only when there is one: an API older than the code refuses the header itself from another address.
			...(unlock ? { "X-Admin-Unlock": unlock } : {}),
		},
		body: init.body === undefined ? undefined : isForm ? (init.body as FormData) : JSON.stringify(init.body),
		signal: init.signal,
	})
	const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
	return { ok: response.ok, status: response.status, body }
}

const needsCode = (answer: Answer) => answer.status === 403 && answer.body.code === "code_required"

/** Whether an error is a call that was never let in for want of a code. */
export function isCodeRefusal(error: unknown): boolean {
	return error instanceof SiteAdminError && error.status === 403 && error.body.code === "code_required"
}

function mayAsk(ask: SiteAdminInit["ask"]): boolean {
	if (ask === "never") return false
	return ask === "always" || (readMayAsk() && (adminViewNow() || isAdminPath(window.location.pathname)))
}

export async function siteAdminFetch<T>(path: string, init: SiteAdminInit = {}): Promise<T> {
	const writes = (init.method ?? "GET") !== "GET"
	const ask = init.ask ?? (writes ? "always" : "once")
	const sentWith = adminUnlock()
	let answer = await send(path, init)
	// Another tab typed a code while this was on its way: use that one, and ask nobody.
	if (needsCode(answer) && adminUnlock() !== null && adminUnlock() !== sentWith) answer = await send(path, init)
	// Once, never in a loop: a call refused right after a right code is an error to show.
	if (needsCode(answer) && mayAsk(ask) && (await waitForAdminCode(init.signal))) answer = await send(path, init)
	if (needsCode(answer)) {
		noteCodeNeeded()
		throw new SiteAdminError(answer.status, writes && ask === "always" ? { ...answer.body, error: "Not saved. It needs your code." } : answer.body)
	}
	if (!answer.ok) throw new SiteAdminError(answer.status, answer.body)
	return answer.body as T
}

/**
 * Check the six digits (POST /site-admin/unlock). Right: the string is kept
 * and every waiting call goes on. Else throws the refusal: `wrong_code`,
 * `wait` with `retry_after` in seconds, or `setup_required`.
 */
export async function sendAdminCode(code: string): Promise<void> {
	const answer = await send("unlock", { method: "POST", body: { code } })
	if (!answer.ok || typeof answer.body.unlock !== "string") throw new SiteAdminError(answer.status, answer.body)
	setAdminUnlock(answer.body.unlock)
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
