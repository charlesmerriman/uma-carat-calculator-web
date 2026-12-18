import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpError, makeQueryClient } from "../services/queryClient"
import { trainedUmaKeys, veteranQuery } from "../services/trainedUmaQueries"
import { resetVeteranBatchForTests } from "../services/veteranBatch"
import { makeVeteran } from "./fixtures/teamTrialsFixture"

/**
 * Veteran records travel together (services/veteranBatch.ts): every veteran
 * asked for in the same moment is ONE request, and each query still settles
 * on its own, exactly as her own GET /trained-umas/<id> settled it.
 *
 * Read through the real query client (its retry rule is part of what is
 * being checked), with no page around it: the page's own tests are in
 * TeamTrialsPage.test.tsx.
 */

/** The veterans the mocked API holds for this account, by id. An id not here is left out of a batch, and a 404 alone. */
let held: Set<number>
/** While above zero, the next request fails with a 500 and this counts down. */
let failures = 0
/** Every veteran request made, as "path?query". */
let asked: string[] = []

const record = (id: number) => ({ ...makeVeteran(id, 1), game_data: { trained_chara_id: id }, sparks: {} })
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1)
/** The ids one recorded batch request asked for. */
const idsOf = (request: string) => request.split("ids=")[1].split(",").map(Number)

beforeEach(() => {
	held = new Set()
	failures = 0
	asked = []
	vi.stubGlobal(
		"fetch",
		vi.fn((url: string) => {
			const { pathname, searchParams } = new URL(url, "http://test")
			asked.push(pathname.slice(pathname.indexOf("/trained-umas")) + (searchParams.has("ids") ? `?ids=${searchParams.get("ids")}` : ""))
			if (failures > 0) {
				failures -= 1
				return json({ error: "Down" }, 500)
			}
			// The batch: the caller's own among the ids, the rest left out.
			if (pathname.endsWith("/trained-umas/details")) {
				const ids = (searchParams.get("ids") ?? "").split(",").map(Number)
				return json(ids.filter((id) => held.has(id)).map(record))
			}
			// Her own route: her record, or a 404.
			const id = Number(/\/trained-umas\/(\d+)$/.exec(pathname)?.[1])
			return held.has(id) ? json(record(id)) : json({ error: "Veteran not found" }, 404)
		})
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
	resetVeteranBatchForTests()
})

describe("veteran records, fetched together", () => {
	it("costs one request for forty veterans, and each lands in her own cache entry", async () => {
		const ids = range(40)
		held = new Set(ids)
		const client = makeQueryClient()
		const records = await Promise.all(ids.map((id) => client.fetchQuery(veteranQuery(id))))
		expect(asked).toEqual([`/trained-umas/details?ids=${ids.join(",")}`])
		expect(records.map((each) => each.id)).toEqual(ids)
		// Her own key, as useVeteran reads it: a card opened later fetches nothing.
		expect(client.getQueryData(trainedUmaKeys.detail(17))).toMatchObject({ id: 17, game_data: { trained_chara_id: 17 } })
	})

	it("settles a veteran the answer leaves out as a 404, at once, and the rest load", async () => {
		held = new Set([1, 3])
		const client = makeQueryClient()
		const [first, missing, third] = await Promise.allSettled([1, 2, 3].map((id) => client.fetchQuery(veteranQuery(id))))
		expect(first).toMatchObject({ status: "fulfilled", value: { id: 1 } })
		expect(third).toMatchObject({ status: "fulfilled", value: { id: 3 } })
		// The same error her own GET's 404 raised: an HttpError the retry rule reads as final.
		expect(missing.status).toBe("rejected")
		const error = (missing as PromiseRejectedResult).reason as HttpError
		expect(error).toBeInstanceOf(HttpError)
		expect(error.status).toBe(404)
		expect(client.getQueryState(trainedUmaKeys.detail(2))).toMatchObject({ status: "error", fetchStatus: "idle" })
		// One request in all: a 404 is an answer, never tried again.
		expect(asked).toEqual(["/trained-umas/details?ids=1,2,3"])
	})

	it("keeps a lone veteran on her own route, a missing one its real 404", async () => {
		held = new Set([7])
		const client = makeQueryClient()
		expect(await client.fetchQuery(veteranQuery(7))).toMatchObject({ id: 7 })
		const gone = await client.fetchQuery(veteranQuery(8)).catch((error: unknown) => error)
		expect(gone).toBeInstanceOf(HttpError)
		expect((gone as HttpError).status).toBe(404)
		expect(asked).toEqual(["/trained-umas/7", "/trained-umas/8"])
	})

	it("splits past the API's cap of 100 ids a request", async () => {
		const ids = range(101)
		held = new Set(ids)
		const client = makeQueryClient()
		const records = await Promise.all(ids.map((id) => client.fetchQuery(veteranQuery(id))))
		expect(records).toHaveLength(101)
		// 100 in the batch, and the one left over travels alone (so on her own route).
		expect(asked).toHaveLength(2)
		expect(idsOf(asked[0])).toEqual(range(100))
		expect(asked[1]).toBe("/trained-umas/101")
	})

	it("asks once for a veteran two readers want in the same moment", async () => {
		held = new Set([1, 2])
		// Two caches (so the query cache can't be what makes it one request).
		const [here, there] = [makeQueryClient(), makeQueryClient()]
		await Promise.all([here, there].flatMap((client) => [1, 2].map((id) => client.fetchQuery(veteranQuery(id)))))
		expect(asked).toEqual(["/trained-umas/details?ids=1,2"])
	})

	it("retries a failed batch once, as one request again", async () => {
		const ids = range(12)
		held = new Set(ids)
		failures = 1
		const client = makeQueryClient()
		// A 5xx gets one retry (queryClient.ts), about a second later, from each query's own timer.
		const records = await Promise.all(ids.map((id) => client.fetchQuery(veteranQuery(id))))
		expect(records).toHaveLength(12)
		// Two requests, not one and then twelve: the retries gathered into a batch again.
		expect(asked).toEqual([`/trained-umas/details?ids=${ids.join(",")}`, `/trained-umas/details?ids=${ids.join(",")}`])
	})
})
