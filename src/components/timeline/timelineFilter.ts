/**
 * The Timeline's filter as data: what can be ticked, what is ticked, and what
 * that leaves on the list. The menu that draws it is TimelineFilterMenu.tsx.
 *
 * TWO QUESTIONS, KEPT APART:
 *   - WHICH KINDS (`choices`): a checkbox per banner type, race event, scenarios,
 *     campaigns, and per event type (story events, login gifts and so on). Any
 *     number at once.
 *   - SHOW ONLY (`only`): recommended banners, banners with free pulls, banners
 *     with a paid banner beside them. A fact about a banner, true of any type of
 *     banner, so it cuts the list down to the banners that have it and nothing
 *     else, whatever is ticked above.
 *
 * ONLY WHAT DIFFERS FROM THE DEFAULT IS HELD. The default is the admin's: which
 * events the Timeline shows by itself is decided there, per kind and per event,
 * and the API sends the rest apart (`optional_story_event_data`). So a kind an
 * editor adds, or switches on, is right here without a list to keep in step,
 * and a stored filter can never pin yesterday's default.
 *
 * Three states, because a kind's default can be PARTIAL: one login gift with a
 * picture shows by itself and the forty without one don't. Its box then starts
 * as a dash. Ticking it shows every one, picture or not; clearing it shows none.
 */
import type { BannerCategory, LegendRaceEvent, RaceEvent, StoryEvent } from "../../types"
import { nameMatches } from "../../utils/searchText"
import { LEGEND_RACES_LABEL, storyEventFilterLabel, storyEventKindKey, storyEventMatchesSearch, storyEventOrder } from "../../utils/storyEvents"
import type { CharacterNicknameMap } from "../../utils/characterNicknames"
import type { PaidKind } from "../../utils/paidBanner"
import {
	CATEGORY_LABELS,
	CATEGORY_ORDER,
	MARKER_LABELS,
	MARKER_ORDER,
	RACE_LABELS,
	RACE_ORDER,
	bannerWindowHasFreePulls,
	bannerWindowHasPaid,
	bannerWindowHasRecommended,
	type BannerWindowGroup,
	type TimelineMarker,
	type TimelineRow,
} from "./timelineShared"

export type TickState = "on" | "off" | "some"
/** Paid banners are three boxes, one per kind, under a "Paid banners" of their own. */
export type ShowOnly = "recommended" | "free_pulls" | PaidKind

/**
 * One checkbox. `key` is namespaced by what it filters, since a banner type, a
 * marker kind and an event kind are separate lists that could share a word.
 */
export interface FilterOption {
	key: string
	label: string
	group: "banner" | "main" | "event"
	/** Its state before anyone touches it. */
	initial: TickState
}

export interface TimelineFilter {
	/** Boxes the reader moved off their default, by option key. */
	choices: Readonly<Record<string, boolean>>
	only: readonly ShowOnly[]
}

export const DEFAULT_FILTER: TimelineFilter = { choices: {}, only: [] }

const bannerKey = (category: BannerCategory) => `banner:${category}`
const raceKey = (kind: RaceEvent["event_type"]) => `race:${kind}`
const markerKey = (kind: TimelineMarker["kind"]) => `marker:${kind}`
const eventKey = (kind: string) => `event:${kind}`
/** Legend Race events come in a list of their own, so they are one fixed box. */
const LEGEND_RACE_KEY = eventKey("legend_race")

export const SHOW_ONLY_LABELS: Record<ShowOnly, string> = {
	recommended: "Recommended",
	free_pulls: "Free pulls",
	step_up: "Step-ups",
	scout: "Paid scouts",
	stamp: "Stamp Banners",
}

export const isPaidOnly = (which: ShowOnly): which is PaidKind => which !== "recommended" && which !== "free_pulls"

/**
 * The boxes to offer: only kinds the data can draw something for, so none can
 * only ever answer "No events found."
 */
