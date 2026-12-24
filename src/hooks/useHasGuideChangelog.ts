/**
 * Whether this API has the guide changelog's editing routes, for the item in
 * the editor's Actions menu. The site can be out before its API, and an older
 * one answers 404 to a path it doesn't know. False until it has answered.
 *
 * Any other failure counts as "yes": the panel says itself that it didn't load.
 */

import { useEffect, useState } from "react"
import { guideChangelogFetch } from "../services/guideEditorFetchCalls"

export function useHasGuideChangelog(guideId: number | null): boolean {
	const [has, setHas] = useState(false)
	useEffect(() => {
		if (guideId === null) return
		const controller = new AbortController()
		guideChangelogFetch(guideId, controller.signal)
			.then((response) => setHas(response.status !== 404))
			.catch(() => {
				if (!controller.signal.aborted) setHas(true)
			})
		return () => controller.abort()
	}, [guideId])
	return has
}
