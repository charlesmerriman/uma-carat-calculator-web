/**
 * Looking a veteran up by her Partner ID: the 9 digits the game gives a
 * player to share one veteran. The Collection's add form uses it
 * (components/collection/PartnerLookup.tsx).
 *
 * The API never makes a request wait on the game. A lookup is posted onto a
 * waiting list, answered at once, and then asked about until it settles:
 *
 *   POST /partner-lookups {"partner_id": "012345678"}   202, usually "waiting"
 *   GET  /partner-lookups/012345678                     once a second
 *
 * A Partner ID is a STRING everywhere: it can start with 0, which a number
 * would drop.
 */

import { useContext } from "react"
import { useQuery } from "@tanstack/react-query"
import { AuthContext } from "./AuthContext"
import { authHeaders } from "./authToken"
import { refusalText } from "./galleryFetchCalls"
import { HttpError } from "./queryClient"

const API_URL = import.meta.env.VITE_API_URL

const jsonHeaders = (): HeadersInit => ({
	"Content-Type": "application/json",
	...authHeaders(),
})

const PARTNER_ID_LENGTH = 9

/** What the API answers about one lookup. */
interface LookupAnswer {
	/** "unknown": never asked, or forgotten when the API restarted. */
	status: "waiting" | "found" | "not_found" | "expired" | "unavailable" | "unknown"
	/** Her raw game object, her owner already removed; null unless found. */
	veteran: Record<string, unknown> | null
	/** The same veteran's id in this account's Collection, or null. */
	owned: number | null
}

/** How a lookup ended: her, or the sentence to show. */
export type LookupResult =
	| { ok: true; veteran: Record<string, unknown>; owned: number | null }
	| { ok: false; message: string }

export const LOOKUP_MESSAGES = {
	length: `A Partner ID is ${PARTNER_ID_LENGTH} digits.`,
	expired: "That Partner ID has expired. Make a new one in the game.",
	notFound: "No veteran has that Partner ID.",
	unavailable: "Lookups aren't available right now. You can still add her by hand.",
	tooMany: "That's a lot of lookups. Try again in a few minutes.",
	/** It was accepted and never settled: too long a wait, a restart, a lost connection. */
	unfinished: "That lookup didn't finish. Try again.",
} as const

/**
 * The digits of whatever was typed or pasted ("123 456 789"). Never cut to
 * nine: a longer number is some other id, and its first nine digits would be
 * a stranger's veteran.
 */
export function partnerIdDigits(text: string): string {
	return text.replace(/\D/g, "")
}

export function isPartnerId(digits: string): boolean {
	return digits.length === PARTNER_ID_LENGTH
}

/** The pace and the limits, together so a test can shorten them. */
export const LOOKUP_TIMING = {
	/** Between one answer and the next question. */
	pollMs: 1_000,
	/** Longest wait: a full waiting list is about 30 seconds, and the API may have to sign in first. */
	limitMs: 60_000,
	/** One question that gets no answer (a dropped connection) counts as failed after this. */
	requestMs: 10_000,
	/** Failed questions in a row before giving up, so one blip or a deploy's few seconds don't end it. */
	failures: 3,
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(done, ms)
		signal.addEventListener("abort", done, { once: true })
		function done() {
			clearTimeout(timer)
			signal.removeEventListener("abort", done)
			resolve()
		}
	})
}

/** fetch, ended by `signal` or by its own time limit. (AbortSignal.any is too new for older iPhones.) */
async function request(path: string, init: RequestInit, signal: AbortSignal): Promise<Response> {
	const own = new AbortController()
	const stop = () => own.abort()
	const timer = setTimeout(stop, LOOKUP_TIMING.requestMs)
	signal.addEventListener("abort", stop, { once: true })
	try {
		return await fetch(`${API_URL}${path}`, { ...init, headers: jsonHeaders(), signal: own.signal })
	} finally {
		clearTimeout(timer)
		signal.removeEventListener("abort", stop)
	}
}

