/**
 * Free card events on the Timeline: the rows under a banner with each event's
 * free cards and umas. Four kinds (story events, main story chapters,
 * anniversary missions, special events), display only, never income.
 * notes/story-events-plan.md, notes/story-events-plan-2.md.
 */

import type { StoryEvent, StoryEventKind, StoryEventUma } from "../types"
import { formatDate, parseApiDate } from "./dateFormat"
import { nameMatches } from "./searchText"
import { nicknamesOf, outfitCharacter, type CharacterNicknameMap } from "./characterNicknames"

/**
 * The one place each kind's words live: the pill on the row, and the order the
 * rows stack in under one banner (story event first, as it was the only kind
 * before 2026-11-20). An unnamed event reads as its label. `filter` is the
 * kind's name in the Timeline's filter, which names all of them at once.
 */
export const STORY_EVENT_KINDS: Record<StoryEventKind, { label: string; filter: string; order: number }> = {
	story: { label: "Story event", filter: "Story events", order: 0 },
	main_story: { label: "Main story", filter: "Main story", order: 1 },
	anniversary: { label: "Anniversary missions", filter: "Anniversary missions", order: 2 },
	special: { label: "Special event", filter: "Special events", order: 3 },
}

/** The filter's name for Legend Race events, which the API sends in a list of their own. */
export const LEGEND_RACES_LABEL = "Legend Races"

/** Every free card comes in this many copies (3 roulette, 1 points, 1 story; our game-data expert). */
export const FREE_CARD_COPIES = 5

/**
 * An event's kind. An API older than the kinds (api #302) sent story events
 * only and no `kind`, so a missing one is a story event; an unknown one (a
 * kind added to the API before this client learns it) reads as one too, so
 * the row still draws.
 */
export function storyEventKind(event: Pick<StoryEvent, "kind">): StoryEventKind {
	return event.kind && event.kind in STORY_EVENT_KINDS ? (event.kind as StoryEventKind) : "story"
}

/** The pill's words for an event's kind: the API's label for a kind from its
 * Event kinds table, else the built-in kind's. */
export function storyEventLabel(event: Pick<StoryEvent, "kind" | "kind_label">): string {
	return event.kind_label || STORY_EVENT_KINDS[storyEventKind(event)].label
}

/** The kind's name in the Timeline's filter. An added kind reads as the admin wrote it, as on its pill. */
export function storyEventFilterLabel(event: Pick<StoryEvent, "kind" | "kind_label">): string {
	return event.kind_label || STORY_EVENT_KINDS[storyEventKind(event)].filter
}

/** What tells one kind from another: the added kind's own slug, else the built-in kind. */
export function storyEventKindKey(event: Pick<StoryEvent, "kind" | "kind_label">): string {
	return event.kind_label && event.kind ? event.kind : storyEventKind(event)
}

/** Where an event stacks under its banner: the four built-in kinds first, in
 * their order, then the newer kinds in the order the API gives them. */
export function storyEventOrder(event: Pick<StoryEvent, "kind" | "kind_label" | "kind_order">): number {
	if (event.kind_label) return Object.keys(STORY_EVENT_KINDS).length + (event.kind_order ?? 0)
	return STORY_EVENT_KINDS[storyEventKind(event)].order
}

/** The umas an event gives; [] from an API older than the kinds. */
export function storyEventUmas(event: Pick<StoryEvent, "umas">): StoryEventUma[] {
	return event.umas ?? []
}

/**
 * Events by the banner they run with. Under one banner the kinds stack in
 * STORY_EVENT_KINDS order; within a kind, the API's (date) order stays
 * (Array.prototype.sort is stable).
 */
export function storyEventsByBanner(events: StoryEvent[]): Map<number, StoryEvent[]> {
	const byBanner = new Map<number, StoryEvent[]>()
	for (const event of events) {
		byBanner.set(event.banner_timeline, [...(byBanner.get(event.banner_timeline) ?? []), event])
	}
	for (const list of byBanner.values()) {
		list.sort((a, b) => storyEventOrder(a) - storyEventOrder(b))
	}
	return byBanner
}

/** The name a player reads: the API's, else the kind's label. Never the Japanese title. */
export function storyEventName(event: Pick<StoryEvent, "name" | "kind" | "kind_label">): string {
	return event.name.trim() || storyEventLabel(event)
}

/**
 * The line under the name. A story event runs with its banner, so it gives no
 * dates (a tester, 2026-11-18: a claim date read as the start). A main story
 * chapter never closes. Anniversary missions and a special event end on their
 * own day, shown as a day: they end at 14:59:59 UTC, one second before the
 * daily reset (our game-data expert, 2026-11-20). Null when there is nothing to say (a
 * special event with no end date yet).
 *
 * `withoutBanner`: the event is on a card of its own (EventStripCard), with no
 * banner above it to give the days, so every kind gives its own.
 */
