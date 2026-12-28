import { act, renderHook, waitFor } from "@testing-library/react"
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpError, makeQueryClient } from "../services/queryClient"
import { useAddLookedUpVeteran, useImportVeterans, useVeteranSparks } from "../services/trainedUmaQueries"
import { makeVeteran } from "./fixtures/teamTrialsFixture"

/** Who holds which spark (services/trainedUmaQueries.ts useVeteranSparks): asked for when it is needed, kept, and dropped by the writes that add veterans. */

/** What the route holds, or null for an API that doesn't have it. */
let answer: { sparks: object; veterans: Record<number, number[][]> } | null
let asked = 0
/** What the route's answer waits for, so a test can look while it is on its way. */
let gate: Promise<void>
let client: QueryClient

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
const DIRT = { 3203: { name: "Dirt", kind: "aptitude", stars: 3 } }
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>

beforeEach(() => {
	answer = { sparks: DIRT, veterans: { 1: [[3203], [], []] } }
	asked = 0
	gate = Promise.resolve()
	client = makeQueryClient()
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/trained-umas/sparks")) {
			asked += 1
			await gate
			return answer ? json(answer) : json({ error: "Not found" }, 404)
		}
		if (url.endsWith("/trained-umas/lookup")) return json(makeVeteran(2, 1), 201)
		return json({ created: 1, updated: 0, removed: 0, kept: 1, veterans: [makeVeteran(1, 1), makeVeteran(2, 1)] })
	})
})
afterEach(() => vi.unstubAllGlobals())

describe("who holds which spark", () => {
	it("is asked for once it is needed, and kept", async () => {
		const { result, rerender, unmount } = renderHook(({ on }) => useVeteranSparks(on), { wrapper, initialProps: { on: false } })
		expect(asked).toBe(0)
		rerender({ on: true })
		await waitFor(() => expect(result.current.data?.get(1)?.her).toEqual([{ id: 3203, ...DIRT[3203] }]))
		unmount()
		const again = renderHook(() => useVeteranSparks(true), { wrapper })
		expect(again.result.current.data?.size).toBe(1)
		expect(asked).toBe(1)
	})

	it("is one refusal, not a retry, from an API without the route", async () => {
		answer = null
		const { result } = renderHook(() => useVeteranSparks(true), { wrapper })
		await waitFor(() => expect(result.current.error).toBeInstanceOf(HttpError))
		expect(asked).toBe(1)
	})

	it.each([
		["an import", () => useImportVeterans(), { body: "[]", gzipped: false }],
		["a veteran added by Partner ID", () => useAddLookedUpVeteran(), {}],
	])("is dropped by %s", async (_name, useWrite, input) => {
		const { result } = renderHook(() => ({ sparks: useVeteranSparks(true), write: useWrite() as { mutate: (input: unknown) => void } }), { wrapper })
		await waitFor(() => expect(result.current.sparks.data?.size).toBe(1))
		answer = { sparks: DIRT, veterans: { 1: [[], [], []], 2: [[3203], [], []] } }
		let arrive = () => {}
		gate = new Promise((resolve) => (arrive = resolve))
		act(() => result.current.write.mutate(input))
		// The old answer goes before the new one is in: she may not hold what she held.
		await waitFor(() => expect(result.current.sparks.data).toBeUndefined())
		arrive()
		await waitFor(() => expect(result.current.sparks.data?.size).toBe(2))
		expect(result.current.sparks.data?.get(1)?.her).toEqual([])
	})
})
