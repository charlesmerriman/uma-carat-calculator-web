/**
 * The Finals win a signed-in player logged for a Champions Meeting, for the
 * places that offer it to their gallery post: CM Runs, their own open post and
 * the post dialog.
 *
 *   win     what the log says, null when there is none to show (a League of
 *           Heroes, the Finals not started, lost or not logged)
 *   known   the log was read. Until then a null `win` means nothing.
 *   saving  a save of this event is still on its way, so the server may not
 *           have the win yet
 */

import { usePvpRuns, useRunsSaving } from "../services/pvpRunQueries"
import { useCalculatorData } from "../services/CalculatorContext"
import { finalsBegun, finalsWin, type FinalsWin } from "../utils/pvpRuns"
import { refForRaceEvent } from "../utils/pvpEvent"
import type { RaceEvent } from "../types"

/** Asks for the runs only while `enabled`, and never for a League of Heroes. */
export function useFinalsWin(event: RaceEvent, enabled: boolean): { win: FinalsWin | null; known: boolean; saving: boolean } {
	const ref = refForRaceEvent(event)
	const { calculationConstants } = useCalculatorData()
	const { data: runs } = usePvpRuns(ref, enabled && ref.kind === "cm")
	const saving = useRunsSaving(ref)
	const logged = runs && ref.kind === "cm" ? finalsWin(runs) : null
	const win = logged && finalsBegun(event, calculationConstants, new Date()) ? logged : null
	return { win, known: runs !== undefined, saving }
}
