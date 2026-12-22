/**
 * The umadump watch between tabs. One tab at a time does the watching
 * (WatchRunner.tsx holds a lock), so the others are told what they would
 * otherwise miss:
 *
 *   changed   the watch was started, stopped or granted again: read it anew
 *   look      a waiting tab came into view: look now, not at the next beat
 *   saved     these queries changed on the server: a page showing them reads
 *             them again
 *
 * The channel is opened by the store while someone is signed in (never at
 * import: the prerender loads this module in Node, where an open channel
 * would keep the process alive).
 */

import type { QueryKey } from "@tanstack/react-query"

export type TabMessage = { kind: "changed" } | { kind: "look" } | { kind: "saved"; keys: QueryKey[] }

const NAME = "uma-umadump-watch"

let channel: BroadcastChannel | null = null
const listeners = new Set<(message: TabMessage) => void>()

/** Open the channel; returns what closes it. */
export function connectTabs(): () => void {
	if (typeof BroadcastChannel === "undefined") return () => {}
	const mine = new BroadcastChannel(NAME)
	mine.onmessage = (event: MessageEvent<TabMessage>) => listeners.forEach((listener) => listener(event.data))
	channel = mine
	return () => {
		mine.close()
		if (channel === mine) channel = null
	}
}

/** Tell the other tabs (never this one). */
export function tellTabs(message: TabMessage): void {
	channel?.postMessage(message)
}

export function onTabs(listener: (message: TabMessage) => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}
