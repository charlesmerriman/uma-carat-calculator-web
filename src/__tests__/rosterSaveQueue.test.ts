import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { BATCH_MAX_CHANGES, SAVE_CEILING_MS, SAVE_GAP_MS, createRosterSaveQueue, mergeChange } from "../services/rosterSaveQueue"
import { applyRosterChanges } from "../utils/roster"
import type { CardChange, Roster, RosterChanges, UmaChange } from "../types/roster"

/**
 * The Collection grids' save queue (services/rosterSaveQueue.ts), driven with
 * fake timers: when taps are sent, how two changes to one uma become one, that
 * requests go one at a time, what a flush does, and the "Saving…" state.
 *
 * The second half is the proof that batching changes nothing on the server:
 * every short run of taps, sent one by one and sent as the queue's batches,
 * through a copy of the API's rules.
 */

interface SentRequest {
	body: RosterChanges
	/** Sent by `flushLeaving` (the page going away), not in its turn. */
	leaving: boolean
	answer: () => void
	refuse: (error?: unknown) => void
}

/** A queue whose requests the test answers by hand (or at once, with `answerAtOnce`). */
function harness({ answerAtOnce = false, maxChanges }: { answerAtOnce?: boolean; maxChanges?: number } = {}) {
	const requests: SentRequest[] = []
	const failures: unknown[] = []
	const onIdle = vi.fn()
	const sender = (leaving: boolean) => (body: RosterChanges) =>
		new Promise<void>((resolve, reject) => {
			requests.push({ body, leaving, answer: resolve, refuse: (error = new Error("Refused.")) => reject(error) })
			if (answerAtOnce) resolve()
		})
	const queue = createRosterSaveQueue({ send: sender(false), sendLeaving: sender(true), onIdle, maxChanges })
	const tap = (changes: RosterChanges) => queue.add(changes, (error) => failures.push(error))
	return { queue, requests, failures, onIdle, tap }
}

const uma = (id: number, columns: Omit<UmaChange, "uma" | "owned"> = {}): RosterChanges => ({ umas: [{ uma: id, owned: true, ...columns }] })
const noUma = (id: number): RosterChanges => ({ umas: [{ uma: id, owned: false }] })
const card = (id: number, columns: Omit<CardChange, "support_card" | "owned"> = {}): RosterChanges => ({
	support_cards: [{ support_card: id, owned: true, ...columns }],
})

/** Let time pass, timers and promise callbacks included. */
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** Let an answer just given reach the queue. */
const settle = () => wait(0)

beforeEach(() => {
	vi.useFakeTimers()
})

afterEach(() => {
	vi.useRealTimers()
})

describe("when taps are sent", () => {
	it("sends a single tap one gap later", async () => {
		const { requests, tap } = harness()
		tap(uma(41, { stars: 3 }))
		await wait(SAVE_GAP_MS - 1)
		expect(requests).toHaveLength(0)
		await wait(1)
		expect(requests.map((request) => request.body)).toEqual([{ umas: [{ uma: 41, owned: true, stars: 3 }] }])
	})

	it("sends taps made inside the gap together, umas and cards in one request", async () => {
		const { requests, tap } = harness()
		tap(uma(41))
		await wait(500)
		tap(uma(42))
		await wait(400)
		tap(card(9))
		// 900 ms in. The gap counts from the LAST tap, so nothing leaves before 1900.
		await wait(SAVE_GAP_MS - 1)
		expect(requests).toHaveLength(0)
		await wait(1)
		expect(requests.map((request) => request.body)).toEqual([
			{ umas: [{ uma: 41, owned: true }, { uma: 42, owned: true }], support_cards: [{ support_card: 9, owned: true }] },
		])
	})

	it("saves every three seconds under steady tapping: a minute at two taps a second is 20 requests, not 120", async () => {
		const { requests, tap } = harness({ answerAtOnce: true })
		for (let id = 1; id <= 120; id++) {
			tap(uma(id))
			await wait(500)
		}
		// The gap never fired (a tap every 500 ms keeps pushing it back): the ceiling did.
		expect(requests).toHaveLength(20)
		expect(requests.every((request) => request.body.umas?.length === 6)).toBe(true)
		// Every tap went, once.
		expect(requests.flatMap((request) => request.body.umas ?? []).map((change) => change.uma)).toEqual(
			Array.from({ length: 120 }, (_, index) => index + 1)
		)
	})

	it("at worst sends one request a second: taps just over a gap apart each travel alone", async () => {
		const { requests, tap } = harness({ answerAtOnce: true })
		for (let id = 1; id <= 10; id++) {
			tap(uma(id))
			await wait(SAVE_GAP_MS + 1)
		}
		expect(requests).toHaveLength(10)
	})

	it("starts the ceiling with each batch, not with the page", async () => {
		const { requests, tap } = harness({ answerAtOnce: true })
		await wait(SAVE_CEILING_MS * 3)
		tap(uma(41))
		await wait(SAVE_GAP_MS - 1)
		expect(requests).toHaveLength(0)
	})
})

