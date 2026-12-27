/**
 * WHAT IS ON BEHIND THE FORECAST'S LINE (its Events layer): anniversaries and
 * New Year, Champions Meetings and League of Heroes, and new scenarios, with
 * the dates and names the Timeline gives them.
 *
 * Other sales campaigns are left out: most of them start on the day of a
 * scenario launch, which has its own line.
 */

import type { AnniversaryEvent, ChampionsMeeting, LeagueOfHeroes, Scenario } from "../types"
import { endOfUtcDay, startOfUtcDay } from "./utcDates"

export interface ForecastEvent {
	/** How it is drawn: a band the height of the plot, a block in the strip along its foot, or a line. */
	kind: "campaign" | "race" | "scenario"
	key: string
	name: string
	/** Its own dates, as instants. The same twice for a scenario, which starts and never ends. */
	from: number
	to: number
}

interface EventInputs {
	anniversaryEventData: AnniversaryEvent[]
	championsMeetingData: ChampionsMeeting[]
	leagueOfHeroesData: LeagueOfHeroes[]
	scenarioData: Scenario[]
}

/** The events that touch the chart between two instants, in the order they start. */
export function forecastEvents(
	{ anniversaryEventData, championsMeetingData, leagueOfHeroesData, scenarioData }: EventInputs, start: number, end: number,
): ForecastEvent[] {
	const events: ForecastEvent[] = []
	const add = (kind: ForecastEvent["kind"], id: string, name: string, from: string | null, to: string | null) => {
		const opens = from ? new Date(from).getTime() : NaN
		// No date yet: not on the chart, rather than guessed at.
		if (Number.isNaN(opens)) return
		const closes = to ? new Date(to).getTime() : NaN
		// No end known: the day it starts on.
		const until = kind === "scenario" ? opens : Number.isNaN(closes) ? endOfUtcDay(new Date(opens)).getTime() : closes
		if (until >= start && opens <= end) events.push({ kind, key: `${kind}-${id}`, name, from: opens, to: until })
	}
	for (const event of anniversaryEventData) {
		if (event.event_type !== "campaign") add("campaign", `${event.id}`, event.name, event.start_date, event.end_date)
	}
	for (const event of championsMeetingData) add("race", `cm-${event.id}`, event.name, event.start_date, event.end_date)
	for (const event of leagueOfHeroesData) add("race", `loh-${event.id}`, event.name, event.start_date, event.end_date)
	for (const scenario of scenarioData) add("scenario", `${scenario.id}`, scenario.name, scenario.start_date, null)
	return events.sort((a, b) => a.from - b.from)
}

/**
 * What was on at a vertex: over its UTC day, and over the days since the vertex
 * before it, since a long plan has a vertex every few days and a scenario
 * launched between two of them would never be named.
 */
export function eventsOn(events: readonly ForecastEvent[], vertices: readonly { t: number }[], t: number): ForecastEvent[] {
	const before = vertices.reduce((latest, vertex) => (vertex.t < t ? Math.max(latest, vertex.t) : latest), -Infinity)
	const from = Math.min(startOfUtcDay(new Date(t)).getTime(), before === -Infinity ? Infinity : before + 1)
	const to = endOfUtcDay(new Date(t)).getTime()
	return events.filter((event) => event.to >= from && event.from <= to)
}
