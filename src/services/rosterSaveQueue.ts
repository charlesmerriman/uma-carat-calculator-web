/**
 * The Collection grids' save queue: many taps, few `PATCH /roster` requests.
 *
 * WHY. A tap on a tile used to be one request. Someone filling in a collection
 * by hand at two taps a second made about 120 requests a minute, which is the
 * pace the API's per-account limit (backend rate_limit.py) has to stay above.
 * The PATCH body was always lists, so taps can travel together.
 *
 * WHAT THE PLAYER SEES does not change: the tile changes the moment it is
 * tapped (services/rosterQueries.ts does that, before anything here runs).
 * This module only decides WHEN the change goes to the server.
 *
 * TWO TIMERS, and why both:
 *
 *   the gap      SAVE_GAP_MS after the LAST tap. A pause in the tapping is the
 *                natural moment to save, and a single tap saves a second later.
 *   the ceiling  SAVE_CEILING_MS after the FIRST tap of a batch. The gap alone
 *                would never fire for someone who keeps tapping, and five
 *                minutes of taps would sit unsaved in the browser. The ceiling
 *                sends what there is, however busy the player is.
 *
 * A worked example, two taps a second (the gap is 1 s, the ceiling 3 s):
 *
 *   0.0 s  tap A   a batch opens. Gap timer: 1.0 s. Ceiling timer: 3.0 s.
 *   0.5 s  tap B   joins it. Gap timer starts over: 1.5 s. Ceiling stays 3.0 s.
 *   1.0 s  tap C   joins it. Gap: 2.0 s.
 *   ...            every tap pushes the gap back, so it never fires
 *   2.5 s  tap F   joins it. Gap: 3.5 s.
 *   3.0 s          the CEILING fires: ONE request carries A to F.
 *   3.0 s  tap G   a new batch opens. Gap: 4.0 s. Ceiling: 6.0 s.
 *   ...
 *   4.0 s  tap I   joins it. Then the player stops.
 *   5.0 s          the GAP fires: one request carries G to I.
 *
 * So a minute of steady tapping is 20 requests where it was 120. The most the
 * TIMERS can make is one request a second (60 a minute), from taps spaced just
 * over a second apart: each is alone in its batch when the gap fires. Two
 * things send without waiting for a timer, so they come on top of that: a
 * flush someone asked for (the page hidden, an import), and re-adding an uma
 * or card whose removal has not been sent yet (see mergeChange), which sends
 * the removal first. That is one extra request per remove-and-re-add, and it
 * takes three taps to do.
 *
 * ONE AT A TIME, IN ORDER. A batch is sent only when the one before it has
 * been answered: the server handles several requests at once, so two in flight
 * could be applied in either order.
 *
 * Plain functions and timers, no React: a test drives it with fake timers
 * (src/__tests__/rosterSaveQueue.test.ts). rosterQueries.ts owns the one the
 * app uses.
 */

import type { CardChange, RosterChanges, UmaChange } from "../types/roster"

/** How long after the last tap a batch is sent. */
export const SAVE_GAP_MS = 1000
/** The longest a batch waits from its first tap, however many follow. */
export const SAVE_CEILING_MS = 3000
/**
 * The most changes one request carries. The API takes 5,000 per list
 * (views/roster.py, `_LIST_MAX`), but a change is about 70 bytes of JSON and a
 * request that must outlive the page (`keepalive`, rosterFetchCalls.ts) may
 * carry 64 KiB at most. 300 is about 21 KB. Tapping never gets near it (the
 * ceiling sends a batch every three seconds); it is here so the rule holds
 * whoever calls this.
 */
export const BATCH_MAX_CHANGES = 300

/**
 * Two changes to the SAME uma or card, as the one change that leaves the
 * server where sending them one after the other would. `null` when no single
 * change can.
 *
 * They have to become one: the API refuses a request that names an uma or a
 * card twice (roster.py, `_check_ids`). The three cases, read against
 * roster.py's `_edit`:
 *
 *   anything, then a remove   the remove. Whatever came before, the row is gone.
 *   a set, then a set         one set, column by column, the later value
 *                             winning. `_edit` writes only the columns a change
 *                             names, so a column only the earlier one named
 *                             keeps the earlier value.
 *   a remove, then a set      NO single change. One after the other, the row is
 *                             deleted and made again from nothing: her stars,
 *                             potential and imported hint levels are gone. The
 *                             set alone would find the old row and keep them.
 *                             The queue sends these as two requests, in order.
 */
export function mergeChange<Change extends { owned: boolean }>(earlier: Change, later: Change): Change | null {
	if (!later.owned) return later
	if (!earlier.owned) return null
	const merged = { ...earlier }
	for (const column of Object.keys(later) as Array<keyof Change>) {
		// `undefined` means "left out" (JSON drops it), so it must not wipe a
		// value the earlier change set. `null` is a real value: stars not set.
		if (later[column] !== undefined) merged[column] = later[column]
	}
	return merged
}

/** Told when the request a change travelled in failed, with what was thrown. */
type FailureHandler = (error: unknown) => void

/** Changes being gathered: at most one per uma and one per card. */
interface Batch {
	umas: Map<number, UmaChange>
	cards: Map<number, CardChange>
	/** From the latest change added, so whoever is on screen now is told. */
	onFailure: FailureHandler
}

function batchBody(batch: Batch): RosterChanges {
	return {
		...(batch.umas.size > 0 && { umas: [...batch.umas.values()] }),
		...(batch.cards.size > 0 && { support_cards: [...batch.cards.values()] }),
	}
}