describe("two changes to the same uma or card", () => {
	it("travel as one change, the later value winning column by column", async () => {
		const { requests, tap } = harness()
		tap(uma(42, { stars: 3 }))
		tap(uma(42, { talent_level: 2 }))
		tap(uma(42, { stars: 4 }))
		tap(card(9, { limit_break: 4 }))
		tap(card(9, { spare_copies: 1 }))
		await wait(SAVE_GAP_MS)
		expect(requests.map((request) => request.body)).toEqual([
			{
				umas: [{ uma: 42, owned: true, stars: 4, talent_level: 2 }],
				support_cards: [{ support_card: 9, owned: true, limit_break: 4, spare_copies: 1 }],
			},
		])
	})

	it("keeps an earlier value when the later change leaves that column undefined", () => {
		expect(mergeChange<UmaChange>({ uma: 42, owned: true, stars: 3 }, { uma: 42, owned: true, stars: undefined, talent_level: 2 })).toEqual({
			uma: 42,
			owned: true,
			stars: 3,
			talent_level: 2,
		})
		// null is a value (stars not set), so it does replace.
		expect(mergeChange<UmaChange>({ uma: 42, owned: true, stars: 3 }, { uma: 42, owned: true, stars: null })).toEqual({ uma: 42, owned: true, stars: null })
	})

	it("is only the remove when a remove comes last", async () => {
		const { requests, tap } = harness()
		tap(uma(42, { stars: 3 }))
		tap(noUma(42))
		await wait(SAVE_GAP_MS)
		expect(requests.map((request) => request.body)).toEqual([{ umas: [{ uma: 42, owned: false }] }])
	})

	it("sends a remove and a re-add as two requests, in order", async () => {
		const { requests, tap } = harness()
		tap(uma(41))
		tap(noUma(42))
		tap(uma(42, { stars: 3 }))
		// The re-add cannot share a request with the remove, so what was gathered left at once.
		expect(requests.map((request) => request.body)).toEqual([{ umas: [{ uma: 41, owned: true }, { uma: 42, owned: false }] }])
		await wait(SAVE_GAP_MS)
		// The re-add is ready, but waits for the remove to be answered.
		expect(requests).toHaveLength(1)
		requests[0].answer()
		await settle()
		expect(requests.map((request) => request.body)).toEqual([
			{ umas: [{ uma: 41, owned: true }, { uma: 42, owned: false }] },
			{ umas: [{ uma: 42, owned: true, stars: 3 }] },
		])
	})
})