export function storyEventLine(
	event: Pick<StoryEvent, "kind" | "kind_label" | "start_date" | "end_date">,
	withoutBanner = false
): string | null {
	const ends = event.end_date ? `Ends ${formatDate(event.end_date)}.` : null
	// A newer kind (a login gift, a race mission) keeps dates of its own, which
	// need not match its banner's: say when it starts and ends.
	if (event.kind_label || withoutBanner) {
		const starts = event.start_date ? `Starts ${formatDate(event.start_date)}.` : null
		return [starts, ends].filter(Boolean).join(" ") || null
	}
	switch (storyEventKind(event)) {
		case "main_story":
			return "Added with this banner. Read it any time."
		case "anniversary":
			return ends ? `Missions and login bonus. ${ends}` : "Missions and login bonus."
		case "special":
			return ends
		default:
			return "Runs with this banner."
	}
}

const count = (amount: number, one: string, many: string) =>
	`${amount.toLocaleString("en-US")} ${amount === 1 ? one : many}`

/**
 * The amounts a rewards line reads. The tickets are optional so one race of a
 * Legend Race event, which pays none, is worded by the same function as the
 * story rows it sits among in the strip (LegendRaceEventRow).
 */
type RewardAmounts = Pick<StoryEvent, "carat_amount" | "ssr_shard_amount" | "sr_shard_amount"> &
	Partial<Pick<StoryEvent, "uma_ticket_amount" | "support_ticket_amount">>

/** The event's rewards as chip labels, the non-zero ones only, carats first. */
export function storyEventRewards(event: RewardAmounts): string[] {
	return [
		[event.carat_amount, "carat", "carats"],
		[event.uma_ticket_amount ?? 0, "uma ticket", "uma tickets"],
		[event.support_ticket_amount ?? 0, "support ticket", "support tickets"],
		[event.ssr_shard_amount, "SSR shard", "SSR shards"],
		[event.sr_shard_amount, "SR shard", "SR shards"],
	]
		.filter(([amount]) => (amount as number) > 0)
		.map(([amount, one, many]) => count(amount as number, one as string, many as string))
}

/** "SSR", "SR" or "R" from a card's rarity; SSR when the game gave none. */
export function rarityLabel(rarity: number | null): string {
	return rarity === 1 ? "R" : rarity === 2 ? "SR" : "SSR"
}

/** "3★" from an uma's rarity; 3★ when the game gave none, as for a card. */
export function starLabel(rarity: number | null): string {
	return `${rarity && rarity >= 1 && rarity <= 3 ? rarity : 3}★`
}

/**
 * Does a Timeline search match this event, by its name, a free card's or a
 * free uma's (or her nicknames)?
 */
export function storyEventMatchesSearch(event: StoryEvent, query: string, nicknames?: CharacterNicknameMap): boolean {
	return (
		nameMatches(query, storyEventName(event)) ||
		event.cards.some((card) => nameMatches(query, card.name)) ||
		storyEventUmas(event).some((uma) => nameMatches(query, uma.name, ...nicknamesOf(outfitCharacter(uma.game_id), nicknames)))
	)
}

/**
 * The earliest dated event that gives this uma, or undefined. How an uma on no
 * banner gets a release date: Special Week (Commander) and Rhein Kraft (Alt
 * Version) come from main story chapters (a tester, 2026-11-20: the
 * Encyclopedia's date sort showed neither a date).
 */
export function firstEventGivingUma<E extends Pick<StoryEvent, "start_date" | "umas">>(
	events: readonly E[],
	umaId: number
): E | undefined {
	return firstEventGiving(events, storyEventUmas, umaId)
}

/**
 * The earliest dated event that gives this support card, or undefined: an
 * event's free SSR is on no banner, so without this the card page fell back to
 * the game's own date, not the event's (a tester, 2026-12-05).
 */
export function firstEventGivingCard<E extends Pick<StoryEvent, "start_date" | "cards">>(
	events: readonly E[],
	cardId: number
): E | undefined {
	return firstEventGiving(events, (event) => event.cards, cardId)
}

/** The shared walk: the earliest event whose `listOf` holds `id`, skipping undated events. */
function firstEventGiving<E extends Pick<StoryEvent, "start_date">>(
	events: readonly E[],
	listOf: (event: E) => readonly { id: number }[],
	id: number
): E | undefined {
	let first: E | undefined
	let firstTime = Infinity
	for (const event of events) {
		if (!listOf(event).some((entry) => entry.id === id)) continue
		const time = event.start_date ? parseApiDate(event.start_date)?.getTime() : undefined
		if (time !== undefined && !Number.isNaN(time) && time < firstTime) {
			first = event
			firstTime = time
		}
	}
	return first
}
