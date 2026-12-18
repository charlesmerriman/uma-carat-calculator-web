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
 * Account only. The QueryProvider resets every query on a sign-in change, so a
 * run never outlives the account it belongs to.
 */

import { useCallback } from "react"
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { pvpRunDelete, pvpRunHistoryFetch, pvpRunPut, pvpRunSlotsPut, pvpRunsFetch } from "./pvpRunFetchCalls"
import { refusalText } from "./galleryFetchCalls"
import { HttpError } from "./queryClient"
import { contentOf, emptyContent, sameSlot, slotOf } from "../utils/pvpRuns"
import type { PvpRun, PvpRunContent, PvpRunSlot } from "../types/pvpRun"
import type { PvpEventRef } from "../utils/pvpEvent"

export const pvpRunKeys = {
	all: ["pvpRuns"] as const,
	event: (ref: PvpEventRef) => ["pvpRuns", ref.kind, ref.id] as const,
	/** Every event's runs at once (the Collection's CM history). */
	history: ["pvpRuns", "history"] as const,
}

/** Every run the player logged for the event. Only asks while `enabled` (signed in). */
export function usePvpRuns(ref: PvpEventRef, enabled: boolean) {
	return useQuery({
		queryKey: pvpRunKeys.event(ref),
		enabled,
		queryFn: async (): Promise<PvpRun[]> => {
			const response = await pvpRunsFetch(ref)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your runs didn't load."))
			return (await response.json()) as PvpRun[]
		},
	})
}

/**
 * Every run the player logged, in every event, for the Collection's CM
 * history. A save in CM Runs marks it stale (useSaveRun), so the tab reads
 * fresh numbers the next time it opens.
 */
export function usePvpRunHistory(enabled: boolean) {
	return useQuery({
		queryKey: pvpRunKeys.history,
		enabled,
		queryFn: async (): Promise<PvpRun[]> => {
			const response = await pvpRunHistoryFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your CM history didn't load."))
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
 * A change to one slot: the ticket as it should be, given the ticket as it is
 * (an empty one when nothing is logged there), or `null` to clear it.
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
		mutationKey: pvpRunKeys.event({ kind, id }),
		// One queue per event: see the header.
		scope: { id: pvpRunKeys.event({ kind, id }).join(":") },
		// One mutation is one request, whether it carries one ticket or thirty.
		mutationFn: async (writes: RunWrite[]) => {
			const response = await sendWrites({ kind, id }, writes)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That run wasn't saved."))
		},
		// Stale, not refetched: the history isn't on screen while CM Runs is.
		onSuccess: () => void client.invalidateQueries({ queryKey: pvpRunKeys.history, refetchType: "none" }),
		onError: (error) => {
			onError(error instanceof Error && error.message ? error.message : "That run wasn't saved.")
			void client.invalidateQueries({ queryKey: pvpRunKeys.event({ kind, id }) })
		},
	})

	const saveMany = useCallback(
		(changes: SlotChange[]) => {
			// Nothing to change is nothing to send.
			if (changes.length === 0) return
			const key = pvpRunKeys.event({ kind, id })
			// A GET still out would land after this and undo it on screen.
			// Kept as it is (no revert), so the data below is what stays.
			void client.cancelQueries({ queryKey: key }, { revert: false })
			// Each change starts from the cache as the changes before it left
			// it, the way separate saves would have found it.
			let runs = client.getQueryData<PvpRun[]>(key) ?? []
			const writes: RunWrite[] = []
			for (const { slot, change } of changes) {
				const previous = runs.find((run) => sameSlot(slotOf(run), slot))
				const write = { slot, content: change(previous ? contentOf(previous) : emptyContent()) }
				runs = withRun(runs, { kind, id }, write, previous)
				writes.push(write)
			}
			client.setQueryData<PvpRun[]>(key, runs)
			mutate(writes)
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
