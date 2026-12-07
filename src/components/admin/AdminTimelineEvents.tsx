/**
 * Feeds the Timeline's Admin view with the events players don't see, and the
 * switch that shows or hides any event (notes/carat-data-sheet-plan.md, PR 8;
 * the owner, 2026-12-01: "The admin view will show all of these events on the
 * timeline regardless, each with this switch available").
 *
 * Renders nothing. Mounted by AdminChrome while Admin view is on; publishes
 * to services/adminTimelineEvents.ts, which the Timeline reads.
 */

import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { publishAdminTimelineEvents } from "../../services/adminTimelineEvents"
import { refreshCatalogueIfMounted } from "../../services/catalogueRefresh"
import { publish, siteAdminKeys } from "../../services/siteAdminQueries"
import { siteAdminFetch } from "../../services/siteAdminFetchCalls"
import type { AdminRecord } from "../../types/siteAdmin"
import type { StoryEvent } from "../../types"
import { openAdminEditor } from "./adminSelection"

const RESOURCE = "storyevent"
// Under the resource's key, so any save to an event (here, the editor card,
// a batch) refetches the hidden list with it.
const KEY = [...siteAdminKeys.resource(RESOURCE), "timeline-events"] as const

interface HiddenEventsAnswer {
	hidden: StoryEvent[]
	switches: Record<string, boolean | null>
}

export function AdminTimelineEvents() {
	const queryClient = useQueryClient()
	const { data } = useQuery({
		queryKey: KEY,
		queryFn: ({ signal }) => siteAdminFetch<HiddenEventsAnswer>("timeline/events", { signal }),
	})

	useEffect(() => {
		publishAdminTimelineEvents({
			hidden: data?.hidden ?? [],
			setShown: async (id, shown) => {
				// The record's version first, as every save sends one: a save
				// over someone else's newer edit is refused, never applied.
				const record = await siteAdminFetch<AdminRecord>(`${RESOURCE}/${id}`)
				await publish(queryClient, {
					resource: RESOURCE, id, body: { version: record.version, fields: { show_on_timeline: shown } },
				})
				await refreshCatalogueIfMounted()
			},
			startFrom: (id) => openAdminEditor(RESOURCE, null, { from: String(id) }),
		})
	}, [data, queryClient])

	useEffect(() => () => publishAdminTimelineEvents(null), [])
	return null
}
