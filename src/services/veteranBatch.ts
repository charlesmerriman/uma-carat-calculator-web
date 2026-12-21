/**
 * One request for every veteran record asked for at the same moment.
 *
 * THE PROBLEM. The Team Trials page reads the full record (game data and
 * spark names) of every plan's linked parents and each Stronger runner's
 * veteran: 30 to 50 veterans for a full lineup. Each is her own query
 * (trainedUmaQueries.veteranQuery), and each query used to send her own
 * GET /trained-umas/<id>, on every reload. The API counts requests per
 * account (its rate_limit.py), and one honest page load was spending a
 * large share of a minute's allowance.
 *
 * THE FIX. A query no longer fetches. It calls loadVeteran(id), which puts
 * the id on a short waiting list and hands back a promise. A few
 * milliseconds later the whole list goes out as ONE
 * GET /trained-umas/details?ids=..., and each waiting promise is settled
 * with her record. (This is the "data loader" pattern.)
 *
 * Why here, inside the query's fetch, and not a page-level "fetch them all
 * and put each in the cache" (setQueryData):
 *   - every reader stays as it was. useVeteran and usePlanLetters still read
 *     one query per veteran under the same key, so nothing is fetched twice
 *     and nothing downstream changed;
 *   - several components on the page ask for the same veterans on their own
 *     (the plan columns, the affinity line, the race page's decks). Their
 *     queries start in the same moment as the page's, BEFORE a page-level
 *     fetch could have filled the cache, so they would still have sent one
 *     request each. Here they all land on the same waiting list;
 *   - a veteran the API leaves out has to FAIL like a 404, and a cache entry
 *     can be given data but not an error. A promise can be rejected.
 *
 * Module scope on purpose: the waiting list is shared by every query in the
 * tab. It holds ids and promise callbacks only, never a record, so there is
 * nothing here to clear on sign-out (the query cache is what holds records,
 * and the QueryProvider resets that).
 */

import { refusalText } from "./galleryFetchCalls"
import { HttpError } from "./queryClient"
import { VETERAN_DETAILS_MAX_IDS, trainedUmaDetailsFetch, trainedUmaFetch } from "./trainedUmaFetchCalls"
import type { VeteranDetail } from "../types/trainedUma"

const DIDNT_LOAD = "Her details didn't load."

/**
 * How long an id waits for others to join it. A timer, not "the end of this
 * tick" (a microtask), for the retry's sake: when a batch fails with a 5xx,
 * each query retries on its OWN one-second timer (queryClient.ts), and those
 * fire one after another, not in one tick. A few milliseconds gathers them
 * into one request again; without it a failed batch of 40 would come back
 * as 40 single requests, at the moment the server is struggling. Too short
 * to notice when one card opens.
 */
const BATCH_WINDOW_MS = 10

/** One caller waiting on a veteran: the two ends of the promise loadVeteran handed back. */
interface Waiter {
	resolve: (detail: VeteranDetail) => void
	reject: (error: unknown) => void
}

/** Who is waiting, by veteran id, until the next send. */
let waiting = new Map<number, Waiter[]>()
let timer: ReturnType<typeof setTimeout> | null = null

/**
 * One veteran's full record, fetched together with every other veteran asked
 * for in the same moment. Settles exactly as her own GET did: her record, or
 * an HttpError carrying the status (a 404 when she is not the caller's or is
 * gone), which the retry rule in queryClient.ts reads.
 */
export function loadVeteran(id: number): Promise<VeteranDetail> {
	return new Promise((resolve, reject) => {
		const waiters = waiting.get(id)
		if (waiters) waiters.push({ resolve, reject })
		else waiting.set(id, [{ resolve, reject }])
		// The first id starts the clock; the ones after it ride along.
		timer ??= setTimeout(send, BATCH_WINDOW_MS)
	})
}

/**
 * Tests only: stop the clock and forget whoever is waiting. The list lives in
 * the module, so without this a veteran asked for in one test's last few
 * milliseconds would be requested during the NEXT test, into its fetch mock.
 */
export function resetVeteranBatchForTests() {
	if (timer) clearTimeout(timer)
	timer = null
	waiting = new Map()
}

/** Send everyone waiting, and start a fresh list for whoever asks next. */
function send() {
	const asked = waiting
	waiting = new Map()
	timer = null
	const ids = [...asked.keys()].sort((a, b) => a - b)
	// One request normally. Past the API's cap, one per 100 ids (the theoretical
	// ceiling of 450 veterans is five requests where it was 450).
	for (let start = 0; start < ids.length; start += VETERAN_DETAILS_MAX_IDS) {
		void settle(ids.slice(start, start + VETERAN_DETAILS_MAX_IDS), asked)
	}
}

/** Fetch one request's worth of ids and settle everyone waiting on them. */
async function settle(ids: number[], asked: ReadonlyMap<number, Waiter[]>) {
	let found: ReadonlyMap<number, VeteranDetail>
	try {
		found = await fetchDetails(ids)
	} catch (error) {
		// The request itself failed (the network, a 5xx, a sign-out's 401): every
		// veteran in it fails with that same error, as each of their own GETs would have.
		for (const id of ids) for (const waiter of asked.get(id) ?? []) waiter.reject(error)
		return
	}
	for (const id of ids) {
		const detail = found.get(id)
		for (const waiter of asked.get(id) ?? []) {
			if (detail) waiter.resolve(detail)
			// Left out of the answer: not this account's, or deleted. Her own GET answers 404 for
			// both, so this is that 404: an answer, not a hiccup, and never retried.
			else waiter.reject(new HttpError(404, DIDNT_LOAD))
		}
	}
}

/** The response's JSON, or an HttpError with its status and the API's sentence when it sent one. */
async function read<T>(response: Response): Promise<T> {
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, DIDNT_LOAD))
	return (await response.json()) as T
}

/** The records for these ids, by id. A veteran the API didn't return is simply not in the map. */
async function fetchDetails(ids: number[]): Promise<ReadonlyMap<number, VeteranDetail>> {
	// A lone veteran (a Collection card opening) keeps her own route, which answers a missing
	// one with a real 404. The batch has nothing to save on one id, and the Collection, which
	// everyone signed in uses, then never depends on the newer batch route being deployed.
	if (ids.length === 1) return new Map([[ids[0], await read<VeteranDetail>(await trainedUmaFetch(ids[0]))]])
	const details = await read<VeteranDetail[]>(await trainedUmaDetailsFetch(ids))
	return new Map(details.map((detail) => [detail.id, detail]))
}
