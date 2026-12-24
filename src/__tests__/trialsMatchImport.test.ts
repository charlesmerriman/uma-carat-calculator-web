import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import fixture from "./fixtures/teamTrialsMatch.json"
import { RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import { makeQueryClient } from "../services/queryClient"
import { teamTrialsKeys } from "../services/teamTrialsQueries"
import { fillLineupFromMatch } from "../services/trialsMatchImport"
import { trialsMatchMemory } from "../services/trialsMatchStore"
import type { TrialsLineupsPayload, TrialsRaces } from "../types/teamTrials"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"

/**
 * The Collection's import with a match file among its files: the Current
 * lineup is set from the match, the page's cache follows, and the device
 * remembers what was replaced (the board's Undo). The catalogue is made up to
 * fit the owner's match, as in teamTrialsReview.test.ts.
 */

const OWN = fixture.race_start_params_array.flatMap((start) =>
	start.race_horse_data_array.filter((horse) => horse.team_id === 1).sort((a, b) => a.team_member_id - b.team_member_id)
)
const UMAS = OWN.map((horse, at) => makeUma(at + 1, { game_id: horse.card_id }))
const VETERANS = OWN.map((horse, at) => makeVeteran(at + 1, at + 1, { import_key: horse.trained_chara_id }))
const PLAYED = new Date(2026, 11, 11, 1, 35, 7).getTime()

const before: TrialsRaces = { ...emptyRaces(), long: [newSlot(1, "pace", 1), null, null] }
let puts: TrialsRaces[] = []
/** The game account the Collection's veterans came from: the match's own side says 1 unless a test says otherwise. */
let account = OWN[0].viewer_id
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

beforeEach(() => {
	puts = []
	account = OWN[0].viewer_id
	vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		if (path.endsWith("/team-trials/rules")) return json(RULES)
		if (path.endsWith("/team-trials/lineups")) {
			return json({ current: { kind: "current", updated_at: "", races: before }, goal: null } satisfies TrialsLineupsPayload)
		}
		if (path.endsWith("/team-trials/lineups/current") && init?.method === "PUT") {
			const races = (JSON.parse(String(init.body)) as { races: TrialsRaces }).races
			puts.push(races)
			return json({ kind: "current", updated_at: "2026-12-14T00:00:00Z", races })
		}
		if (path.endsWith("/trained-umas")) return json(VETERANS)
		if (path.endsWith("/trained-umas/1")) return json({ ...VETERANS[0], game_data: { viewer_id: account } })
		return json({ error: "Not found" }, 404)
	}))
})
afterEach(() => vi.unstubAllGlobals())

describe("a match file in the Collection's import", () => {
	it("sets the Current lineup, updates the page's cache and remembers what it replaced", async () => {
		const client = makeQueryClient()
		const result = await fillLineupFromMatch({ client, owner: "user_import", file: { name: "TT.json", playedAt: PLAYED, json: fixture }, umas: UMAS, veterans: VETERANS })
		expect(result).toEqual({ ok: true, playedAt: PLAYED, plans: 0 })

		expect(puts).toHaveLength(1)
		expect(Object.values(puts[0]).flat().filter(Boolean)).toHaveLength(15)
		// The Team Trials page opens on what was saved, and keeps the Goal it had.
		const cached = client.getQueryData<TrialsLineupsPayload>(teamTrialsKeys.lineups)
		expect(cached?.current?.races.medium[0]).toMatchObject({ uma: 1, style: "front", trained_uma: 1 })
		expect(cached?.goal).toBeNull()

		const memory = trialsMatchMemory("user_import")
		expect(memory.match?.total).toBe(905945)
		expect(memory.filled?.playedAt).toBe(PLAYED)
		expect(memory.filled?.previous.long[0]).toMatchObject({ uma: 1, style: "pace", trained_uma: 1 })
		expect(memory.filled?.result).toEqual(cached?.current?.races)
		// Another account on this browser sees none of it.
		expect(trialsMatchMemory("someone_else")).toEqual({ owner: "someone_else", match: null, filled: null, logged: [] })
	})

	it("changes nothing for a match that is not the player's", async () => {
		const client = makeQueryClient()
		const result = await fillLineupFromMatch({
			client, owner: "user_other", file: { name: "TT.json", playedAt: PLAYED, json: fixture }, umas: UMAS, veterans: [makeVeteran(900, 1, { import_key: 900 })],
		})
		expect(result.ok).toBe(false)
		expect(puts).toHaveLength(0)
		expect(trialsMatchMemory("user_other").match).toBeNull()
	})

	it("changes nothing for a match of the player's other game account", async () => {
		account = OWN[0].viewer_id + 1000
		const result = await fillLineupFromMatch({ client: makeQueryClient(), owner: "user_two", file: { name: "TT.json", playedAt: PLAYED, json: fixture }, umas: UMAS, veterans: VETERANS })
		expect(result).toMatchObject({ ok: false, otherAccount: true })
		expect(puts).toHaveLength(0)
	})
})