export function filterOptions({ categories, races, markers, shownEvents, optionalEvents, hasLegendRaces }: {
	categories: ReadonlySet<BannerCategory>
	races: ReadonlySet<RaceEvent["event_type"]>
	markers: ReadonlySet<TimelineMarker["kind"]>
	/** What the Timeline shows by itself. */
	shownEvents: readonly StoryEvent[]
	/** What it leaves out until its kind is ticked. */
	optionalEvents: readonly StoryEvent[]
	hasLegendRaces: boolean
}): FilterOption[] {
	const kinds = new Map<string, { event: StoryEvent; shown: boolean; optional: boolean }>()
	const note = (event: StoryEvent, list: "shown" | "optional") => {
		const key = storyEventKindKey(event)
		const kind = kinds.get(key) ?? { event, shown: false, optional: false }
		kind[list] = true
		kinds.set(key, kind)
	}
	for (const event of shownEvents) note(event, "shown")
	for (const event of optionalEvents) note(event, "optional")

	const eventOptions = [...kinds]
		.sort(([, a], [, b]) => storyEventOrder(a.event) - storyEventOrder(b.event))
		.map(([key, { event, shown, optional }]): FilterOption => ({
			key: eventKey(key),
			label: storyEventFilterLabel(event),
			group: "event",
			initial: !shown ? "off" : optional ? "some" : "on",
		}))
	if (hasLegendRaces) {
		// After the built-in kinds, before the ones the admin adds.
		const firstAdded = [...kinds.values()].filter(({ event }) => !event.kind_label).length
		eventOptions.splice(firstAdded, 0, { key: LEGEND_RACE_KEY, label: LEGEND_RACES_LABEL, group: "event", initial: "on" })
	}

	return [
		...CATEGORY_ORDER.filter((category) => categories.has(category)).map((category): FilterOption => ({
			key: bannerKey(category), label: CATEGORY_LABELS[category], group: "banner", initial: "on",
		})),
		...RACE_ORDER.filter((kind) => races.has(kind)).map((kind): FilterOption => ({
			key: raceKey(kind), label: RACE_LABELS[kind], group: "main", initial: "on",
		})),
		...MARKER_ORDER.filter((kind) => markers.has(kind)).map((kind): FilterOption => ({
			key: markerKey(kind), label: MARKER_LABELS[kind], group: "main", initial: "on",
		})),
		...eventOptions,
	]
}

export function tickState(option: FilterOption, filter: TimelineFilter): TickState {
	const choice = filter.choices[option.key]
	return choice === undefined ? option.initial : choice ? "on" : "off"
}

/** The one state of several boxes: a parent's (Banners, over its types). */
export function combinedState(options: readonly FilterOption[], filter: TimelineFilter): TickState {
	const states = new Set(options.map((option) => tickState(option, filter)))
	return states.size === 1 ? [...states][0] : "some"
}

/**
 * Tick or clear boxes. One put back to its default is dropped from `choices`,
 * so "changed" and the Reset button answer to what is different, not to what
 * was touched.
 */
export function setTicks(filter: TimelineFilter, options: readonly FilterOption[], on: boolean): TimelineFilter {
	const choices = { ...filter.choices }
	for (const option of options) {
		if (option.initial === (on ? "on" : "off")) delete choices[option.key]
		else choices[option.key] = on
	}
	return { ...filter, choices }
}

/**
 * "Show only" is about banners, so it and Banners can't disagree: with every
 * banner type off it could only ever leave an empty list. The box moved last
 * wins. Clearing the last banner type clears "Show only", and ticking a "Show
 * only" brings the banner types back.
 */
export function tickBoxes(filter: TimelineFilter, options: readonly FilterOption[], boxes: readonly FilterOption[], on: boolean): TimelineFilter {
	const next = setTicks(filter, boxes, on)
	return combinedState(bannerBoxes(options), next) === "off" ? { ...next, only: [] } : next
}

