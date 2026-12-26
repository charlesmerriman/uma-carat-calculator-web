import { useState } from "react"

/**
 * Whether to show the question BalanceDatePrompt asks, and what asks it. Held as the date it was
 * asked about, so moving or clearing the date, or opening a plan with another
 * one, takes the question away with no one having to say so.
 */
export function useBalanceDateQuestion(date: Date | null): { asked: boolean; ask: () => void } {
	const at = date?.getTime() ?? null
	const [askedAbout, setAskedAbout] = useState<number | null>(null)
	return { asked: at !== null && askedAbout === at, ask: () => setAskedAbout(at) }
}
