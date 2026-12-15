/**
 * The Team Trials page's two lineups (Current and Goal) and their auto-save.
 *
 * Loaded once, then the page's own copy is the truth: every edit replaces one
 * lineup, and a short while after the last edit that lineup is saved WHOLE
 * (the API replaces every slot in one transaction, so there is nothing to
 * merge and no slot ids to keep in step). The save state is the bar's
 * "Saving…" / "Saved" / "Not saved", the same words My team uses.
 *
 * A refused save (the API's sentence is toasted) leaves the lineup marked
 * unsaved, and the next change tries again with everything since. Leaving
 * the page with a save still waiting sends it on the way out.
 *
 * Why not an optimistic mutation per edit: an edit here is a click on a
 * board, several a second while a team is laid out. One debounced whole-
 * lineup PUT is one request for the burst and cannot arrive out of order.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { failureText } from "../services/galleryQueries"
import type { PvpTeamsSaveState } from "../services/PvpTeamsContext"
import { saveTeamTrialsLineup, teamTrialsKeys, useTeamTrialsLineups } from "../services/teamTrialsQueries"
import type { TrialsLineupKind, TrialsLineupsPayload, TrialsRaces } from "../types/teamTrials"
import { normaliseRaces } from "../utils/teamTrialsLineup"
import { useAutoSave } from "./useAutoSave"

const SAVE_DELAY_MS = 1200

export type TrialsLineups = Record<TrialsLineupKind, TrialsRaces>

export interface TrialsLineupsState {
	status: "loading" | "error" | "ready"
	/** Both lineups as the page shows them. Empty boards until loaded. */
	lineups: TrialsLineups
	saveState: PvpTeamsSaveState
	/** Replace one lineup and schedule its save. */
	setLineup: (kind: TrialsLineupKind, races: TrialsRaces) => void
	retry: () => void
}

export function useTrialsLineups(enabled: boolean): TrialsLineupsState {
	const client = useQueryClient()
	const query = useTeamTrialsLineups(enabled)

	// What the server last sent, as the page keeps a lineup (five races, three places each).
	const loaded = useMemo<TrialsLineups>(
		() => ({ current: normaliseRaces(query.data?.current?.races), goal: normaliseRaces(query.data?.goal?.races) }),
		[query.data]
	)
	// The page's own copy, from the first edit on. Until then the loaded one shows.
	const [edited, setEdited] = useState<TrialsLineups | null>(null)
	const lineups = edited ?? loaded
	const [requestState, setRequestState] = useState<"idle" | "saving" | "saved" | "error">("idle")

	// What the saver reads: the newest lineups, and which of the two changed
	// since the last save. One box, so the leave-the-page flush below can hold
	// it without reading a ref in a cleanup.
	const box = useRef<{ lineups: TrialsLineups; dirty: Set<TrialsLineupKind> }>({ lineups, dirty: new Set() })
	useEffect(() => {
		box.current.lineups = lineups
	}, [lineups])

	// One lineup to the server, and its answer into the cache, so coming back
	// to the page shows what was saved.
	const persist = useCallback(
		async (kind: TrialsLineupKind, races: TrialsRaces) => {
			const saved = await saveTeamTrialsLineup(kind, races)
			client.setQueryData<TrialsLineupsPayload>(teamTrialsKeys.lineups, (old) => ({ current: null, goal: null, ...old, [kind]: saved }))
		},
		[client]
	)

	const saveDirty = useCallback(async () => {
		const state = box.current
		const kinds = [...state.dirty]
		if (kinds.length === 0) return
		state.dirty.clear()
		setRequestState("saving")
		try {
			for (const kind of kinds) await persist(kind, state.lineups[kind])
			setRequestState("saved")
		} catch (error) {
			// Still unsaved: the next change sends everything since.
			for (const kind of kinds) state.dirty.add(kind)
			setRequestState("error")
			toast.error(failureText(error, "Your lineup wasn't saved."))
		}
	}, [persist])

	const { timerIsGoing, startTimer } = useAutoSave({ saveFn: saveDirty, delayMs: SAVE_DELAY_MS })

	const setLineup = useCallback(
		(kind: TrialsLineupKind, races: TrialsRaces) => {
			const next = { ...box.current.lineups, [kind]: races }
			// The box is updated here too, not only by the effect: a save timer
			// that fires before the next render must send this edit.
			box.current.lineups = next
			box.current.dirty.add(kind)
			setEdited(next)
			startTimer()
		},
		[startTimer]
	)

	// Leaving the page with a save still waiting: send it on the way out.
	// useAutoSave drops its timer on unmount without running it.
	useEffect(() => {
		const state = box.current
		return () => {
			for (const kind of state.dirty) void persist(kind, state.lineups[kind]).catch(() => undefined)
			state.dirty.clear()
		}
	}, [persist])

	return {
		status: query.isPending && enabled ? "loading" : query.isError ? "error" : "ready",
		lineups,
		saveState: timerIsGoing ? "pending" : requestState,
		setLineup,
		retry: () => void query.refetch(),
	}
}