export function setOnly(filter: TimelineFilter, options: readonly FilterOption[], boxes: readonly ShowOnly[], on: boolean): TimelineFilter {
	const others = filter.only.filter((one) => !boxes.includes(one))
	if (!on) return { ...filter, only: others }
	const banners = bannerBoxes(options)
	const next = combinedState(banners, filter) === "off" ? setTicks(filter, banners, true) : filter
	return { ...next, only: [...others, ...boxes] }
}

/**
 * Whether going from one set of "Show only" boxes to another can only add cards,
 * so the reader's place can be kept. Clearing Recommended or Free pulls does. The
 * paid kinds are "any of these", so among them it is a second kind that adds, and
 * clearing one of two that takes away.
 */
export function onlyWidens(before: readonly ShowOnly[], after: readonly ShowOnly[]): boolean {
	const paidBefore = before.filter(isPaidOnly)
	const paidAfter = after.filter(isPaidOnly)
	return (
		after.every((which) => isPaidOnly(which) || before.includes(which)) &&
		(paidAfter.length === 0 || (paidBefore.length > 0 && paidBefore.every((kind) => paidAfter.includes(kind))))
	)
}

export const bannerBoxes = (options: readonly FilterOption[]) => options.filter((option) => option.group === "banner")

/**
 * The filter as applied: the reader's, minus anything the data doesn't offer.
 * A stored one can name a kind that is gone, or "Free pulls" after the last
 * banner with some has left; applying that would empty the list with no box on
 * screen to clear it.
 */
export function offeredFilter(filter: TimelineFilter, options: readonly FilterOption[], only: readonly ShowOnly[]): TimelineFilter {
	const choices: Record<string, boolean> = {}
	for (const option of options) {
		const choice = filter.choices[option.key]
		if (choice !== undefined && option.initial !== (choice ? "on" : "off")) choices[option.key] = choice
	}
	return { choices, only: only.filter((which) => filter.only.includes(which)) }
}

export function isFilterChanged(filter: TimelineFilter): boolean {
	return Object.keys(filter.choices).length > 0 || filter.only.length > 0
}

// ── What it leaves ───────────────────────────────────────────────────────────

/** Everything but the event types starts on, so an untouched box shows. */
export const showsCategory = (filter: TimelineFilter, category: BannerCategory) => filter.choices[bannerKey(category)] ?? true
export const showsRace = (filter: TimelineFilter, kind: RaceEvent["event_type"]) => filter.choices[raceKey(kind)] ?? true
export const showsMarker = (filter: TimelineFilter, kind: TimelineMarker["kind"]) => filter.choices[markerKey(kind)] ?? true
export const showsLegendRaces = (filter: TimelineFilter) => filter.choices[LEGEND_RACE_KEY] ?? true

/** The events to draw: the shown ones unless their kind is off, the optional ones once it is on. */
export function filterEvents(filter: TimelineFilter, shownEvents: readonly StoryEvent[], optionalEvents: readonly StoryEvent[]): StoryEvent[] {
	const choice = (event: StoryEvent) => filter.choices[eventKey(storyEventKindKey(event))]
	return [
		...shownEvents.filter((event) => choice(event) ?? true),
		...optionalEvents.filter((event) => choice(event) ?? false),
	]
}

/**
 * Whether a banner card stays. Judged on the whole window: it stays when ANY of
 * its banners is of a ticked type, so a revival keeps the ordinary banner beside
 * it. Each "Show only" must hold too, so Recommended and Free pulls together mean
 * a card with both. The paid kinds count as one question between them: a card with
 * a step-up OR a stamp banner, since hardly any card holds every kind.
 */