describe("one request at a time", () => {
	it("holds the next batch until the one before is answered", async () => {
		const { requests, tap } = harness()
		tap(uma(41))
		await wait(SAVE_GAP_MS)
		tap(uma(42))
		await wait(SAVE_GAP_MS * 5)
		expect(requests).toHaveLength(1)
		requests[0].answer()
		await settle()
		expect(requests).toHaveLength(2)
		expect(requests[1].body).toEqual({ umas: [{ uma: 42, owned: true }] })
	})

	it("never sends a change twice", async () => {
		const { queue, requests, tap } = harness({ answerAtOnce: true })
		tap(uma(41))
		void queue.flush()
		void queue.flush()
		queue.flushLeaving()
		// The gap and ceiling timers the tap started were stopped by the flush.
		await wait(SAVE_CEILING_MS * 2)
		expect(requests).toHaveLength(1)
	})

	it("never puts more than the cap in one request", async () => {
		const { requests, tap } = harness({ answerAtOnce: true, maxChanges: 2 })
		tap({ umas: [1, 2, 3].map((id) => ({ uma: id, owned: true })), support_cards: [{ support_card: 9, owned: true }, { support_card: 10, owned: true }] })
		// A change to something already in the batch joins it: it adds no entry.
		tap(card(10, { limit_break: 4 }))
		await wait(SAVE_GAP_MS)
		expect(requests.map((request) => request.body)).toEqual([
			{ umas: [{ uma: 1, owned: true }, { uma: 2, owned: true }] },
			{ umas: [{ uma: 3, owned: true }], support_cards: [{ support_card: 9, owned: true }] },
			{ support_cards: [{ support_card: 10, owned: true, limit_break: 4 }] },
		])
		// The real cap is far under the API's 5,000 a list (views/roster.py, _LIST_MAX).
		expect(BATCH_MAX_CHANGES).toBeLessThan(5000)
	})
})

describe("a flush", () => {
	it("sends what is gathered at once, and resolves when it has been answered", async () => {
		const { queue, requests, tap } = harness()
		tap(uma(41))
		let answered = false
		void queue.flush().then(() => (answered = true))
		// In the same tick: a page being hidden may not get another.
		expect(requests).toHaveLength(1)
		await settle()
		expect(answered).toBe(false)
		requests[0].answer()
		await settle()
		expect(answered).toBe(true)
	})

	it("waits for a request already out, and for one behind it", async () => {
		const { queue, requests, tap } = harness()
		tap(uma(41))
		await wait(SAVE_GAP_MS)
		tap(uma(42))
		let answered = false
		void queue.flush().then(() => (answered = true))
		requests[0].answer()
		await settle()
		expect(answered).toBe(false)
		requests[1].answer()
		await settle()
		expect(answered).toBe(true)
	})

	it("does nothing with nothing to send, and resolves", async () => {
		const { queue, requests, onIdle } = harness()
		await expect(queue.flush()).resolves.toBeUndefined()
		queue.flushLeaving()
		expect(requests).toHaveLength(0)
		expect(onIdle).not.toHaveBeenCalled()
	})

	it("on leaving sends everything unsent now, beside a request still out", async () => {
		const { queue, requests, tap } = harness()
		tap(uma(41))
		await wait(SAVE_GAP_MS)
		// Request 1 is out and unanswered. Two more batches are gathered behind it.
		tap(noUma(42))
		tap(uma(42))
		expect(requests).toHaveLength(1)
		queue.flushLeaving()
		expect(requests.map((request) => [request.leaving, request.body])).toEqual([
			[false, { umas: [{ uma: 41, owned: true }] }],
			[true, { umas: [{ uma: 42, owned: false }] }],
			[true, { umas: [{ uma: 42, owned: true }] }],
		])
		// The page lived after all (a back-forward cache): nothing goes again.
		for (const request of requests) request.answer()
		await wait(SAVE_CEILING_MS * 2)
		expect(requests).toHaveLength(3)
		expect(queue.isSaving()).toBe(false)
	})
})

