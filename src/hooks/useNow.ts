import { useCallback, useEffect, useState } from "react"

/**
 * One reading of the clock for a whole page, taken again when the tab is looked
 * at again (a page left open overnight says today's numbers) and by `refresh`.
 * For pages behind the loading gate only: a prerendered page may not read the clock.
 */
export function useNow(): [now: Date, refresh: () => void] {
	const [now, setNow] = useState(() => new Date())
	const refresh = useCallback(() => setNow(new Date()), [])
	useEffect(() => {
		const seen = () => {
			if (document.visibilityState === "visible") refresh()
		}
		document.addEventListener("visibilitychange", seen)
		return () => document.removeEventListener("visibilitychange", seen)
	}, [refresh])
	return [now, refresh]
}