/** What the POST's refusal means for the player. */
async function refused(response: Response): Promise<LookupResult> {
	// refusalText words a 429 for the gallery, so this one has its own line.
	if (response.status === 429) return { ok: false, message: LOOKUP_MESSAGES.tooMany }
	// 503 is either "off" or "the waiting list is full": only the API's sentence says which.
	if (response.status === 503 || response.status === 400) {
		return { ok: false, message: await refusalText(response, LOOKUP_MESSAGES.unavailable) }
	}
	return { ok: false, message: LOOKUP_MESSAGES.unavailable }
}

/** An answer as the lookup's end, or null while she is still on the waiting list. */
function settled(answer: LookupAnswer): LookupResult | null {
	switch (answer.status) {
		case "waiting":
			return null
		case "found":
			return answer.veteran
				? { ok: true, veteran: answer.veteran, owned: answer.owned ?? null }
				: { ok: false, message: LOOKUP_MESSAGES.unavailable }
		case "not_found":
			return { ok: false, message: LOOKUP_MESSAGES.notFound }
		case "expired":
			return { ok: false, message: LOOKUP_MESSAGES.expired }
		case "unknown":
			return { ok: false, message: LOOKUP_MESSAGES.unfinished }
		default:
			return { ok: false, message: LOOKUP_MESSAGES.unavailable }
	}
}

/**
 * Look one ID up and wait for the end of it. Null when `signal` ended it (the
 * form closed, the ID changed): there is then nothing to show, whatever the
 * server was about to say.
 */
export async function lookUpPartner(partnerId: string, signal: AbortSignal): Promise<LookupResult | null> {
	const startedAt = Date.now()
	try {
		const response = await request("/partner-lookups", { method: "POST", body: JSON.stringify({ partner_id: partnerId }) }, signal)
		const result = response.ok ? settled((await response.json()) as LookupAnswer) : await refused(response)
		if (signal.aborted) return null
		if (result) return result
	} catch {
		return signal.aborted ? null : { ok: false, message: LOOKUP_MESSAGES.unfinished }
	}

	let failures = 0
	for (;;) {
		await pause(LOOKUP_TIMING.pollMs, signal)
		if (signal.aborted) return null
		try {
			const response = await request(`/partner-lookups/${partnerId}`, { method: "GET" }, signal)
			// Signed out, or early access ended: asking again won't help.
			if ([401, 403, 404].includes(response.status)) return signal.aborted ? null : { ok: false, message: LOOKUP_MESSAGES.unavailable }
			if (!response.ok) throw new HttpError(response.status, "")
			const result = settled((await response.json()) as LookupAnswer)
			if (signal.aborted) return null
			if (result) return result
			failures = 0
		} catch {
			if (signal.aborted) return null
			failures += 1
			if (failures >= LOOKUP_TIMING.failures) return { ok: false, message: LOOKUP_MESSAGES.unfinished }
		}
		// After the answer, not before it: a phone that slept through the limit
		// still asks once more when it wakes, and she is usually there by then.
		if (Date.now() - startedAt > LOOKUP_TIMING.limitMs) return { ok: false, message: LOOKUP_MESSAGES.unfinished }
	}
}

/**
 * Whether to draw the Partner ID box: the account has early access and the API
 * says lookups are on. Anything else hides it, a 404 included, because the web
 * can go live before the API has the route.
 */
export function usePartnerLookupOpen(): boolean {
	const earlyAccess = Boolean(useContext(AuthContext)?.account?.early_access)
	const query = useQuery({
		queryKey: ["partnerLookup", "available"],
		enabled: earlyAccess,
		// Never while the form is open: a failed re-check would take the box away mid-lookup.
		refetchOnReconnect: false,
		queryFn: async (): Promise<boolean> => {
			const response = await fetch(`${API_URL}/partner-lookups`, { method: "GET", headers: jsonHeaders() })
			if (!response.ok) throw new HttpError(response.status, "")
			return ((await response.json()) as { available?: unknown } | null)?.available === true
		},
	})
	return earlyAccess && query.isSuccess && query.data
}
