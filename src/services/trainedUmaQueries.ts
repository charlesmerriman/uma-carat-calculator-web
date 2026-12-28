/**
 * The player's veterans as server state (TanStack Query): read by the
 * Collection page, the Account page's summary and, next, the veteran pickers
 * in My team and CM Runs, so one cached list serves all of them.
 *
 * Writes are not optimistic, unlike CM Runs: a veteran is saved from a form
 * with a Save button, so the form waits for the server's answer (it may
 * refuse a stat or a skill) and the list takes what the server kept.
 *
 * One veteran's full record (her raw game data and spark names, for the
 * Collection's veteran card) is its own query, `trainedUmaKeys.detail(id)`,
 * fetched when her card opens (or, on the Team Trials page, with every other
 * veteran the page needs, in one request: services/veteranBatch.ts). A
 * veteran from the game never changes, so it is never refetched on its own:
 * an edit or a delete updates it here, and an import drops every one.
 *
 * Who holds which spark, for all of them at once, is a query of its own too
 * (`useVeteranSparks`): the list leaves it out, and only a spark filter reads it.
 *
 * Account only; the QueryProvider resets every query on a sign-in change.
 */

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { refusalText } from "./galleryFetchCalls"
import { importRefusal } from "./importRefusal"
import { HttpError } from "./queryClient"
import {
	trainedUmaAddLookup,
	trainedUmaCreate,
	trainedUmaDelete,
	trainedUmaImport,
	trainedUmaPatch,
	trainedUmaSparksFetch,
	trainedUmasFetch,
} from "./trainedUmaFetchCalls"
import { loadVeteran } from "./veteranBatch"
import type { TrainedUma, VeteranDetail, VeteranInput, VeteranSparks } from "../types/trainedUma"
import type { PackedBody } from "../utils/gameImport/collectionWork"
import { readSparksHeld } from "../utils/veteranFilters"

export const trainedUmaKeys = {
	all: ["trainedUmas"] as const,
	/** Every veteran's own record, so an import can drop them all at once. */
	details: ["trainedUmas", "detail"] as const,
	detail: (id: number) => ["trainedUmas", "detail", id] as const,
	sparks: ["trainedUmas", "sparks"] as const,
}

async function readVeteran(response: Response, fallback: string): Promise<TrainedUma> {
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, fallback))
	return (await response.json()) as TrainedUma
}

/** Every veteran as a query: useTrainedUmas', and the umadump watch's outside a component. */
export const trainedUmasQuery = {
	queryKey: trainedUmaKeys.all,
	queryFn: async (): Promise<TrainedUma[]> => {
		const response = await trainedUmasFetch()
		if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your veterans didn't load."))
		return (await response.json()) as TrainedUma[]
	},
}

/** Every veteran, newest first. Only asks while `enabled` (signed in). */
export function useTrainedUmas(enabled: boolean) {
	return useQuery({ ...trainedUmasQuery, enabled })
}

/**
 * Who holds which spark, across every veteran (utils/veteranFilters.ts reads
 * it). Only asks while `enabled`: a large Collection's answer is 400 KB, for a
 * filter most visits never open. Once in, it stays for the visit. It is asked
 * for again after five minutes of use, behind what is on screen, for the
 * veterans another device added; this page's own writes drop it at once.
 */
export function useVeteranSparks(enabled: boolean) {
	return useQuery({
		queryKey: trainedUmaKeys.sparks,
		enabled,
		staleTime: 5 * 60_000,
		gcTime: Infinity,
		queryFn: async (): Promise<VeteranSparks> => {
			const response = await trainedUmaSparksFetch()
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your veterans' sparks didn't load."))
			return (await response.json()) as VeteranSparks
		},
		select: readSparksHeld,
	})
}

/**
 * Veterans came in by a write that puts the list in the cache by hand, which
 * says nothing to the sparks beside it. Reset, not marked stale: an import
 * rewrites veterans in place, so the old answer is wrong until the new one is in.
 */
