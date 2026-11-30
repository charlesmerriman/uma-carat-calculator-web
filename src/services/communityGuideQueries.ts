/**
 * The writer's own community guides (notes/community-guides-plan.md): the
 * working copies for one event, for "My guides" on the list and "Start over
 * from one of mine" in the editor. A key of its own: nothing in the gallery's
 * cache holds a working copy.
 */

import { useQuery, type QueryClient } from "@tanstack/react-query"
import { refusalText } from "./galleryFetchCalls"
import { myGuidesFetch } from "./guideGalleryFetchCalls"
import { HttpError } from "./queryClient"
import type { MyGuidesList } from "../types/guideDocument"
import type { PvpEventRef } from "../utils/pvpEvent"

export const myGuidesKey = (ref: PvpEventRef) => ["community-guides", "mine", ref.kind, ref.id] as const

export function useMyGuides(ref: PvpEventRef, enabled = true) {
	return useQuery({
		queryKey: myGuidesKey(ref),
		queryFn: async () => {
			const response = await myGuidesFetch(ref)
			if (!response.ok) throw new HttpError(response.status, await refusalText(response, "Your guides didn't load."))
			return (await response.json()) as MyGuidesList
		},
		enabled,
	})
}

/** A guide was started, posted, taken down or deleted: "My guides" catches up. */
export function forgetMyGuides(client: QueryClient, ref: PvpEventRef): void {
	void client.invalidateQueries({ queryKey: myGuidesKey(ref) })
}