describe("the Saving state", () => {
	it("is true from the first unsent tap until the last request is answered", async () => {
		const { queue, requests, tap } = harness()
		const heard = vi.fn()
		const stop = queue.subscribe(heard)
		expect(queue.isSaving()).toBe(false)

		tap(uma(41))
		// Not sent yet, and already saving.
		expect(requests).toHaveLength(0)
		expect(queue.isSaving()).toBe(true)
		expect(heard).toHaveBeenCalled()

		await wait(SAVE_GAP_MS)
		tap(uma(42))
		requests[0].answer()
		await settle()
		// The first is answered, the second is still to go.
		expect(queue.isSaving()).toBe(true)

		await wait(SAVE_GAP_MS)
		expect(requests).toHaveLength(2)
		expect(queue.isSaving()).toBe(true)
		heard.mockClear()
		requests[1].answer()
		await settle()
		expect(queue.isSaving()).toBe(false)
		expect(heard).toHaveBeenCalled()

		stop()
		heard.mockClear()
		tap(uma(43))
		expect(heard).not.toHaveBeenCalled()
	})

	it("calls onIdle only when nothing is gathered and nothing is out", async () => {
		const { requests, onIdle, tap } = harness()
		tap(uma(41))
		await wait(SAVE_GAP_MS)
		tap(uma(42))
		requests[0].answer()
		await settle()
		// A batch is still open.
		expect(onIdle).not.toHaveBeenCalled()
		await wait(SAVE_GAP_MS)
		requests[1].answer()
		await settle()
		expect(onIdle).toHaveBeenCalledTimes(1)
	})
})

describe("a refused request", () => {
	it("tells the handler once for the whole batch, and the queue carries on", async () => {
		const { queue, requests, failures, onIdle, tap } = harness()
		tap(uma(41))
		tap(uma(42))
		tap(card(9))
		await wait(SAVE_GAP_MS)
		tap(uma(43))
		let answered = false
		void queue.flush().then(() => (answered = true))
		const refusal = new Error("One of those umas isn't on the site any more.")
		requests[0].refuse(refusal)
		await settle()
		expect(failures).toEqual([refusal])
		// The batch behind it still goes, and the flush still resolves.
		expect(requests).toHaveLength(2)
		expect(onIdle).not.toHaveBeenCalled()
		requests[1].answer()
		await settle()
		expect(answered).toBe(true)
		expect(failures).toHaveLength(1)
		expect(queue.isSaving()).toBe(false)
		expect(onIdle).toHaveBeenCalledTimes(1)
	})

	it("tells the handler of the latest tap in the batch", async () => {
		const { queue, requests } = harness()
		const first = vi.fn()
		const latest = vi.fn()
		queue.add(uma(41), first)
		queue.add(uma(42), latest)
		await wait(SAVE_GAP_MS)
		requests[0].refuse()
		await settle()
		expect(first).not.toHaveBeenCalled()
		expect(latest).toHaveBeenCalledTimes(1)
	})
})

// ── The proof: batches leave the server where one request per tap would ──────

/**
 * The API's rules for PATCH /roster, copied from backend/calculatorapi/roster.py
 * (`_check_ids`, `_edit`) and the models' defaults, as read on 2026-12-18:
 *
 *   - a request naming the same uma or card twice is refused;
 *   - `owned: false` deletes the row, if there is one;
 *   - anything else takes the row as it is, or makes a new one (stars and
 *     potential unset, limit break and spares 0, no game data), marks it
 *     "manual" and writes ONLY the columns the change names;
 *   - a hand edit never touches what an import stored: `obtained_at` and the
 *     hint levels stay on a row that is kept, and are gone with a row deleted.
 *
 * The body goes through JSON first, as on the wire: an `undefined` column is
 * not sent, so "names a column" means the key survived.
 */
