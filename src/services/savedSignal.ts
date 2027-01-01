/**
 * "The plan has just been saved", for the save button's tick. Said by the one
 * place that knows it went well (CalculatorProvider's performSave).
 * `timerIsGoing` can't say it: a save that failed and one that was called off
 * switch that off too. And not state of the calculator's: that would draw
 * everything that reads it again after each save.
 */
const listeners = new Set<() => void>()

export function planSaved(): void {
	for (const listener of listeners) listener()
}

/** Returns how to stop hearing it. */
export function onPlanSaved(listener: () => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}
