/**
 * The Rankings page's tabs, in order, shared by the page's tab bar and the
 * pinned panel's section menu. A plain module (no components) so both can
 * import it. Every tab is open to every reader since 2026-12-02 (Pull plans
 * was guide editors only, the Raptive gate); a free reader's lists are cut by
 * the server (kit/limited.ts). The one exception is Team Trials, which shows
 * to whoever may open the Team Trials planner (early access first,
 * notes/team-trials-plan.md): a tab about a page the reader can't open would
 * only puzzle them.
 */

import { useMemo, useState } from "react"
import { BookOpen, CalendarRange, Flag, Swords, Users, type LucideIcon } from "lucide-react"
import { useCalculatorData } from "../../services/CalculatorContext"
import type { RankingsSection } from "../../services/rankingsPinStore"
import { defaultPvpEvent, findEvent, raceEventsInOrder } from "../../utils/pvpGuide"
import { parsePvpEvent, shortEventName } from "../../utils/pvpEvent"
import { useTeamTrialsOpen } from "../pvp/pvpSwitchParts"

export interface SectionEntry {
	id: RankingsSection
	label: string
	icon: LucideIcon
}

// The owner's order (2026-12-02, notes/rankings-public-plan.md): Pull plans
// first, Guides last.
const SECTIONS: SectionEntry[] = [
	{ id: "pull-plans", label: "Pull plans", icon: CalendarRange },
	{ id: "pvp", label: "PvP", icon: Swords },
	{ id: "team-trials", label: "Team Trials", icon: Flag },
	{ id: "players", label: "Players", icon: Users },
	{ id: "guides", label: "Guides", icon: BookOpen },
]

/** The tab the bare /app/rankings opens on: the only one with no `?view=`. */
export const LANDING_SECTION: RankingsSection = "pull-plans"

/** The tabs this reader may open: every one, and Team Trials for whoever may open its planner. */
export function useVisibleSections(): SectionEntry[] {
	const teamTrials = useTeamTrialsOpen()
	return useMemo(() => SECTIONS.filter((entry) => entry.id !== "team-trials" || teamTrials), [teamTrials])
}

/** The section a `?view=` value (or a stored pin) names among `shown`; anything else is the landing tab. */
export function parseSection(value: string | null, shown: SectionEntry[]): RankingsSection {
	return shown.find((entry) => entry.id === value)?.id ?? shown[0]?.id ?? LANDING_SECTION
}

/** The Rankings page on one tab. */
export function sectionHref(section: RankingsSection): string {
	return section === LANDING_SECTION ? "/app/rankings" : `/app/rankings?view=${section}`
}

/**
 * The small badge after each tab's name (mock 03-guides.png): how many
 * events have a published guide, and the PvP tab's event ("CM 21": the one
 * in `pvpEvent`, else the running or next one). Read from the calculator's
 * events, so no tab's payload is fetched to draw the bar. Pull plans and
 * Players have none yet.
 */
export function useSectionBadges(pvpEvent: string | null): Partial<Record<RankingsSection, string>> {
	const { championsMeetingData, leagueOfHeroesData } = useCalculatorData()
	// One clock reading per mount, like the tabs.
	const [now] = useState(() => new Date())
	return useMemo(() => {
		const events = raceEventsInOrder(championsMeetingData, leagueOfHeroesData)
		const guides = events.filter((event) => event.has_guide).length
		const event = findEvent(events, parsePvpEvent(pvpEvent)) ?? defaultPvpEvent(events, now)
		return {
			...(guides > 0 ? { guides: String(guides) } : {}),
			...(event ? { pvp: shortEventName(event) } : {}),
		}
	}, [championsMeetingData, leagueOfHeroesData, pvpEvent, now])
}
