/**
 * The words for where income comes from: the engine's parts
 * (utils/incomeProjection.ts `IncomePart`) and the kinds of event inside its
 * "Event rewards". One list, so a source is never called two things: a planner
 * row's breakdown, the forecast, and in Admin mode the trace and the Ledger.
 */

import type { StoryEvent } from "../types"
import { LEGEND_RACES_LABEL, storyEventFilterLabel } from "./storyEvents"

/** A part's name, by its key. */
export const INCOME_LABELS: Record<string, string> = {
	daily: "Daily carats",
	team_trials: "Team Trials",
	club_rank: "Club rank",
	login_and_gifts: "Login and gifts",
	misc_earnings: "Misc earnings",
	careers: "Careers",
	daily_carat_pack: "Daily carat pack",
	training_pass: "Training pass",
	shop_tickets: "Shop tickets",
	events: "Event rewards",
	champions_meeting: "Champions Meetings",
	league_of_heroes: "League of Heroes, at your rank",
	purchases: "Campaign purchases",
}

/** A name for each kind of event that pays, by the ledger row's `event_kind`. */
export type EventKindNames = ReadonlyMap<string, string>

/**
 * The names the Timeline's filter gives the kinds, read off the same payload's
 * events, so a kind the admin adds is named without a change here. Give it the
 * optional events too: Missions, Race missions and Uma stories are only there.
 * Legend Races come in a list of their own and are never a story event.
 */
export function eventKindNames(events: readonly Pick<StoryEvent, "kind" | "kind_label">[]): EventKindNames {
	const names = new Map([["legend_race", LEGEND_RACES_LABEL]])
	for (const event of events) if (event.kind) names.set(event.kind, storyEventFilterLabel(event))
	return names
}

/** What a kind reads as when the payload has no event to name it by, or the row says none. */
export const OTHER_EVENTS = "Other events"

export interface EventKindGroup<T> {
	key: string
	name: string
	entries: T[]
}

/** Event rewards by kind of event, in the order the kinds first come. A kind nothing names still gets a group. */
export function byEventKind<T extends { eventKind: string | null }>(entries: readonly T[], names: EventKindNames | undefined): EventKindGroup<T>[] {
	const groups = new Map<string, EventKindGroup<T>>()
	for (const entry of entries) {
		const key = entry.eventKind ?? ""
		const group = groups.get(key) ?? { key, name: names?.get(key) ?? OTHER_EVENTS, entries: [] }
		group.entries.push(entry)
		groups.set(key, group)
	}
	return [...groups.values()]
}
