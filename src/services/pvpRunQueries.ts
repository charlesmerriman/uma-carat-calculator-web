/**
 * The CM Runs view's server state: one event's logged runs, and the writes
 * that change them. TanStack Query, like the gallery (services/queryClient.ts
 * says why the app uses it at all).
 *
 * HOW A SAVE WORKS
 * ----------------
 * A change is a FUNCTION of the ticket as the cache holds it right now, never
 * of what the component last rendered: two picks made before React re-renders
 * would otherwise each start from the old ticket, and the second would undo
 * the first (it did, in the first draft's test). The save reads the cache,
 * applies the change, writes the cache back synchronously (the screen never
 * waits), and queues a PUT of the whole ticket. Every write for one event shares a mutation
 * `scope`, so TanStack runs them one at a time, in order: three quick picks
 * reach the server as three PUTs in the order made, and the last one wins
 * there as it did on screen. The answers are not written back (the cache
 * already holds what was sent); a failure refetches the event so the screen
 * shows what the server kept, and the view says it wasn't saved.
 *
 * MANY TICKETS AT ONCE
 * --------------------
 * "Use Team 1 for all of them", "Clear them", their Undo and the replay
 * import's Save change up to 30 tickets in one click. `saveMany` is the same
 * save for a list: every change is applied to the cache in one go, and the
 * whole list goes out as ONE request (PUT .../slots) in the same queue, where
 * it used to be one request per ticket. Thirty requests from a click, and
 * thirty more from its Undo, are what kept the API's per-account request
 * limit high (the api repo's calculatorapi/rate_limit.py). The server saves
 * the list all or nothing, so a refused ticket means none of them was saved;
 * the screen then shows what the server kept, exactly as after one refused
 * ticket. A list of one is sent on the single ticket's own route.
 *
 * A SAVE NOBODY PRESSED
 * --------------------
 * The umadump watch saves races on any page, for hours, with no CM Runs view
 * open (services/umadumpWatch/CmRunsReader.tsx), so the cache may be old, and a
 * PUT replaces a whole ticket: a tap made on the player's phone since would be
 * wiped. `saveOnServerRuns` reads the event again first. The read is no use
 * while a tap of this tab is on its way (the server doesn't have it yet, the
 * cache does), so it waits for the queue to empty and reads again if a save
 * started meanwhile. From the answer to the PUT nothing waits, so the next tap
 * already starts from the ticket with the race on it.
 *
 * EVERY SAVE TELLS THE OTHER TABS (umadumpWatch/tabs.ts): the one that holds the
 * watch counts what still "needs a look" against the runs, and a CM Runs view
 * open twice shows both.
 *
 * Account only. The QueryProvider resets every query on a sign-in change, so a
 * run never outlives the account it belongs to.
 */

