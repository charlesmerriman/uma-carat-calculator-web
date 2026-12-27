/**
 * The Pulls tab's rows and sums (components/collection/pulls/), as pure
 * functions: one list out of the game's banners, the campaigns' selectors and
 * the player's records, and what those records add up to.
 *
 * Cards are the GAME's ids throughout, on a record and in a banner's
 * `featured`. An uma's has six digits and a support card's five, so one map
 * holds both and an id alone says which it is.
 *
 * Carats use each banner's own prices from the API, never a 150 written here;
 * a record from umadump has what the game charged instead.
 */

import type { AnniversaryEvent } from "../types/anniversary"
import type { CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"
import type { GameGacha, PullCounts, PulledCard, PullRecord, PullRecordContent, PullTarget } from "../types/pullRecord"
import { collectionCardRelease, earliestRelease, type CardReleases } from "./cardRelease"
import { formatMonthName, parseApiDate } from "./dateFormat"
import { siteBannerKey } from "./pullRecordLink"

/** The API's ceilings (models/pull_record.py). */
export const PULL_COUNT_MAX = 9999
export const PULL_CARDS_MAX = 60
export const CARD_COPIES_MAX = 999
/** A paid banner sells one ten-pull and no more. */
export const PAID_PULLS = 10

export const TOP_RARITY = 3
/** The guaranteed ticket scouts give ★2 umas and SR cards too, so those are kept there. */
const TICKET_RARITY = 2
export const lowestKept = (kind: PullBanner["kind"]) => (kind === "ticket" ? TICKET_RARITY : TOP_RARITY)
/** Uma ids start here; support card ids are all below it. */
const FIRST_UMA_GAME_ID = 100_000

/** One row: a banner, or a selector a campaign gave. */
export interface PullBanner {
	/** "gacha-30150" / "product-12": the row's React key and the open rows' key. */
	key: string
	/** The site's banner for it, as a planner row's link names it; null for none. */
	siteKey: string | null
	target: PullTarget
	kind: GameGacha["kind"] | "selector"
	cardType: GameGacha["card_type"]
	name: string
	/** The campaign a selector came with; "" on a banner. */
	campaign: string
	startsAt: string | null
	endsAt: string | null
	pullCost: number
	dailyCost: number
	/** Game ids, for the row's art and the first cards offered. */
	featured: number[]
}

export type PullFilter = "all" | "recorded" | "umas" | "cards" | "paid" | "tickets" | "selectors"

export const targetKey = (target: PullTarget) => `${target.kind}-${target.id}`
export const recordKey = (record: PullRecord) =>
	record.gacha !== null ? targetKey({ kind: "gacha", id: record.gacha }) : targetKey({ kind: "product", id: record.product ?? 0 })

export const isUmaId = (gameId: number) => gameId >= FIRST_UMA_GAME_ID

const instant = (iso: string | null | undefined): number | null => {
	const time = iso ? parseApiDate(iso)?.getTime() : undefined
	return time === undefined || Number.isNaN(time) ? null : time
}

/** The site's own banner for a game banner: its name, and its cards for when the game names none. */
export interface SiteBanner {
	name: string
	cards: number[]
}

/**
 * Every row, newest first; the ones with no start date (the game's list gives
 * twelve a date from before launch) last.
 *
 * A record whose banner or selector is on neither list (an editor moved a
 * banner's date, or a product is no longer a selector) still gets a row: what
 * a player typed never vanishes because of an edit to something else.
 */
export function pullBanners({ gachas, campaigns, records, siteUmas, siteCards, now }: {
	gachas: readonly GameGacha[]
	campaigns: readonly AnniversaryEvent[]
	records: readonly PullRecord[]
	/** The site's banners by their id, uma and support apart. */
	siteUmas: ReadonlyMap<number, SiteBanner>
	siteCards: ReadonlyMap<number, SiteBanner>
	now: number
}): PullBanner[] {
	const rows: PullBanner[] = gachas.map((gacha) => {
		const site = gacha.banner_uma !== null ? siteUmas.get(gacha.banner_uma) : gacha.banner_support !== null ? siteCards.get(gacha.banner_support) : undefined
		const target: PullTarget = { kind: "gacha", id: gacha.id }
		return {
			key: targetKey(target),
			siteKey: gacha.banner_uma !== null ? siteBannerKey("uma", gacha.banner_uma) : gacha.banner_support !== null ? siteBannerKey("support", gacha.banner_support) : null,
			target,
			kind: gacha.kind,
			cardType: gacha.card_type,
			name: site?.name || gacha.title,
			campaign: "",
			startsAt: gacha.starts_at,
			endsAt: gacha.ends_at,
			pullCost: gacha.pull_cost,
			dailyCost: gacha.daily_cost,
			featured: gacha.featured.length ? gacha.featured : (site?.cards ?? []),
		}
	})
	const recorded = new Set(records.map(recordKey))
	for (const campaign of campaigns) {
		for (const product of campaign.products) {
			const target: PullTarget = { kind: "product", id: product.id }
			const opens = product.opens_at ?? campaign.main_start_date ?? campaign.start_date
			const opensAt = instant(opens)
			const isOpen = product.product_type !== "carat_pack" && opensAt !== null && opensAt <= now
			if (!isOpen && !recorded.has(targetKey(target))) continue
			rows.push({
				key: targetKey(target),
				siteKey: null,
				target,
				kind: "selector",
				cardType: product.product_type === "uma_selector" ? "uma" : "support",
				name: product.name,
				campaign: campaign.name,
				startsAt: opens,
				endsAt: campaign.end_date,
				pullCost: 0,
				dailyCost: 0,
				featured: [],
			})
		}
	}
	const listed = new Set(rows.map((row) => row.key))
	for (const record of records) {
		const key = recordKey(record)
		if (listed.has(key)) continue
		const target: PullTarget = record.gacha !== null ? { kind: "gacha", id: record.gacha } : { kind: "product", id: record.product ?? 0 }
		rows.push({
			key,
			siteKey: null,
			target,
			kind: record.gacha !== null ? "other" : "selector",
			cardType: record.cards.some((each) => isUmaId(each.card)) ? "uma" : "support",
			name: record.gacha !== null ? `Banner ${target.id}` : "Selector",
			campaign: "",
			startsAt: null,
			endsAt: null,
			pullCost: 0,
			dailyCost: 0,
			featured: [],
		})
	}
	const start = (row: PullBanner) => instant(row.startsAt) ?? -Infinity
	// By target id on a shared start: the game's ids go up with time.
	return rows.sort((a, b) => (start(a) === start(b) ? b.target.id - a.target.id : start(b) - start(a)))
}

/** The rows under their month's heading, in the order given. */
export function byMonth(rows: readonly PullBanner[]): Array<{ month: string; rows: PullBanner[] }> {
	const groups: Array<{ month: string; rows: PullBanner[] }> = []
	for (const row of rows) {
		const month = formatMonthName(row.startsAt) || "No date"
		const last = groups.at(-1)
		if (last?.month === month) last.rows.push(row)
		else groups.push({ month, rows: [row] })
	}
	return groups
}

export function matchesFilter(row: PullBanner, filter: PullFilter, recorded: boolean): boolean {
	if (filter === "recorded") return recorded
	if (filter === "umas") return row.cardType === "uma"
	if (filter === "cards") return row.cardType === "support"
	if (filter === "paid") return row.kind === "paid_once"
	if (filter === "tickets") return row.kind === "ticket"
	if (filter === "selectors") return row.kind === "selector"
	return true
}

/** Whether a record has cards to show, which is what makes a banner's tile a large one. */
export const gaveCards = (record: PullRecord | undefined) => record !== undefined && record.cards.length > 0

export const totalPulls = (counts: PullCounts) =>
	counts.full_price_pulls + counts.daily_pulls + counts.free_pulls + counts.ticket_pulls

/** Free pulls and tickets cost none. */
export const caratsSpent = (counts: PullCounts, prices: Pick<PullBanner, "pullCost" | "dailyCost">) =>
	counts.full_price_pulls * prices.pullCost + counts.daily_pulls * prices.dailyCost

/** A saved record's: what the game charged where a file says so, else by the banner's prices. */
export const recordCarats = (record: PullRecord, prices: Pick<PullBanner, "pullCost" | "dailyCost">) => record.carats ?? caratsSpent(record, prices)

/** The banners' records the player typed: no file touches one unless they say so. */
export const typedRecords = (records: readonly PullRecord[]) => records.filter((record) => record.gacha !== null && record.source !== "file")

export interface PullTotals {
	pulls: number
	carats: number
	/** Copies, however they came: pulled, exchanged or picked with a selector. */
	threeStars: number
	ssrs: number
}

/** `rarityOf` answers undefined for a card the catalogue doesn't have, which counts as the top one: all but the ticket banners' are. */
export function pullTotals(
	records: readonly PullRecord[],
	rows: readonly PullBanner[],
	rarityOf: (gameId: number) => number | null | undefined
): PullTotals {
	const byKey = new Map(rows.map((row) => [row.key, row]))
	const totals: PullTotals = { pulls: 0, carats: 0, threeStars: 0, ssrs: 0 }
	for (const record of records) {
		totals.pulls += totalPulls(record)
		const row = byKey.get(recordKey(record))
		if (row) totals.carats += recordCarats(record, row)
		for (const { card, pulled, exchanged } of record.cards) {
			if ((rarityOf(card) ?? TOP_RARITY) < TOP_RARITY) continue
			totals[isUmaId(card) ? "threeStars" : "ssrs"] += pulled + exchanged
		}
	}
	return totals
}

const EMPTY_RECORD: PullRecordContent = { full_price_pulls: 0, daily_pulls: 0, free_pulls: 0, ticket_pulls: 0, cards: [] }

/** What the form starts from: the record as saved, or nothing yet. */
export function draftOf(record: PullRecord | undefined): PullRecordContent {
	const { full_price_pulls, daily_pulls, free_pulls, ticket_pulls, cards } = record ?? EMPTY_RECORD
	return { full_price_pulls, daily_pulls, free_pulls, ticket_pulls, cards }
}

export function sameContent(a: PullRecordContent, b: PullRecordContent): boolean {
	return JSON.stringify(draftOf(a as PullRecord)) === JSON.stringify(draftOf(b as PullRecord))
}

export const sameCounts = (a: PullCounts, b: PullCounts): boolean =>
	a.full_price_pulls === b.full_price_pulls && a.daily_pulls === b.daily_pulls && a.free_pulls === b.free_pulls && a.ticket_pulls === b.ticket_pulls

/**
 * One count changed. `held` is a total that came from the planner ("Pulled so
 * far"), which starts out as all full price. Saying how some of those pulls
 * were paid moves them out of it, or they would be counted twice:
 *
 *   40 full price, then 4 daily  ->  36 full price + 4 daily, still 40
 *
 * Null once the player types the full price themselves: the total is theirs then.
 */
export function withCount(content: PullRecordContent, held: number | null, key: keyof PullCounts, value: number): PullRecordContent {
	const next = { ...content, [key]: value }
	if (held === null || key === "full_price_pulls") return next
	return { ...next, full_price_pulls: Math.max(0, held - next.daily_pulls - next.free_pulls - next.ticket_pulls) }
}

/**
 * One card's copies changed. A card with none left is taken out, and one not
 * held yet joins at the end, so the list never reorders under a finger.
 */
export function withCard(cards: readonly PulledCard[], card: number, change: Partial<Omit<PulledCard, "card">>): PulledCard[] {
	const held = cards.find((each) => each.card === card)
	const next = { card, pulled: 0, exchanged: 0, ...held, ...change }
	if (next.pulled + next.exchanged === 0) return cards.filter((each) => each.card !== card)
	return held ? cards.map((each) => (each.card === card ? next : each)) : [...cards, next]
}

/** An uma or a support card as this page draws it. */
export type PullCard =
	| { kind: "uma"; gameId: number; name: string; rarity: number | null; uma: CatalogueUma }
	| { kind: "card"; gameId: number; name: string; rarity: number | null; card: CatalogueSupportCard }

/** The catalogue by game id: the ids records and banners use. A row with none can't be recorded. */
export function pullCards(umas: readonly CatalogueUma[], cards: readonly CatalogueSupportCard[]): Map<number, PullCard> {
	const byId = new Map<number, PullCard>()
	for (const uma of umas) {
		if (uma.game_id) byId.set(uma.game_id, { kind: "uma", gameId: uma.game_id, name: uma.name, rarity: uma.rarity, uma })
	}
	for (const card of cards) {
		if (card.game_id && !card.placeholder) byId.set(card.game_id, { kind: "card", gameId: card.game_id, name: card.name, rarity: card.rarity, card })
	}
	return byId
}

/**
 * What a row's search offers: the banner's own kind, ★3 or SSR (★2 and SR too
 * on a ticket banner), out on Global by the day the banner ended, and never one
 * only events or the story give away: no banner can hold it. A card the site has
 * no date for is offered: the player holds it, so it was out.
 *
 * A selector is searched the same way, not by the planner's eligibility rule
 * (utils/selectorTickets.ts): that one refuses a card whose Japanese date is
 * unknown, and this is a record of what was picked, not advice on what can be.
 */
export function cardsOutBy(cards: Iterable<PullCard>, row: Pick<PullBanner, "kind" | "cardType" | "endsAt">, releases: CardReleases): PullCard[] {
	const lowest = lowestKept(row.kind)
	const end = instant(row.endsAt) ?? Infinity
	const launch = earliestRelease(releases.umas)
	return [...cards].filter((each) => {
		if ((each.kind === "uma") !== (row.cardType === "uma")) return false
		if ((each.rarity ?? TOP_RARITY) < lowest) return false
		const { on_global: onGlobal, in_gacha: inGacha } = each.kind === "uma" ? each.uma : each.card
		if (onGlobal === false || inGacha === false) return false
		const released = each.kind === "uma" ? (releases.umas.get(each.uma.id) ?? launch) : collectionCardRelease(each.card, releases.supports)
		return released === undefined || released <= end
	})
}
