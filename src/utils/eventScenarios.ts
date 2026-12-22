/**
 * The PvP page's events grouped by the scenario running when each one starts,
 * for the event picker's headings (team board "PvP by Scenario").
 *
 * An event carries no scenario of its own. Its guide names one, but most
 * events have no guide yet, so the headings come from dates alone: the newest
 * scenario that has started by the event's start, on the site's own dates (the
 * ones the Timeline shows). Both lists run in time, so grouping never changes
 * the order: joining the groups gives back exactly the list passed in, which
 * is what Previous and Next step through.
 */

import type { Scenario } from "../types"

export interface ScenarioGroup<T> {
	/** Null for events before the first dated scenario: no heading. */
	scenario: Scenario | null
	events: T[]
}

/** `events` must already be in date order, as the picker's list is. */
export function groupByScenario<T extends { start_date: string }>(events: T[], scenarios: Scenario[]): ScenarioGroup<T>[] {
	const dated = scenarios
		.filter((scenario) => scenario.start_date)
		.map((scenario) => ({ scenario, start: Date.parse(scenario.start_date!) }))
		.sort((a, b) => a.start - b.start)
	const groups: ScenarioGroup<T>[] = []
	for (const event of events) {
		const start = Date.parse(event.start_date)
		const running = dated.filter((entry) => entry.start <= start).at(-1)?.scenario ?? null
		const open = groups.at(-1)
		if (open && open.scenario?.id === running?.id) open.events.push(event)
		else groups.push({ scenario: running, events: [event] })
	}
	return groups
}
