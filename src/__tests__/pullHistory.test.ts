import { describe, expect, it } from "vitest"
import type { AnniversaryEvent } from "../types/anniversary"
import type { CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"
import type { GameGacha, PullRecord } from "../types/pullRecord"
import { pullsCsv } from "../utils/pullCsv"
import {
	byMonth,
	caratsSpent,
	cardsOutBy,
	matchesFilter,
	pullBanners,
	pullCards,
	pullTotals,
	sameContent,
	draftOf,
	totalPulls,
	withCard,
	withCount,
} from "../utils/pullHistory"

/** The Pulls tab's rows and sums. Every banner, card and record here is made up. */

const gacha = (id: number, extra: Partial<GameGacha> = {}): GameGacha => ({
	id, kind: "rate_up", card_type: "support", title: `Scout ${id}`, starts_at: "2026-05-10T22:00:00Z", ends_at: "2026-05-20T21:59:59Z",
	once_only: false, pull_cost: 150, daily_cost: 50, featured: [], banner_uma: null, banner_support: null, ...extra,
})
const record = (extra: Partial<PullRecord>): PullRecord => ({
	gacha: null, product: null, full_price_pulls: 0, daily_pulls: 0, free_pulls: 0, ticket_pulls: 0, cards: [], source: "hand", carats: null, updated_at: "2026-06-01T00:00:00Z", ...extra,
})
const campaign = (opens: string, products: Array<{ id: number; type: string }>) =>
	({
		id: 1, name: "1st Anniversary", start_date: opens, main_start_date: opens, end_date: "2026-06-30T00:00:00Z",
		products: products.map(({ id, type }) => ({ id, product_type: type, name: `Product ${id}`, opens_at: opens })),
	}) as unknown as AnniversaryEvent
const rowsOf = (over: Partial<Parameters<typeof pullBanners>[0]>) =>
	pullBanners({ gachas: [], campaigns: [], records: [], siteUmas: new Map(), siteCards: new Map(), now: Date.parse("2026-06-15T00:00:00Z"), ...over })

describe("the downloaded file", () => {
	const cards = pullCards([{ game_id: 100101, name: "Uma ★", rarity: 3 }] as CatalogueUma[], [{ game_id: 30001, name: "Card", title: "[One, two]", rarity: 3 }] as CatalogueSupportCard[])
	const lines = (records: PullRecord[], gachas: GameGacha[]) => pullsCsv(rowsOf({ gachas, records }), records, cards).split("\r\n")

	it("has one line a record, with a comma and a quote in a name kept in their cell", () => {
		const [head, line, ...rest] = lines(
			[record({ gacha: 2, full_price_pulls: 60, daily_pulls: 4, cards: [{ card: 30001, pulled: 2, exchanged: 0 }, { card: 100101, pulled: 0, exchanged: 1 }] })],
			[gacha(1), gacha(2, { title: 'The "best", twice' })]
		)
		expect(head).toBe("\uFEFFBanner,Campaign,Type,Starts,Ends,Full price,Daily,Free,Tickets,Pulls,Carats,Got,Exchanged,From")
		expect(line).toMatch(/^"The ""best"", twice",,Support card,2026\/5\/\d+,2026\/5\/\d+,60,4,0,0,64,9200,"Card \[One, two\] x2",Uma ★,Typed$/)
		expect(rest).toEqual([""])
	})

	it("uses umadump's carats, and never lets a name run as a formula", () => {
		const [, line] = lines([record({ gacha: 1, full_price_pulls: 10, source: "file", carats: 900 })], [gacha(1, { title: "=HYPERLINK(1)" })])
		expect(line).toMatch(/^'=HYPERLINK\(1\),.*,900,,,umadump$/)
	})
})

describe("what was spent", () => {
	const counts = { full_price_pulls: 60, daily_pulls: 4, free_pulls: 10, ticket_pulls: 20 }

	it("counts every pull, and carats only for the paid ones, at the banner's own prices", () => {
		expect(totalPulls(counts)).toBe(94)
		// 60 x 150 + 4 x 50
		expect(caratsSpent(counts, { pullCost: 150, dailyCost: 50 })).toBe(9200)
		expect(caratsSpent(counts, { pullCost: 200, dailyCost: 0 })).toBe(12000)
	})

	it("adds up every record: ★3 and SSR apart, exchanges in, a ticket scout's ★2 left out", () => {
		const records = [
			record({ gacha: 1, ...counts, cards: [{ card: 30900, pulled: 2, exchanged: 1 }] }),
			record({ gacha: 2, ticket_pulls: 1, cards: [{ card: 190101, pulled: 1, exchanged: 0 }, { card: 190201, pulled: 1, exchanged: 0 }] }),
			record({ product: 12, cards: [{ card: 30901, pulled: 1, exchanged: 0 }] }),
		]
		const rows = rowsOf({ gachas: [gacha(1), gacha(2, { kind: "ticket", card_type: "uma", pull_cost: 0, daily_cost: 0 })], records })
		const rarity = new Map([[30900, 3], [190101, 3], [190201, 2]])
		// 30901 isn't in the catalogue: an SSR, since nothing less is kept outside a ticket scout.
		expect(pullTotals(records, rows, (id) => rarity.get(id))).toEqual({ pulls: 95, carats: 9200, threeStars: 1, ssrs: 4 })
	})

	it("counts what the game charged where umadump's file says so", () => {
		const rows = rowsOf({ gachas: [gacha(1)] })
		const records = [record({ gacha: 1, full_price_pulls: 10, source: "file", carats: 900 })]
		expect(pullTotals(records, rows, () => 3).carats).toBe(900)
	})
})

describe("a total from the planner", () => {
	const forty = { full_price_pulls: 40, daily_pulls: 0, free_pulls: 0, ticket_pulls: 0, cards: [] }

	it("moves pulls out of full price as the player says how they were paid, never adding to it", () => {
		const daily = withCount(forty, 40, "daily_pulls", 4)
		expect(daily).toMatchObject({ full_price_pulls: 36, daily_pulls: 4 })
		const tickets = withCount(daily, 40, "ticket_pulls", 10)
		expect(tickets).toMatchObject({ full_price_pulls: 26, daily_pulls: 4, ticket_pulls: 10 })
		expect(totalPulls(tickets)).toBe(40)
		// Correcting one down gives the pulls back; past the total, the total grows.
		expect(withCount(tickets, 40, "ticket_pulls", 0).full_price_pulls).toBe(36)
		expect(withCount(tickets, 40, "ticket_pulls", 50).full_price_pulls).toBe(0)
	})

	it("leaves the other counts alone with no total held, or when full price itself is typed", () => {
		expect(withCount(forty, null, "daily_pulls", 4).full_price_pulls).toBe(40)
		expect(withCount({ ...forty, daily_pulls: 4 }, 40, "full_price_pulls", 60)).toMatchObject({ full_price_pulls: 60, daily_pulls: 4 })
	})
})

describe("the rows", () => {
	it("lists banners and started selectors newest first, with the undated ones last", () => {
		const rows = rowsOf({
			gachas: [gacha(20001, { kind: "ticket", starts_at: null, ends_at: null }), gacha(30010), gacha(30020, { starts_at: "2026-06-01T22:00:00Z" })],
			campaigns: [campaign("2026-05-25T22:00:00Z", [{ id: 5, type: "uma_selector" }, { id: 6, type: "carat_pack" }]), campaign("2026-09-01T00:00:00Z", [{ id: 7, type: "support_selector" }])],
		})
		expect(rows.map((row) => row.key)).toEqual(["gacha-30020", "product-5", "gacha-30010", "gacha-20001"])
		expect(byMonth(rows).map((group) => [group.month, group.rows.length])).toEqual([["June 2026", 1], ["May 2026", 2], ["No date", 1]])
	})

	it("takes the site banner's name, and its cards only when the game names none", () => {
		const siteCards = new Map([[7, { name: "Yaeno Muteki", cards: [30055] }]])
		const [named] = rowsOf({ gachas: [gacha(1, { banner_support: 7, featured: [30008] })], siteCards })
		expect(named).toMatchObject({ name: "Yaeno Muteki", featured: [30008] })
		const [whole] = rowsOf({ gachas: [gacha(1, { banner_support: 7 })], siteCards })
		expect(whole.featured).toEqual([30055])
		// The uma banner with the same id is another banner.
		expect(rowsOf({ gachas: [gacha(1, { banner_uma: 7 })], siteCards })[0].name).toBe("Scout 1")
	})

	it("keeps a row for a record whose banner or selector is no longer listed", () => {
		const records = [record({ gacha: 777, cards: [{ card: 190101, pulled: 1, exchanged: 0 }] }), record({ product: 9 }), record({ product: 7 })]
		const rows = rowsOf({ records, campaigns: [campaign("2026-09-01T00:00:00Z", [{ id: 7, type: "support_selector" }])] })
		expect(rows.map((row) => [row.key, row.cardType])).toEqual([["product-7", "support"], ["gacha-777", "uma"], ["product-9", "support"]])
		expect(rows[1].name).toBe("Banner 777")
	})

	it("filters by kind of card, kind of banner and whether it is recorded", () => {
		const [paid] = rowsOf({ gachas: [gacha(50001, { kind: "paid_once", card_type: "uma" })] })
		const passes = (["all", "recorded", "umas", "cards", "paid", "tickets", "selectors"] as const).filter((filter) => matchesFilter(paid, filter, false))
		expect(passes).toEqual(["all", "umas", "paid"])
		expect(matchesFilter(paid, "recorded", true)).toBe(true)
	})
})

describe("the cards of a record", () => {
	it("changes one card's copies, adds a new one last and drops one with none left", () => {
		const one = withCard([], 30900, { pulled: 1 })
		const two = withCard(withCard(one, 30901, { pulled: 1 }), 30900, { exchanged: 2 })
		expect(two).toEqual([{ card: 30900, pulled: 1, exchanged: 2 }, { card: 30901, pulled: 1, exchanged: 0 }])
		expect(withCard(two, 30901, { pulled: 0 })).toEqual([two[0]])
		expect(withCard(two, 30900, { pulled: 0 })[0]).toEqual({ card: 30900, pulled: 0, exchanged: 2 })
	})

	it("knows an untouched form from an edited one", () => {
		const saved = record({ gacha: 1, full_price_pulls: 10 })
		expect(sameContent(saved, draftOf(saved))).toBe(true)
		expect(sameContent(saved, { ...draftOf(saved), free_pulls: 1 })).toBe(false)
	})

	const uma = (id: number, gameId: number | null, rarity: number, extra = {}) => ({ id, name: `Uma ${id}`, game_id: gameId, rarity, on_global: true, ...extra }) as CatalogueUma
	const card = (id: number, gameId: number, rarity: number, extra = {}) =>
		({ id, name: `Card ${id}`, game_id: gameId, rarity, title: "", on_global: true, ...extra }) as CatalogueSupportCard

	it("offers what was out by the banner's end, ★2 and SR only on a ticket scout", () => {
		const cards = pullCards(
			[uma(1, 190101, 3), uma(2, 190201, 2), uma(3, 190301, 3), uma(4, 190401, 3), uma(5, 190501, 3, { on_global: false }), uma(6, null, 3)],
			[card(1, 30900, 3), card(2, 30901, 3, { released_at: "2026-08-01T00:00:00Z" }), card(3, 30902, 3, { placeholder: true }), card(4, 30903, 3)]
		)
		// Uma 1 at launch, uma 3 after the banner; uma 4 is on no banner, so a launch one.
		const releases = { umas: new Map([[1, Date.parse("2025-06-26T00:00:00Z")], [3, Date.parse("2026-07-01T00:00:00Z")]]), supports: new Map([[1, Date.parse("2026-01-01T00:00:00Z")]]) }
		const offered = (row: Partial<Parameters<typeof cardsOutBy>[1]>) =>
			cardsOutBy(cards.values(), { kind: "rate_up", cardType: "uma", endsAt: "2026-05-20T00:00:00Z", ...row }, releases).map((each) => each.gameId)
		expect(offered({})).toEqual([190101, 190401])
		expect(offered({ kind: "ticket" })).toEqual([190101, 190201, 190401])
		expect(offered({ endsAt: null })).toEqual([190101, 190301, 190401])
		// Card 4 has no date the site knows: offered, since the player says they hold it.
		expect(offered({ cardType: "support" })).toEqual([30900, 30903])
	})

	it("never offers one only events give away, on any banner", () => {
		const cards = pullCards(
			[uma(1, 190101, 3, { in_gacha: true }), uma(2, 190201, 3, { in_gacha: false })],
			[card(1, 30900, 3, { in_gacha: true }), card(2, 30901, 3, { in_gacha: false }), card(3, 20901, 2, { in_gacha: false })]
		)
		const offered = (kind: "rate_up" | "ticket" | "selector", cardType: "uma" | "support") =>
			cardsOutBy(cards.values(), { kind, cardType, endsAt: null }, { umas: new Map(), supports: new Map() }).map((each) => each.gameId)
		for (const kind of ["rate_up", "ticket", "selector"] as const) {
			expect(offered(kind, "support")).toEqual([30900])
			expect(offered(kind, "uma")).toEqual([190101])
		}
		// One saved before the rule still has its name and art.
		expect(cards.get(30901)?.name).toBe("Card 2")
	})
})