import { useCallback } from "react"
import { useIsMutating, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { pvpRunDelete, pvpRunHistoryFetch, pvpRunPut, pvpRunSlotsPut, pvpRunsFetch } from "./pvpRunFetchCalls"
import { refusalText } from "./galleryFetchCalls"
import { galleryKeys } from "./galleryQueries"
import { HttpError } from "./queryClient"
import { tellTabs } from "./umadumpWatch/tabs"
import { clearedContent, contentOf, emptyContent, sameSlot, slotOf } from "../utils/pvpRuns"
import type { PvpRun, PvpRunContent, PvpRunSlot } from "../types/pvpRun"
import type { PvpEventRef } from "../utils/pvpEvent"

export const pvpRunKeys = {
	all: ["pvpRuns"] as const,
	event: (ref: PvpEventRef) => ["pvpRuns", ref.kind, ref.id] as const,
	/** Every event's runs at once (the Collection's CM history). */
	history: ["pvpRuns", "history"] as const,
}

async function readRuns(ref: PvpEventRef): Promise<PvpRun[]> {
	const response = await pvpRunsFetch(ref)
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your runs didn't load."))
	return (await response.json()) as PvpRun[]
}

/** One event's runs as a query: usePvpRuns', and the umadump watch's outside a component. */
export const pvpRunsQuery = (ref: PvpEventRef) => ({ queryKey: pvpRunKeys.event(ref), queryFn: () => readRuns(ref) })

/** Every run the player logged for the event. Only asks while `enabled` (signed in). */
export function usePvpRuns(ref: PvpEventRef, enabled: boolean) {
	return useQuery({ ...pvpRunsQuery(ref), enabled })
}

/**
 * Every run the player logged, in every event, for the Collection's CM
 * history, the projection (hooks/useProjectionLedger) and the Timeline's "Your
 * rewards" panels (one request, however many ask). A save in CM Runs is written
 * in and marks it stale (updateHistory), so the tab reads fresh numbers the next
 * time it opens.
 */
export function usePvpRunHistory(enabled: boolean) {
	return useQuery({
		queryKey: pvpRunKeys.history,
		enabled,
		// The Timeline mounts cards as it scrolls: without this, one drawn after
		// the client's 30 s would ask again. A save here marks it stale at once.
		staleTime: 5 * 60_000,
		queryFn: async (): Promise<PvpRun[]> => {
			const response = await pvpRunHistoryFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your CM History didn't load."))
			return (await response.json()) as PvpRun[]
		},
	})
}

/** A save: the slot and its whole content, or `null` content to clear it. */
export interface RunWrite {
	slot: PvpRunSlot
	content: PvpRunContent | null
}

/** The cache with one slot replaced by `content`, or removed when it is null. */
function withRun(runs: PvpRun[], ref: PvpEventRef, write: RunWrite, previous: PvpRun | undefined): PvpRun[] {
	const others = runs.filter((run) => !sameSlot(slotOf(run), write.slot))
	if (!write.content) return others
	const { slot } = write
	const next: PvpRun = {
		kind: ref.kind,
		event: ref.id,
		stage: slot.stage,
		day: slot.stage === "day" ? slot.day : null,
		ticket: slot.stage === "day" ? slot.ticket : null,
		updated_at: previous?.updated_at ?? new Date().toISOString(),
		...write.content,
	}
	return [...others, next]
}

/**
 * Bring the history (every event's runs at once) up to a save the server took.
 * The planner reads it on every /app page, CM Runs included
 * (hooks/useProjectionLedger), so a save has to reach it without a request of
 * its own: the saved slots are written in, and it stays marked stale for the
 * Collection to read again. Only a read already on its way, which may be from
 * before the save, is asked again.
 */
function updateHistory(client: QueryClient, ref: PvpEventRef, writes: RunWrite[]): void {
	const queryKey = pvpRunKeys.history
	if (client.isFetching({ queryKey, exact: true }) > 0) {
		// Cancelled first: a first load isn't restarted by asking again.
		void client.cancelQueries({ queryKey, exact: true }).then(() => client.invalidateQueries({ queryKey, exact: true, refetchType: "all" }))
		return
	}
	client.setQueryData<PvpRun[]>(queryKey, (history) => {
		if (!history) return undefined
		const ofEvent = (run: PvpRun) => run.kind === ref.kind && run.event === ref.id
		let runs = history.filter(ofEvent)
		for (const write of writes) runs = withRun(runs, ref, write, runs.find((run) => sameSlot(slotOf(run), write.slot)))
		return [...history.filter((run) => !ofEvent(run)), ...runs]
	})
	void client.invalidateQueries({ queryKey, exact: true, refetchType: "none" })
}

/**
 * A change to one slot: the ticket as it should be, given the ticket as it is
 * (an empty one when nothing is logged there), or `null` to clear it. A cleared
 * final keeps the player's answers (pvpRuns.clearedContent).
 */
export type RunChange = (current: PvpRunContent) => PvpRunContent | null

/** One slot and the change to make there: an entry of `saveMany`'s list. */
export interface SlotChange {
	slot: PvpRunSlot
	change: RunChange
}

/** One request for `writes`: a single ticket on its own route, several on the bulk one. */
function sendWrites(ref: PvpEventRef, writes: RunWrite[]): Promise<Response> {
	if (writes.length > 1) return pvpRunSlotsPut(ref, writes)
	const [{ slot, content }] = writes
	return content ? pvpRunPut(ref, slot, content) : pvpRunDelete(ref, slot)
}

/** The mutation every save is: one queue per event (the header), one request each. */
function saveMutation(client: QueryClient, ref: PvpEventRef) {
	const key = pvpRunKeys.event(ref)
	return {
		mutationKey: key,
		scope: { id: key.join(":") },
		mutationFn: async (writes: RunWrite[]) => {
			const response = await sendWrites(ref, writes)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That run wasn't saved."))
		},
		onSuccess: (_answer: void, writes: RunWrite[]) => {
			updateHistory(client, ref, writes)
			const keys: QueryKey[] = [[...key], [...pvpRunKeys.history]]
			// Any save or clear of a CM run counts the win rates on the player's
			// gallery post again, and one of the Finals can move or clear its win
			// (backend gallery_wins.sync). Only a gallery on screen reads itself again
			// now (invalidateQueries' own rule); the rest wait until they are opened.
			if (ref.kind === "cm") {
				void client.invalidateQueries({ queryKey: galleryKeys.all })
				keys.push([...galleryKeys.all])
			}
			tellTabs({ kind: "saved", keys })
		},
	}
}

/** Put the changes on the cached runs, at once; returns what to send. */
function changeCache(client: QueryClient, ref: PvpEventRef, changes: SlotChange[]): RunWrite[] {
	const key = pvpRunKeys.event(ref)
	// A GET still out would land after this and undo it on screen.
	// Kept as it is (no revert), so the data below is what stays.
	void client.cancelQueries({ queryKey: key }, { revert: false })
	// Each change starts from the cache as the changes before it left
	// it, the way separate saves would have found it.
	let runs = client.getQueryData<PvpRun[]>(key) ?? []
	const writes: RunWrite[] = []
	for (const { slot, change } of changes) {
		const previous = runs.find((run) => sameSlot(slotOf(run), slot))
		const current = previous ? contentOf(previous) : emptyContent()
		// Cleared here, once, for every way a final can be: it keeps its answers.
		const write = { slot, content: change(current) ?? clearedContent(current) }
		runs = withRun(runs, ref, write, previous)
		writes.push(write)
	}
	client.setQueryData<PvpRun[]>(key, runs)
	return writes
}

/**
 * Save on the event's runs as the server has them now (the header, "A SAVE
 * NOBODY PRESSED"). `changesFor` picks the changes from those runs. `still` is
 * asked after the read and as the request goes out: false saves nothing.
 * Resolves to whether it got that far; rejects with what the API answered.
 */
export async function saveOnServerRuns(client: QueryClient, ref: PvpEventRef, changesFor: (runs: PvpRun[]) => SlotChange[], still: () => boolean): Promise<boolean> {
	const key = pvpRunKeys.event(ref)
	const saves = client.getMutationCache()
	const queueEmpty = () => client.isMutating({ mutationKey: key }) === 0
	const lastSave = () => Math.max(0, ...saves.findAll({ mutationKey: key }).map((save) => save.mutationId))
	for (;;) {
		if (!queueEmpty()) {
			await new Promise<void>((resolve) => {
				const unsubscribe = saves.subscribe(() => {
					if (!queueEmpty()) return
					unsubscribe()
					resolve()
				})
			})
		}
		const before = lastSave()
		const runs = await readRuns(ref)
		if (!still()) return false
		// A tap while the answer was on its way: this answer may not have it.
		if (!queueEmpty() || lastSave() !== before) continue
		// No waiting from here to the PUT.
		void client.cancelQueries({ queryKey: key }, { revert: false })
		client.setQueryData<PvpRun[]>(key, runs)
		const changes = changesFor(runs)
		if (changes.length === 0) return true
		const writes = changeCache(client, ref, changes)
		const { mutationFn, ...options } = saveMutation(client, ref)
		await saves
			.build(client, {
				...options,
				mutationFn: (each: RunWrite[]) => {
					// It may have waited for the network, and the token is read live.
					if (!still()) throw new HttpError(401, "That run wasn't saved.")
					return mutationFn(each)
				},
				// The screen goes back to what the server kept.
				onError: () => void client.invalidateQueries({ queryKey: key }),
			})
			.execute(writes)
		return true
	}
}

/**
 * Save or clear slots. `save(slot, change)` updates the screen at once and
 * queues the write; `saveMany(changes)` does the same for a list of slots, as
 * one request (the header, "MANY TICKETS AT ONCE"). `onError` gets the API's
 * sentence when it sent one.
 */
export function useSaveRun(ref: PvpEventRef, onError: (message: string) => void) {
	const client = useQueryClient()
	const { kind, id } = ref
	const { mutate } = useMutation({
		...saveMutation(client, { kind, id }),
		onError: (error) => {
			onError(error instanceof Error && error.message ? error.message : "That run wasn't saved.")
			void client.invalidateQueries({ queryKey: pvpRunKeys.event({ kind, id }) })
		},
	})

	const saveMany = useCallback(
		(changes: SlotChange[]) => {
			// Nothing to change is nothing to send.
			if (changes.length === 0) return
			mutate(changeCache(client, { kind, id }, changes))
		},
		[client, kind, id, mutate]
	)
	const save = useCallback((slot: PvpRunSlot, change: RunChange) => saveMany([{ slot, change }]), [saveMany])

	return { save, saveMany }
}

/** True while any save for the event is queued or out: the "Saving…" line. */
export function useRunsSaving(ref: PvpEventRef): boolean {
	return useIsMutating({ mutationKey: pvpRunKeys.event(ref) }) > 0
}