function serverPatch(roster: Roster, sent: RosterChanges): Roster {
	const body = JSON.parse(JSON.stringify(sent)) as RosterChanges
	const umaChanges = body.umas ?? []
	const cardChanges = body.support_cards ?? []
	const twice = (ids: number[]) => new Set(ids).size !== ids.length
	if (twice(umaChanges.map((change) => change.uma))) throw new Error("The same uma is in there twice.")
	if (twice(cardChanges.map((change) => change.support_card))) throw new Error("The same card is in there twice.")

	let umas = roster.umas
	for (const change of umaChanges) {
		const row = umas.find((each) => each.uma === change.uma)
		umas = umas.filter((each) => each.uma !== change.uma)
		if (!change.owned) continue
		const next = { ...(row ?? { uma: change.uma, stars: null, talent_level: null, obtained_at: null, hint_levels: {} }), source: "manual" as const }
		if ("stars" in change) next.stars = change.stars ?? null
		if ("talent_level" in change) next.talent_level = change.talent_level ?? null
		umas = [...umas, next]
	}
	let cards = roster.support_cards
	for (const change of cardChanges) {
		const row = cards.find((each) => each.support_card === change.support_card)
		cards = cards.filter((each) => each.support_card !== change.support_card)
		if (!change.owned) continue
		const next = { ...(row ?? { support_card: change.support_card, limit_break: 0, spare_copies: 0, obtained_at: null }), source: "manual" as const }
		if ("limit_break" in change) next.limit_break = change.limit_break as number
		if ("spare_copies" in change) next.spare_copies = change.spare_copies as number
		cards = [...cards, next]
	}
	return { umas, support_cards: cards }
}

/** A roster in one fixed order, so two can be compared whatever order the rows were written in. */
function sorted(roster: Roster) {
	return {
		umas: roster.umas.map((row) => ({ ...row, hint_levels: row.hint_levels ?? {} })).sort((a, b) => a.uma - b.uma),
		support_cards: [...roster.support_cards].sort((a, b) => a.support_card - b.support_card),
	}
}

/** What the queue sends for these taps, in order: every tap added, then one flush. */
async function batchesFor(taps: RosterChanges[]): Promise<RosterChanges[]> {
	const sent: RosterChanges[] = []
	const record = async (body: RosterChanges) => void sent.push(body)
	const queue = createRosterSaveQueue({ send: record, sendLeaving: record })
	for (const tap of taps) queue.add(tap, () => undefined)
	await queue.flush()
	return sent
}

/** Rosters to start from: nothing; rows a game import wrote; rows ticked by hand. */
const STARTS: Record<string, Roster> = {
	empty: { umas: [], support_cards: [] },
	imported: {
		umas: [41, 42].map((id) => ({ uma: id, stars: 5, talent_level: 5, source: "import", obtained_at: "2025-09-01T08:00:00Z", hint_levels: { "200512": 3 } })),
		support_cards: [9, 10].map((id) => ({ support_card: id, limit_break: 4, spare_copies: 2, source: "import", obtained_at: "2025-09-01T08:00:00Z" })),
	},
	byHand: {
		umas: [{ uma: 41, stars: null, talent_level: null, source: "manual", obtained_at: null, hint_levels: {} }],
		support_cards: [{ support_card: 9, limit_break: 0, spare_copies: 0, source: "manual", obtained_at: null }],
	},
}

/** Everything a tap on one uma can send (RosterGrids.tsx), and an explicit `undefined`. */
const UMA_TAPS: Array<Omit<UmaChange, "uma">> = [
	{ owned: false },
	{ owned: true },
	{ owned: true, stars: 1 },
	{ owned: true, stars: null },
	{ owned: true, talent_level: 4 },
	{ owned: true, stars: 2, talent_level: 3 },
	{ owned: true, stars: undefined, talent_level: 2 },
]
const CARD_TAPS: Array<Omit<CardChange, "support_card">> = [
	{ owned: false },
	{ owned: true },
	{ owned: true, limit_break: 2 },
	{ owned: true, spare_copies: 1 },
	{ owned: true, limit_break: 4, spare_copies: 3 },
	{ owned: true, limit_break: undefined, spare_copies: 5 },
]

/** Every run of 1 to `longest` picks from `options`. */
function runsOf<Option>(options: Option[], longest: number): Option[][] {
	let runs: Option[][] = [[]]
	const all: Option[][] = []
	for (let length = 1; length <= longest; length++) {
		runs = runs.flatMap((run) => options.map((option) => [...run, option]))
		all.push(...runs)
	}
	return all
}

