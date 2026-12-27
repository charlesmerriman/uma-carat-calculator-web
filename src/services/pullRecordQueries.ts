/**
 * The player's pull history and the game's banner list, as server state
 * (TanStack Query). Shapes and refusals: backend/docs/api-reference.md
 * ("/pull-records", "/game-gachas").
 *
 * Writes are not optimistic, like the veterans': a record is saved from a
 * form with a Save button, whole, so the form waits for the answer and the
 * list takes what the server kept.
 *
 * `usePullRecords` is read by the Collection's tab card too, which is on
 * screen before the tab's own code has loaded: nothing here may import from
 * components/collection/pulls/.
 *
 * Account only; the QueryProvider resets every query on a sign-in change.
 */

import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { authHeaders } from "./authToken"
import { refusalText } from "./galleryFetchCalls"
import { HttpError } from "./queryClient"
import type { GameGacha, PullImportOutcome, PullRecord, PullRecordContent, PullTarget } from "../types/pullRecord"

const API_URL = import.meta.env.VITE_API_URL
const SAVE_FAILED = "That record wasn't saved."

export const pullRecordKeys = {
	all: ["pullRecords"] as const,
	gachas: ["gameGachas"] as const,
}

const jsonHeaders = (): HeadersInit => ({ "Content-Type": "application/json", ...authHeaders() })
const pathOf = (target: PullTarget) => `${API_URL}/pull-records/${target.kind}/${target.id}`
const isOf = (record: PullRecord, target: PullTarget) => record[target.kind] === target.id

async function answer(response: Response, fallback: string): Promise<Response> {
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, fallback))
	return response
}

/** GET /game-gachas, unread: the umadump watch hands its bytes to the worker. */
export const gameGachasFetch = () => fetch(`${API_URL}/game-gachas`)

export const gameGachasQuery = queryOptions({
	queryKey: pullRecordKeys.gachas,
	// It changes when a release brings a newer game file, so once a visit is plenty.
	staleTime: Infinity,
	queryFn: async (): Promise<GameGacha[]> => {
		const response = await answer(await gameGachasFetch(), "The banner list didn't load.")
		return ((await response.json()) as { gachas: GameGacha[] }).gachas
	},
})

export const pullRecordsQuery = queryOptions({
	queryKey: pullRecordKeys.all,
	queryFn: async (): Promise<PullRecord[]> => {
		const response = await answer(await fetch(`${API_URL}/pull-records`, { headers: jsonHeaders() }), "Your pulls didn't load.")
		return ((await response.json()) as { records: PullRecord[] }).records
	},
})

/** Every banner the game has run, newest first. Public, and the same for everyone. */
export const useGameGachas = () => useQuery(gameGachasQuery)

/** The player's own records. Only asks while `enabled` (signed in). */
export const usePullRecords = (enabled: boolean) => useQuery({ ...pullRecordsQuery, enabled })

/**
 * Send a gacha history's draws, a body at a time (utils/gameImport/umadumpGacha.ts,
 * `pullBodies`), and say what came of all of them. The API only ever adds, so
 * one that fails halfway is sent again whole.
 */
export async function importPulls(bodies: readonly string[]): Promise<PullImportOutcome> {
	const all: PullImportOutcome = { banners: [], unknown: [], records: [] }
	for (const body of bodies) {
		const response = await answer(await fetch(`${API_URL}/pull-records/import`, { method: "POST", headers: jsonHeaders(), body }), "Your pulls weren't saved.")
		const { banners, unknown, records } = (await response.json()) as PullImportOutcome
		all.banners.push(...banners)
		all.unknown.push(...unknown)
		all.records = records
	}
	return all
}

export function useSavePullRecord() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async ({ target, content }: { target: PullTarget; content: PullRecordContent }): Promise<PullRecord> => {
			const response = await fetch(pathOf(target), { method: "PUT", headers: jsonHeaders(), body: JSON.stringify(content) })
			return (await (await answer(response, SAVE_FAILED)).json()) as PullRecord
		},
		onSuccess: (record, { target }) => {
			client.setQueryData<PullRecord[]>(pullRecordKeys.all, (records = []) => [...records.filter((each) => !isOf(each, target)), record])
		},
	})
}

export function useRemovePullRecord() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (target: PullTarget): Promise<void> => {
			await answer(await fetch(pathOf(target), { method: "DELETE", headers: jsonHeaders() }), "That record wasn't removed.")
		},
		onSuccess: (_, target) => {
			client.setQueryData<PullRecord[]>(pullRecordKeys.all, (records = []) => records.filter((each) => !isOf(each, target)))
		},
	})
}

/** Start over: every record of theirs. */
export function useClearPullRecords() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (): Promise<void> => {
			await answer(await fetch(`${API_URL}/pull-records`, { method: "DELETE", headers: jsonHeaders() }), "Your pulls weren't cleared.")
		},
		onSuccess: () => {
			client.setQueryData<PullRecord[]>(pullRecordKeys.all, [])
		},
	})
}
