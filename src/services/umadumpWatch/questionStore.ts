/**
 * Whether the player asked for the question about a second game account, from
 * the panel's button. Drawn by the runner's chunk (components/umadump/
 * AccountQuestion.tsx), which opens it by itself too. This tab's alone.
 */

import { useSyncExternalStore } from "react"

let open = false
const listeners = new Set<() => void>()

export function openAccountQuestion(to = true): void {
	if (open === to) return
	open = to
	listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

export const useQuestionOpened = (): boolean => useSyncExternalStore(subscribe, () => open, () => false)
