/**
 * The PvP place's header: Events and Team Trials (pvpTabs.ts). The shared
 * ScreenHeader at rest (owner, 2026-12-22; it replaced a pill switch on a bar
 * of its own), and once it has scrolled away its tabs show in the page's own
 * pinned band instead of a second bar.
 *
 * Everyone gets it, the build-time render included, since Team Trials opened
 * (`useTeamTrialsOpen`). Were that gate closed again, a reader without early
 * access would have no header, and the rest theirs once the account loads.
 */

import { Flag, Swords, type LucideIcon } from "lucide-react"
import { ScreenHeader } from "../ScreenHeader"
import { PVP_TABS, usePvpTabsSlot, useTeamTrialsOpen, type PvpTab } from "./pvpTabs"

const ICONS: Record<PvpTab["to"], LucideIcon> = {
	"/app/pvp": Swords,
	"/app/team-trials": Flag,
}

// Both pages draw their own <h1>: the event's name, and "Team Trials".
const TABS = PVP_TABS.map((tab) => ({ ...tab, icon: ICONS[tab.to], ownHeading: true }))

export function PvpTabs() {
	const open = useTeamTrialsOpen()
	const slot = usePvpTabsSlot()
	if (!open) return null
	return <ScreenHeader kind="links" title="PvP" icon={Swords} label="PvP" column="max-w-[96rem]" tabs={TABS} pinTabsIn={slot} />
}
