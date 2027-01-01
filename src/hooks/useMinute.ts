import { useSyncExternalStore } from "react"

const MINUTE_MS = 60_000

const listeners = new Set<() => void>()
let timer = 0

const now = () => Math.floor(Date.now() / MINUTE_MS)

/** One timer however many clocks there are, and none while nothing asks. */
function wait(): void {
	timer = window.setTimeout(() => {
		for (const listener of listeners) listener()
		wait()
	}, MINUTE_MS - (Date.now() % MINUTE_MS))
}

function listen(listener: () => void): () => void {
	if (listeners.size === 0) wait()
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
		if (listeners.size === 0) clearTimeout(timer)
	}
}

/** The minute it is, in milliseconds, drawn again as it turns. Only for what shows the time to the minute. */
export const useMinute = (): number => useSyncExternalStore(listen, now) * MINUTE_MS