export interface RosterSaveQueueOptions {
	/** Send one batch the usual way. Rejects when the save failed. */
	send: (changes: RosterChanges) => Promise<unknown>
	/**
	 * Send one batch right now, with nothing in front of it: used only when
	 * the page is going away (`flushLeaving`).
	 */
	sendLeaving: (changes: RosterChanges) => Promise<unknown>
	/** Called each time the queue runs out of work: nothing gathered, nothing unanswered. */
	onIdle?: () => void
	gapMs?: number
	ceilingMs?: number
	maxChanges?: number
}

export interface RosterSaveQueue {
	/** Gather these changes; they are sent within the ceiling. */
	add: (changes: RosterChanges, onFailure: FailureHandler) => void
	/**
	 * Send what is gathered now, without waiting for a timer. The promise
	 * resolves when every request has been answered, pass or fail (a failure
	 * goes to its `onFailure`, never to this promise). Nothing gathered and
	 * nothing out: it does nothing and resolves at once.
	 */
	flush: () => Promise<void>
	/** The page is going away: send everything unsent at once (see below). */
	flushLeaving: () => void
	/** True from the first unsent change until the last request is answered. */
	isSaving: () => boolean
	/** Hear about `isSaving` changing. Returns the unsubscribe. */
	subscribe: (listener: () => void) => () => void
}

export function createRosterSaveQueue(options: RosterSaveQueueOptions): RosterSaveQueue {
	const { send, sendLeaving, onIdle } = options
	const gapMs = options.gapMs ?? SAVE_GAP_MS
	const ceilingMs = options.ceilingMs ?? SAVE_CEILING_MS
	const maxChanges = options.maxChanges ?? BATCH_MAX_CHANGES

	/** The batch taps are joining, if one is open. */
	let open: Batch | null = null
	/** Closed batches waiting their turn, oldest first. */
	const outbox: Batch[] = []
	/** Closed batches the server has not answered yet: the outbox plus what is in flight. */
	let unanswered = 0
	/** True while `pump` is working through the outbox. */
	let pumping = false
	let gapTimer: ReturnType<typeof setTimeout> | undefined
	let ceilingTimer: ReturnType<typeof setTimeout> | undefined
	/** `flush()` callers waiting for the last answer. */
	let waiting: Array<() => void> = []
	const listeners = new Set<() => void>()

	const notify = () => listeners.forEach((listener) => listener())

	/** Close the open batch: it joins the outbox and takes no more changes. */
	function close() {
		clearTimeout(gapTimer)
		clearTimeout(ceilingTimer)
		gapTimer = undefined
		ceilingTimer = undefined
		if (!open) return
		outbox.push(open)
		unanswered += 1
		open = null
	}

	/** Send one closed batch and do the bookkeeping when it is answered. */
	async function deliver(batch: Batch, how: (changes: RosterChanges) => Promise<unknown>) {
		try {
			await how(batchBody(batch))
		} catch (error) {
			batch.onFailure(error)
		}
		unanswered -= 1
		if (unanswered === 0) {
			for (const done of waiting) done()
			waiting = []
			if (!open) onIdle?.()
		}
		notify()
	}

	/**
	 * Work through the outbox, one request at a time: the `await` is what
	 * keeps the next batch back until this one has been answered. A second
	 * call while one is running does nothing; the loop already running picks
	 * up whatever was added.
	 */
	async function pump() {
		if (pumping) return
		pumping = true
		while (outbox.length > 0) await deliver(outbox.shift() as Batch, send)
		pumping = false
	}

	function flush(): Promise<void> {
		close()
		void pump()
		if (unanswered === 0) return Promise.resolve()
		return new Promise((resolve) => waiting.push(resolve))
	}

	/**
	 * The last chance, on `pagehide`: once the page is gone no code runs, so a
	 * batch waiting for the one in flight to be answered would never be sent.
	 * Everything unsent goes now, even next to a request still out. That gives
	 * up "in order" for these last batches, on purpose: out of order can only
	 * matter when both touch the same uma or card, and a lost change always
	 * matters.
	 */
	function flushLeaving() {
		close()
		// splice empties the outbox, so `pump` finds nothing left to send twice.
		for (const batch of outbox.splice(0)) void deliver(batch, sendLeaving)
	}

	/** Put one change in the open batch, closing it first when the change cannot join. */
	function put<Change extends { owned: boolean }>(
		listOf: (batch: Batch) => Map<number, Change>,
		id: number,
		change: Change,
		onFailure: FailureHandler
	) {
		const earlier = open ? listOf(open).get(id) : undefined
		let next = earlier ? mergeChange(earlier, change) : change
		const full = open !== null && !earlier && open.umas.size + open.cards.size >= maxChanges
		if (next === null || full) {
			// A remove then a re-add (mergeChange), or a full batch: what is
			// gathered goes out first, and this change starts the next batch.
			void flush()
			next = change
		}
		open ??= { umas: new Map(), cards: new Map(), onFailure }
		open.onFailure = onFailure
		listOf(open).set(id, next)
	}

	function add(changes: RosterChanges, onFailure: FailureHandler) {
		for (const change of changes.umas ?? []) put((batch) => batch.umas, change.uma, change, onFailure)
		for (const change of changes.support_cards ?? []) put((batch) => batch.cards, change.support_card, change, onFailure)
		if (!open) return
		// The gap starts over on every tap; the ceiling only starts with a batch.
		clearTimeout(gapTimer)
		gapTimer = setTimeout(() => void flush(), gapMs)
		ceilingTimer ??= setTimeout(() => void flush(), ceilingMs)
		notify()
	}

	return {
		add,
		flush,
		flushLeaving,
		isSaving: () => open !== null || unanswered > 0,
		subscribe: (listener) => {
			listeners.add(listener)
			return () => listeners.delete(listener)
		},
	}
}
