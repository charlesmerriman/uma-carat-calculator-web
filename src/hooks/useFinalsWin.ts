/**
 * The Finals win a signed-in player logged for a Champions Meeting, for the
 * places that offer it to their gallery post: CM Runs, their own open post and
 * the post dialog.
 *
 *   win     what the log says, null when there is none to show (a League of
 *           Heroes, the Finals not started, lost or not logged, or won by a
 *           stand-in, whom the server never shows as a winner)
 *   known   the log was read. Until then a null `win` means nothing.
 *   runs    the log itself, for the win rates the same places offer (they need
 *           no Finals). Null until it is read, and for a League of Heroes.
 *   saving  a save of this event is still on its way, so the server may not
 *           have the win yet
 */

import { usePvpRuns, useRunsSaving } from "../services/pvpRunQueries"
import { usePvpCatalogue } from "./usePvpCatalogue"
import { useCalculatorData } from "../services/CalculatorContext"
import { finalsBegun, finalsWin, type FinalsWin } from "../utils/pvpRuns"
import { refForRaceEvent } from "../utils/pvpEvent"
import type { RaceEvent } from "../types"
import type { PvpRun } from "../types/pvpRun"

/** Asks for the runs only while `enabled`, and never for a League of Heroes. */
export function useFinalsWin(
	event: RaceEvent,
	enabled: boolean
): { win: FinalsWin | null; known: boolean; runs: PvpRun[] | null; saving: boolean } {
	const ref = refForRaceEvent(event)
	const { calculationConstants } = useCalculatorData()
	const { data } = usePvpRuns(ref, enabled && ref.kind === "cm")
	const saving = useRunsSaving(ref)
	// A disabled query still hands over what CM Runs cached for a League of Heroes.
	const runs = (ref.kind === "cm" && data) || null
	const logged = runs && finalsWin(runs)
	// The three places that ask draw the team, so the catalogue is already here or on its way.
	const catalogue = usePvpCatalogue(logged !== null)
	const standIn = logged !== null && catalogue.status === "ready" && catalogue.umasById.get(logged.uma)?.placeholder === true
	const win = logged && !standIn && finalsBegun(event, calculationConstants, new Date()) ? logged : null
	return { win, known: runs !== null, runs, saving }
}
