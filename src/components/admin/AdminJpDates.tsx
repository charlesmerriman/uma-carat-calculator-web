/**
 * Puts the JP dates on the Timeline while their switch is on, and lists the
 * switch under the bar's Tools there (so in the command bar too, and on a
 * phone, whose strip has no room for a button of its own). Renders nothing.
 * Mounted by AdminChrome while Admin view is on, like AdminTimelineEvents.
 */

import { useEffect, useMemo } from "react"
import { CalendarRange } from "lucide-react"
import { useLocation } from "react-router-dom"
import { publishJpDatesDrawing } from "../../services/jpDatesSlot"
import { setAdminJpDates, useAdminJpDates } from "./adminJpDates"
import { holdPlace } from "./holdPlace"
import { useAdminTools, type AdminTool } from "./adminTools"
import { JpDatesLine } from "./JpDatesLine"

const NO_TOOLS: readonly AdminTool[] = []

export function AdminJpDates() {
	const on = useAdminJpDates()
	const onTimeline = useLocation().pathname.replace(/\/$/, "") === "/app/timeline"
	const tools = useMemo<readonly AdminTool[]>(
		() => [{ id: "jp-dates", label: "JP dates", icon: CalendarRange, on, run: () => setAdminJpDates(!on) }],
		[on],
	)
	useAdminTools("timeline-jp-dates", onTimeline ? tools : NO_TOOLS)

	useEffect(() => {
		if (!on) return
		holdPlace(() => publishJpDatesDrawing((spot) => <JpDatesLine {...spot} />))
		// Admin view off, or a sign-out: the cards go back to a player's.
		return () => holdPlace(() => publishJpDatesDrawing(null))
	}, [on])

	return null
}