export function showsWindow(filter: TimelineFilter, group: BannerWindowGroup): boolean {
	const paidKinds = filter.only.filter(isPaidOnly)
	return (
		group.banners.some((banner) => showsCategory(filter, banner.banner_category)) &&
		(!filter.only.includes("recommended") || group.banners.some(bannerWindowHasRecommended)) &&
		(!filter.only.includes("free_pulls") || group.banners.some(bannerWindowHasFreePulls)) &&
		(paidKinds.length === 0 || group.banners.some((banner) => bannerWindowHasPaid(banner, paidKinds)))
	)
}

/**
 * Rows for the events of banner cards the filter took away. An event is drawn
 * beneath its banner's card, so with that card gone it would go too, ticked or
 * not. One row per start, in date order.
 *
 * `query` is the search: a card is found by its banner OR its events, and here
 * only the events are left to be found.
 */
export function eventRowsWithoutBanners(
	groups: readonly BannerWindowGroup[],
	storyEvents: ReadonlyMap<number, StoryEvent[]>,
	legendRaceEvents: ReadonlyMap<number, LegendRaceEvent[]>,
	query: string,
	nicknames?: CharacterNicknameMap
): TimelineRow[] {
	const rows = new Map<string, Extract<TimelineRow, { kind: "events" }>>()
	const rowAt = (startDate: string) => {
		const row = rows.get(startDate) ?? { kind: "events", startDate, storyEvents: [], legendRaceEvents: [] }
		rows.set(startDate, row)
		return row
	}
	for (const group of groups) {
		for (const banner of group.banners) {
			for (const event of storyEvents.get(banner.id) ?? []) {
				if (query !== "" && !storyEventMatchesSearch(event, query, nicknames)) continue
				rowAt(event.start_date ?? group.start_date).storyEvents.push(event)
			}
			for (const event of legendRaceEvents.get(banner.id) ?? []) {
				if (query !== "" && !legendRaceEventMatchesSearch(event, query)) continue
				rowAt(event.start_date ?? group.start_date).legendRaceEvents.push(event)
			}
		}
	}
	const time = (row: { startDate: string }) => new Date(row.startDate).getTime()
	const sorted = [...rows.values()].sort((a, b) => time(a) - time(b))
	for (const row of sorted) row.storyEvents.sort((a, b) => storyEventOrder(a) - storyEventOrder(b))
	return sorted
}

export function legendRaceEventMatchesSearch(event: LegendRaceEvent, query: string): boolean {
	return nameMatches(query, event.name, ...event.races.map((race) => race.name))
}

// ── Kept for the tab ─────────────────────────────────────────────────────────

/**
 * Kept for the tab, so the filter survives a trip to another page (the team,
 * 2026-10-22). The route unmounts on every navigation. `sessionStorage`, like
 * the page index: it's "what I'm looking at in this tab".
 *
 * Until 2026-12-22 this key held one bare word (`rerun`, `marker:scenario`).
 * Those, and anything else that isn't this shape, read as the default.
 */
const FILTER_STORAGE_KEY = "uma-planner-timeline-filter"

export function readStoredFilter(): TimelineFilter {
	try {
		const stored: unknown = JSON.parse(sessionStorage.getItem(FILTER_STORAGE_KEY) ?? "null")
		if (typeof stored !== "object" || stored === null) return DEFAULT_FILTER
		const { choices, only } = stored as { choices?: unknown; only?: unknown }
		return {
			choices: Object.fromEntries(
				Object.entries(typeof choices === "object" && choices !== null ? choices : {}).filter(
					(entry): entry is [string, boolean] => typeof entry[1] === "boolean"
				)
			),
			only: (Object.keys(SHOW_ONLY_LABELS) as ShowOnly[]).filter((which) => Array.isArray(only) && only.includes(which)),
		}
	} catch {
		return DEFAULT_FILTER
	}
}

export function storeFilter(filter: TimelineFilter): void {
	try {
		if (isFilterChanged(filter)) sessionStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(filter))
		else sessionStorage.removeItem(FILTER_STORAGE_KEY)
	} catch {
		// The filter simply won't survive leaving the route.
	}
}