/** Assert: these taps, sent as the queue's batches, end where one request per tap ends, and where the screen is. */
async function expectSameEnd(start: Roster, taps: RosterChanges[]) {
	const oneByOne = taps.reduce(serverPatch, start)
	const batches = await batchesFor(taps)
	// serverPatch throws on a batch the API would refuse (the same id twice).
	const batched = batches.reduce(serverPatch, start)
	expect(sorted(batched), JSON.stringify(taps)).toEqual(sorted(oneByOne))
	// And the optimistic screen (applyRosterChanges per tap) is that same roster.
	expect(sorted(taps.reduce(applyRosterChanges, start)), JSON.stringify(taps)).toEqual(sorted(oneByOne))
	return batches
}

describe("batched saves leave the server where one request per tap would", () => {
	// Real timers: these only add and flush, and await the flush.
	beforeEach(() => {
		vi.useRealTimers()
	})

	it("merges two changes exactly when one change can stand for both", () => {
		for (const [name, start] of Object.entries(STARTS)) {
			for (const first of UMA_TAPS) {
				for (const second of UMA_TAPS) {
					const earlier: UmaChange = { uma: 41, ...first }
					const later: UmaChange = { uma: 41, ...second }
					const merged = mergeChange(earlier, later)
					const inOrder = serverPatch(serverPatch(start, { umas: [earlier] }), { umas: [later] })
					const label = `${name}: ${JSON.stringify(first)} then ${JSON.stringify(second)}`
					if (merged === null) {
						// Only a remove then a set is left apart.
						expect(!first.owned && second.owned, label).toBe(true)
					} else {
						expect(sorted(serverPatch(start, { umas: [merged] })), label).toEqual(sorted(inOrder))
					}
				}
			}
		}
	})

	it("cannot merge a remove then a re-add: the re-add alone would keep what the remove wiped", () => {
		const remove: UmaChange = { uma: 41, owned: false }
		const readd: UmaChange = { uma: 41, owned: true }
		const inOrder = serverPatch(serverPatch(STARTS.imported, { umas: [remove] }), { umas: [readd] })
		const readdAlone = serverPatch(STARTS.imported, { umas: [readd] })
		// One after the other she is a new row: no stars, no potential, no hint levels.
		expect(inOrder.umas.find((row) => row.uma === 41)).toMatchObject({ stars: null, talent_level: null, obtained_at: null, hint_levels: {} })
		// The re-add alone finds the imported row and keeps all of it.
		expect(readdAlone.umas.find((row) => row.uma === 41)).toMatchObject({ stars: 5, talent_level: 5, hint_levels: { "200512": 3 } })
		expect(mergeChange(remove, readd)).toBeNull()
	})

	it("holds for every run of up to four taps on one uma, from each starting roster", async () => {
		for (const start of Object.values(STARTS)) {
			for (const run of runsOf(UMA_TAPS, 4)) {
				await expectSameEnd(start, run.map((tap) => ({ umas: [{ uma: 41, ...tap }] })))
			}
		}
	})

	it("holds for every run of up to four taps on one card, from each starting roster", async () => {
		for (const start of Object.values(STARTS)) {
			for (const run of runsOf(CARD_TAPS, 4)) {
				await expectSameEnd(start, run.map((tap) => ({ support_cards: [{ support_card: 9, ...tap }] })))
			}
		}
	})

	it("holds for long mixed runs across two umas and two cards", async () => {
		// A fixed sequence of pseudo-random picks, so a failure is the same every run.
		let seed = 20261218
		const pick = (count: number) => {
			seed = (seed * 1103515245 + 12345) % 2147483648
			return seed % count
		}
		let fewest = Infinity
		for (let run = 0; run < 400; run++) {
			const taps: RosterChanges[] = Array.from({ length: 14 }, () =>
				pick(2) === 0
					? { umas: [{ uma: 41 + pick(2), ...UMA_TAPS[pick(UMA_TAPS.length)] }] }
					: { support_cards: [{ support_card: 9 + pick(2), ...CARD_TAPS[pick(CARD_TAPS.length)] }] }
			)
			const batches = await expectSameEnd(Object.values(STARTS)[run % 3], taps)
			fewest = Math.min(fewest, batches.length)
		}
		// Fourteen taps never needed fourteen requests, and some runs needed one.
		expect(fewest).toBe(1)
	})
})