function dropSparks(client: QueryClient) {
	void client.resetQueries({ queryKey: trainedUmaKeys.sparks })
}

/**
 * One veteran with her game data, while `id` is set. `staleTime: Infinity`:
 * nothing but this page's own writes changes her, and those update the cache.
 */
export function useVeteran(id: number | null) {
	return useQuery({ ...veteranQuery(id ?? 0), enabled: id !== null })
}

/**
 * One veteran's record as a query: useVeteran's, and the Team Trials page's
 * fetch of every plan's linked parents (hooks/usePlanLetters.ts). One key and
 * one fetch, so the two share a cache entry.
 *
 * The fetch is loadVeteran (services/veteranBatch.ts): every veteran asked
 * for in the same moment travels in ONE request, however many queries there
 * are. Each query still settles on its own, her record or an HttpError, so a
 * reader can't tell the difference.
 */
export function veteranQuery(id: number) {
	return {
		queryKey: trainedUmaKeys.detail(id),
		staleTime: Infinity,
		queryFn: (): Promise<VeteranDetail> => loadVeteran(id),
	}
}

/**
 * The saved veteran replaces (or joins) the cached list, newest first, and
 * her own record if it is cached. A PATCH answer has no game data, so the
 * record keeps the game data it had.
 */
function useCacheVeteran() {
	const client = useQueryClient()
	return (veteran: TrainedUma) => {
		client.setQueryData<TrainedUma[]>(trainedUmaKeys.all, (list = []) =>
			list.some((entry) => entry.id === veteran.id)
				? list.map((entry) => (entry.id === veteran.id ? veteran : entry))
				: [veteran, ...list]
		)
		client.setQueryData<VeteranDetail>(trainedUmaKeys.detail(veteran.id), (detail) => detail && { ...detail, ...veteran })
	}
}

export function useCreateVeteran() {
	const cache = useCacheVeteran()
	return useMutation({
		mutationFn: async (input: VeteranInput) => readVeteran(await trainedUmaCreate(input), "That veteran wasn't saved."),
		onSuccess: cache,
	})
}

/** Add the veteran a Partner ID found (PartnerLookup.tsx); `item` is toImportItem's. */
export function useAddLookedUpVeteran() {
	const client = useQueryClient()
	const cache = useCacheVeteran()
	return useMutation({
		mutationFn: async (item: unknown) => readVeteran(await trainedUmaAddLookup(item), "That veteran wasn't saved."),
		onSuccess: (veteran) => {
			cache(veteran)
			dropSparks(client)
		},
	})
}

export function useUpdateVeteran() {
	const cache = useCacheVeteran()
	return useMutation({
		mutationFn: async ({ id, changes }: { id: number; changes: Partial<VeteranInput> }) =>
			readVeteran(await trainedUmaPatch(id, changes), "That change wasn't saved."),
		onSuccess: cache,
	})
}

export function useDeleteVeteran() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (id: number) => {
			const response = await trainedUmaDelete(id)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "That veteran wasn't deleted."))
			return id
		},
		onSuccess: (id) => {
			client.setQueryData<TrainedUma[]>(trainedUmaKeys.all, (list = []) => list.filter((entry) => entry.id !== id))
			client.removeQueries({ queryKey: trainedUmaKeys.detail(id) })
		},
	})
}

/** What an import did, and the list as it now stands. */
export interface ImportOutcome {
	created: number
	updated: number
	removed: number
	kept: number
	veterans: TrainedUma[]
}

export function useImportVeterans() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (packed: PackedBody): Promise<ImportOutcome> => {
			const response = await trainedUmaImport(packed)
			if (!response.ok) throw await importRefusal(response, "The import wasn't saved.")
			return (await response.json()) as ImportOutcome
		},
		onSuccess: (outcome) => {
			client.setQueryData<TrainedUma[]>(trainedUmaKeys.all, outcome.veterans)
			// An import rewrites veterans in place, game data and all.
			client.removeQueries({ queryKey: trainedUmaKeys.details })
			dropSparks(client)
		},
	})
}

