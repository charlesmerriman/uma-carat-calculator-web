import { describe, expect, it } from "vitest"
import { isGachaHistory, pullBodies, pullIdsOf, readGachaHistory, sortDraws, tallyDraws, type SentDraw } from "../utils/gameImport/umadumpGacha"
import type { CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"
import type { GameGacha } from "../types/pullRecord"

/**
 * umadump's gacha history: which cards go with which draw, what is refused
 * whole, and what is kept to send. Every file here is made up.
 */

interface Draw { id?: number; gacha?: number; type?: number; at: string; cards: number[]; draw_type?: number; cost_id?: number; cost?: number }

/** A file as umadump writes one: draws newest first within a card type, cards oldest first across both. `draws` oldest first. */
function file(draws: Draw[]) {
	const exec = ({ id = 0, gacha = 30100, type = 1, at, cards, draw_type = 1, cost_id = 0, cost = 150 * cards.length }: Draw) => ({
		exec_history_id: id, gacha_id: gacha, gacha_card_type: type, draw_type, draw_num: cards.length, cost_id, cost_count: cost, create_time: `2026-12-10 ${at}`,
	})
	return {
		gacha_exec_history_array: [1, 2].flatMap((type) => draws.filter((draw) => (draw.type ?? 1) === type).map(exec).reverse()),
		gacha_reward_history_array: draws.flatMap(({ id = 0, type = 1, cards }) =>
			cards.map((card_id, at) => ({ exec_history_id: id, disp_order: at + 1, card_id, card_type: type, new_flag: 0, piece_num: 0 }))
		),
	}
}
const read = (json: unknown) => {
	const result = readGachaHistory(json)
	if (!result.ok) throw new Error(result.error)
	return result
}
const BROKEN = { ok: false, error: "it was cut short or edited, so none of it was read." }

describe("which cards came from which draw", () => {
	it("goes by the game's id where there is one, and by order where there is none", () => {
		const { draws, leftOut } = read(file([
			{ id: 77, at: "10:00:00", cards: [100101, 100201] },
			{ at: "11:00:00", cards: [100301] },
			{ at: "12:00:00", type: 2, gacha: 30101, cards: [30001, 30002] },
			{ id: 78, at: "12:30:00", cards: [100401] },
			{ at: "13:00:00", cards: [100501, 100601] },
		]))
		expect(leftOut).toBe(0)
		expect(draws.map(({ gacha, cards }) => [gacha, cards])).toEqual([
			[30100, [100101, 100201]], [30100, [100301]], [30101, [30001, 30002]], [30100, [100401]], [30100, [100501, 100601]],
		])
		expect(draws[0].time).toBe(Date.UTC(2026, 11, 10, 10) / 1000)
	})

	it("tells an uma draw from a support draw of the same second by the cards", () => {
		for (const type of [1, 2]) {
			const first = { at: "10:00:00", type, cards: type === 1 ? [100101] : [30001] }
			const second = { at: "10:00:00", type: 3 - type, cards: type === 1 ? [30001] : [100101] }
			expect(read(file([first, second])).draws.map(({ cards }) => cards)).toEqual([first.cards, second.cards])
		}
	})

	it("keeps two draws of one second and one banner in the order they were made", () => {
		expect(read(file([{ at: "10:00:00", cards: [100101] }, { at: "10:00:00", cards: [100201] }])).draws.map(({ cards }) => cards)).toEqual([[100101], [100201]])
	})
})

describe("how a draw was paid for", () => {
	it.each([
		["full price", { cost: 150 }, 0, 150],
		["the daily one", { draw_type: 2, cost: 50 }, 1, 50],
		["free", { cost: 0 }, 2, 0],
		["a ticket, which costs no carats", { cost_id: 110, cost: 1 }, 3, 0],
	])("knows %s", (_, how, kind, carats) => {
		expect(read(file([{ at: "10:00:00", cards: [100101], ...how }])).draws).toEqual([expect.objectContaining({ kind, carats })])
	})

	it("leaves out a kind nobody has seen and a draw with no date, and keeps the rest lined up", () => {
		const json = file([{ at: "10:00:00", cards: [100101], draw_type: 7 }, { at: "11:00:00", cards: [100201] }])
		expect(read(json)).toMatchObject({ leftOut: 1, draws: [{ cards: [100201] }] })
		const undated = file([{ id: 5, at: "10:00:00", cards: [100101] }])
		undated.gacha_exec_history_array[0].create_time = "0000-00-00 00:00:00"
		expect(read(undated)).toEqual({ ok: true, draws: [], leftOut: 1 })
	})

	it("drops the tutorial's pull without a word", () => {
		expect(read(file([{ gacha: 10001, at: "10:00:00", cards: [100101] }]))).toEqual({ ok: true, draws: [], leftOut: 0 })
	})
})

describe("a file that was cut short or edited", () => {
	const good = () => file([{ id: 9, at: "09:00:00", cards: [100101, 100201] }, { at: "10:00:00", cards: [100301, 100401] }])
	it.each<[string, (json: ReturnType<typeof good>) => void]>([
		["a card is missing", (json) => json.gacha_reward_history_array.pop()],
		["a card too many", (json) => json.gacha_reward_history_array.push({ ...json.gacha_reward_history_array[0], exec_history_id: 0 })],
		["cards of a draw that isn't there", (json) => json.gacha_reward_history_array.push({ ...json.gacha_reward_history_array[0], exec_history_id: 12 })],
		["a draw is missing", (json) => json.gacha_exec_history_array.pop()],
		["cards out of order", (json) => json.gacha_reward_history_array.reverse()],
		["a card of the other kind", (json) => (json.gacha_reward_history_array[3].card_type = 2)],
		["a count that isn't one", (json) => (json.gacha_exec_history_array[0].draw_num = -2)],
		["a count past any the game makes", (json) => (json.gacha_exec_history_array[0].draw_num = 1e9)],
		["a day that doesn't exist", (json) => (json.gacha_exec_history_array[0].create_time = "2026-02-31 10:00:00")],
		["markup for a date", (json) => (json.gacha_exec_history_array[0].create_time = "<img src=x>")],
		["a row that is no row", (json) => json.gacha_exec_history_array.push(null as never)],
	])("is refused whole: %s", (_, change) => {
		const json = good()
		expect(readGachaHistory(json).ok).toBe(true)
		change(json)
		expect(readGachaHistory(json)).toEqual(BROKEN)
	})

	it("is known by its shape", () => {
		expect(isGachaHistory(good())).toBe(true)
		expect([null, [], {}, { gacha_exec_history_array: [] }, "x"].some(isGachaHistory)).toBe(false)
	})
})

describe("what is kept and sent", () => {
	const known = pullIdsOf(
		{
			umas: [{ game_id: 100101, rarity: 3 }, { game_id: 100201, rarity: 2 }] as CatalogueUma[],
			support_cards: [{ game_id: 30001, rarity: 3 }] as CatalogueSupportCard[],
		},
		[{ id: 30100, kind: "normal" }, { id: 40100, kind: "ticket" }] as GameGacha[]
	)

	it("keeps ★3 umas, ★2 too from a guaranteed ticket, and counts what the site doesn't have", () => {
		const { draws } = read(file([
			{ at: "10:00:00", cards: [100101, 100201, 109901] },
			{ at: "11:00:00", gacha: 40100, cards: [100201], cost_id: 40, cost: 1 },
			{ at: "12:00:00", gacha: 99999, cards: [100101] },
		]))
		const { byBanner, unknownBanners, unknownCards } = sortDraws(draws, known)
		expect(unknownBanners).toBe(1)
		expect(unknownCards).toBe(1)
		expect([...byBanner].map(([gacha, sent]) => [gacha, sent.map((draw) => draw[4])])).toEqual([[30100, [[100101]]], [40100, [[100201]]]])
		expect(JSON.stringify([...byBanner])).not.toContain("109901")
	})

	it("adds a banner up as the API does", () => {
		const sent: SentDraw[] = [[1, 10, 0, 1500, [100101, 100101]], [2, 1, 1, 50, []], [3, 10, 2, 0, []], [4, 1, 3, 0, [100101]]]
		expect(tallyDraws(30100, sent)).toEqual({
			gacha: 30100, full_price_pulls: 10, daily_pulls: 1, free_pulls: 10, ticket_pulls: 1, carats: 1550, cards: [{ card: 100101, pulled: 3, exchanged: 0 }],
		})
	})

	it("sends a long history in parts, a banner never split", () => {
		const many = (draws: number): SentDraw[] => Array.from({ length: draws }, (_, at) => [at, 1, 0, 150, []])
		const bodies = pullBodies(new Map([[1, many(1_900)], [2, many(1_900)], [3, many(1_900)]]), new Set([3])).map((body) => JSON.parse(body))
		expect(bodies.map(({ banners }) => banners.map((banner: { gacha: number }) => banner.gacha))).toEqual([[1, 2], [3]])
		expect(bodies[1].banners[0].use_file).toBe(true)
	})
})
