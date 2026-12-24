/**
 * What the player owns, as server state (TanStack Query): read by the
 * Collection's Umas and Support cards tabs and by My team's pickers (the
 * Owned filter), so one cached roster serves all of them.
 *
 * Grid taps are optimistic, like CM Runs (services/pvpRunQueries.ts): a tap
 * changes the cache at once (utils/roster.ts applyRosterChanges). The save is
 * NOT one request per tap: taps are gathered and sent together a moment later
 * (services/rosterSaveQueue.ts says when, and why), one request at a time, in
 * the order made. A refusal toasts the API's sentence and refetches.
 *
 * Nothing gathered may be lost or overtaken, so the queue is emptied early:
 *   - when the page is hidden or closed, and when the grid leaves the screen
 *     (useEditRoster's effect);
 *   - before the roster is fetched, imported over, or emptied (each of those
 *     waits for `flush()` first), so none of them can pass a tap on its way;
 *   - before a sign-out, which would leave the save without a token
 *     (services/beforeSignOut.ts).
 *
 * Account only; the QueryProvider resets every query on a sign-in change.
 */

import { useCallback, useEffect, useSyncExternalStore } from "react"
// TanStack's MutationObserver, renamed: the browser has an unrelated one of the same name.
import { MutationObserver as SaveMutation, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { registerBeforeSignOut } from "./beforeSignOut"
import { refusalText } from "./galleryFetchCalls"
import { importRefusal } from "./importRefusal"
import { HttpError } from "./queryClient"
import { rosterClear, rosterFetch, rosterImport, rosterPatch } from "./rosterFetchCalls"
import { createRosterSaveQueue, type RosterSaveQueue } from "./rosterSaveQueue"
import { applyRosterChanges } from "../utils/roster"
import type { ImportCounts, Roster, RosterChanges, RosterList } from "../types/roster"
import type { PackedBody } from "../utils/gameImport/collectionWork"

export const rosterKeys = {
	all: ["roster"] as const,
}

const EMPTY: Roster = { umas: [], support_cards: [] }

/** One batch of grid edits to the server; throws the API's sentence on a refusal. */
async function patchRoster(changes: RosterChanges): Promise<void> {
	const response = await rosterPatch(changes)
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That change wasn't saved."))
}

interface RosterSaves {
	queue: RosterSaveQueue
	/** Fetch the roster again once the queue has nothing left to send. */
	refetchWhenIdle: () => void
}

/**
 * One save queue per query client, made the first time it is asked for. Not a
 * hook's state, because the import and "Start over" (other components) and the
 * roster fetch itself all have to reach the same queue as the grid. Keyed by
 * the client so it lives exactly as long as the cache it saves for: the app
 * has one client, each test makes its own.
 */
const savesByClient = new WeakMap<QueryClient, RosterSaves>()

function rosterSaves(client: QueryClient): RosterSaves {
	const existing = savesByClient.get(client)
	if (existing) return existing
	// A batch still travels as a TanStack mutation, as each tap did, so a
	// save made offline waits for the connection instead of failing. The
	// `scope` keeps them one at a time, in order, on top of the queue doing
	// the same. (This class is what useMutation is built on: a mutation
	// without a component.)
	const transport = new SaveMutation<void, Error, RosterChanges>(client, {
		mutationKey: rosterKeys.all,
		scope: { id: "roster" },
		mutationFn: patchRoster,
	})
	let refetchOwed = false
	const queue = createRosterSaveQueue({
		send: (changes) => transport.mutate(changes),
		// Straight to fetch: a scoped mutation would wait its turn, and a
		// closing page has no later (rosterSaveQueue.ts, flushLeaving).
		sendLeaving: patchRoster,
		onIdle: () => {
			if (!refetchOwed) return
			refetchOwed = false
			void client.invalidateQueries({ queryKey: rosterKeys.all })
		},
	})
	// Signing out waits for taps still unsent, while the token is good
	// (services/beforeSignOut.ts). Never unregistered: the queue is there for
	// as long as the app's one client is, which is as long as the page.
	registerBeforeSignOut(() => queue.flush())
	const saves: RosterSaves = {
		queue,
		refetchWhenIdle: () => {
			refetchOwed = true
		},
	}
	savesByClient.set(client, saves)
	return saves
}

/** Send the grid taps still waiting, and wait for the answer: before anything else reads or replaces the roster. */
export const flushRoster = (client: QueryClient): Promise<void> => rosterSaves(client).queue.flush()

/** The roster. Only asks while `enabled` (signed in). */
export function useRoster(enabled: boolean) {
	const client = useQueryClient()
	return useQuery({
		queryKey: rosterKeys.all,
		enabled,
		queryFn: async (): Promise<Roster> => {
			// Taps not sent yet go first and are answered first. Otherwise
			// this answer would describe the roster without them, and the
			// tiles just tapped would flip back on screen.
			await rosterSaves(client).queue.flush()
			const response = await rosterFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your collection didn't load."))
			return (await response.json()) as Roster
		},
	})
}

/**
 * `edit(changes)` shows the change at once and queues the save. Call it from
 * the one component that draws the grids: its effect is what sends the queue
 * when the page is hidden or the grid goes away.
 */
export function useEditRoster(onError: (message: string) => void) {
	const client = useQueryClient()
	const saves = rosterSaves(client)

	// In an effect, never during render: the listeners need `document` and
	// `window`, which a build-time render does not have.
	useEffect(() => {
		const { queue } = saves
		// Hidden is a tab switch, or a phone going to another app. A phone
		// may never run this page's code again after it, so this is the last
		// moment we can count on. The page is still alive, though, so the
		// usual one-at-a-time send is fine.
		const onVisibilityChange = () => {
			if (document.visibilityState === "hidden") void queue.flush()
		}
		// The page is being closed or left: nothing can wait its turn.
		const onPageHide = () => queue.flushLeaving()
		document.addEventListener("visibilitychange", onVisibilityChange)
		window.addEventListener("pagehide", onPageHide)
		return () => {
			document.removeEventListener("visibilitychange", onVisibilityChange)
			window.removeEventListener("pagehide", onPageHide)
			// The grid left the screen (another tab of the Collection, another
			// page): send now. Whatever opens next may read the roster.
			void queue.flush()
		}
	}, [saves])

	return useCallback(
		(changes: RosterChanges) => {
			// A roster fetch still out would land after this tap and undo it
			// on screen, so it is cancelled. Its answer is still wanted (it
			// may be the refetch after a refused save): ask again once this
			// tap has been saved.
			if (client.isFetching({ queryKey: rosterKeys.all }) > 0) saves.refetchWhenIdle()
			void client.cancelQueries({ queryKey: rosterKeys.all })
			client.setQueryData<Roster>(rosterKeys.all, (roster = EMPTY) => applyRosterChanges(roster, changes))
			saves.queue.add(changes, (error) => {
				// Once per failed request, however many taps it carried.
				onError(error instanceof Error && error.message ? error.message : "That change wasn't saved.")
				// The screen shows taps the server refused. Not refetched right
				// here: later taps may still be waiting, and a fetch that passed
				// them would wipe them from the screen. The queue calls back
				// when it has nothing left.
				saves.refetchWhenIdle()
			})
		},
		[client, saves, onError]
	)
}

/** True from a grid edit's tap until its save has been answered: the "Saving…" line. */
export function useRosterSaving(): boolean {
	const { queue } = rosterSaves(useQueryClient())
	// The third argument is the build-time render's answer: nothing is saving there.
	return useSyncExternalStore(queue.subscribe, queue.isSaving, () => false)
}

export interface RosterImportOutcome {
	/** Present for each list the import sent. */
	umas?: ImportCounts
	support_cards?: ImportCounts
	roster: Roster
}

export function useImportRoster() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (packed: PackedBody): Promise<RosterImportOutcome> => {
			// Grid edits made before the import are saved before it: sent
			// after, they would change the list the file just replaced.
			await flushRoster(client)
			const response = await rosterImport(packed)
			if (!response.ok) throw await importRefusal(response, "The import wasn't saved.")
			return (await response.json()) as RosterImportOutcome
		},
		onSuccess: (outcome) => {
			// A roster fetch still out was asked before the import: drop it.
			void client.cancelQueries({ queryKey: rosterKeys.all })
			client.setQueryData<Roster>(rosterKeys.all, outcome.roster)
		},
	})
}

/** Start over on one list; the cache takes the roster the server answers with. */
export function useClearRoster() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (list: RosterList): Promise<Roster> => {
			// As for the import: an edit sent after the delete would put a row back.
			await rosterSaves(client).queue.flush()
			const response = await rosterClear(list)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That list wasn't cleared."))
			return (await response.json()) as Roster
		},
		onSuccess: (roster) => {
			void client.cancelQueries({ queryKey: rosterKeys.all })
			client.setQueryData<Roster>(rosterKeys.all, roster)
		},
	})
}
