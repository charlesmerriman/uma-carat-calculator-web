/**
 * The Team Trials page's two lineups (Current and Goal) and their auto-save.
 *
 * A TAB SAVES THE WAY IT LOADED. An account's lineups live on the server; a
 * guest's live on this device (services/guestTeamTrialsStore.ts). `mode` is
 * decided once by the page, before this hook mounts, and never changes for
 * the life of the mount (TeamTrialsPage keys its loader by it), so an
 * account's lineup can never be written to the device store and a guest's
 * edit can never be sent with a token that arrived halfway through.
 *
 * ACCOUNT. Loaded once, then the page's own copy is the truth: every edit
 * replaces one lineup, and a short while after the last edit that lineup is
 * saved WHOLE (the API replaces every slot in one transaction, so there is
 * nothing to merge and no slot ids to keep in step). The save state is the
 * bar's "Saving…" / "Saved" / "Not saved", the same words My team uses.
 * A refused save (the API's sentence is toasted) leaves the lineup marked
 * unsaved, and the next change tries again with everything since. Leaving
 * the page with a save still waiting sends it on the way out.
 *
 * Before the board is shown, whatever this device holds from a signed-out
 * visit is handed to the account, once (services/guestTrialsImport.ts: only
 * into a lineup the account has empty, never over one it has).
 *
 * GUEST. Read from the device at mount and written back on every edit, at
 * once: a write is one synchronous localStorage call, and a guest who closes
 * the tab a second after their last click should still find it. A browser
 * that refuses the write is told so, once.
 *
 * Why not an optimistic mutation per edit (account): an edit here is a click
 * on a board, several a second while a team is laid out. One debounced
 * whole-lineup PUT is one request for the burst and cannot arrive out of
 * order.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { failureText } from "../services/galleryQueries"
import { readGuestTrialsLineups, subscribeToGuestTrialsLineups, writeGuestTrialsLineups } from "../services/guestTeamTrialsStore"
import { importGuestTrialsLineups } from "../services/guestTrialsImport"
import type { PvpTeamsSaveState } from "../services/PvpTeamsContext"
import { saveTeamTrialsLineup, teamTrialsKeys, useTeamTrialsLineups } from "../services/teamTrialsQueries"
import type { TrialsLineupKind, TrialsLineupsPayload, TrialsRaces } from "../types/teamTrials"
import { emptyRaces, normaliseRaces } from "../utils/teamTrialsLineup"
import { useAutoSave } from "./useAutoSave"

const SAVE_DELAY_MS = 1200

export type TrialsLineups = Record<TrialsLineupKind, TrialsRaces>

/** Where this mount of the page keeps its lineups: the account, or this device. */
export type TrialsSaveMode = "account" | "guest"

export interface TrialsLineupsState {
	status: "loading" | "error" | "ready"
	/** Both lineups as the page shows them. Empty boards until loaded. */
	lineups: TrialsLineups
	saveState: PvpTeamsSaveState
	/** Replace one lineup and schedule its save. */
	setLineup: (kind: TrialsLineupKind, races: TrialsRaces) => void
	retry: () => void
}

/** The device's two lineups as the page keeps them; two empty boards when it holds none. */
function deviceLineups(): TrialsLineups {
	const stored = readGuestTrialsLineups()
	return { current: stored?.current ?? emptyRaces(), goal: stored?.goal ?? emptyRaces() }
}

export function useTrialsLineups(mode: TrialsSaveMode): TrialsLineupsState {
	const guest = mode === "guest"
	const client = useQueryClient()
	// A guest asks the server for nothing: the route needs an account.
	const query = useTeamTrialsLineups(!guest)

	// A guest's lineups, read once at mount. The page is inside the /app
	// loading gate, so this initialiser never runs in the build-time render.
	const [device, setDevice] = useState<TrialsLineups | null>(() => (guest ? deviceLineups() : null))

	// What the server last sent, as the page keeps a lineup (five races, three places each).
	const fromServer = useMemo<TrialsLineups>(
		() => ({ current: normaliseRaces(query.data?.current?.races), goal: normaliseRaces(query.data?.goal?.races) }),
		[query.data]
	)
	const loaded = device ?? fromServer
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

	// ACCOUNT, once per mount: hand over what a signed-out visit left on this
	// device. The board waits for it (status below), so the player never sees
	// an empty board fill in, and cannot edit a lineup the import is saving.
	const [handedOver, setHandedOver] = useState(guest)
	const handOverStarted = useRef(false)
	useEffect(() => {
		if (guest || !query.data || handOverStarted.current) return
		handOverStarted.current = true
		void importGuestTrialsLineups(query.data, saveTeamTrialsLineup)
			.then(({ lineups: after, message }) => {
				if (!message) return
				client.setQueryData<TrialsLineupsPayload>(teamTrialsKeys.lineups, after)
				toast(message)
			})
			.finally(() => setHandedOver(true))
	}, [guest, query.data, client])

	// GUEST: another tab changed the device's lineups. This tab shows them,
	// since the next write from here would replace them anyway.
	useEffect(() => {
		if (!guest) return undefined
		return subscribeToGuestTrialsLineups(() => {
			setDevice(deviceLineups())
			setEdited(null)
		})
	}, [guest])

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

	// Said once: a browser that refuses one write refuses them all.
	const warnedDevice = useRef(false)

	const setLineup = useCallback(
		(kind: TrialsLineupKind, races: TrialsRaces) => {
			const next = { ...box.current.lineups, [kind]: races }
			// The box is updated here too, not only by the effect: a save timer
			// that fires before the next render must send this edit.
			box.current.lineups = next
			setEdited(next)
			if (guest) {
				// Whatever the sign-in import marked as already offered stays marked.
				const landed = writeGuestTrialsLineups({ ...next, declined: readGuestTrialsLineups()?.declined ?? [] })
				setRequestState(landed ? "saved" : "error")
				if (!landed && !warnedDevice.current) {
					warnedDevice.current = true
					toast.error("This browser won't keep your lineup. Sign in to save it to your account.")
				}
				return
			}
			box.current.dirty.add(kind)
			startTimer()
		},
		[guest, startTimer]
	)

	// ACCOUNT: leaving the page with a save still waiting sends it on the way
	// out. useAutoSave drops its timer on unmount without running it. (A guest
	// never has one waiting: every edit is written as it is made.)
	useEffect(() => {
		const state = box.current
		return () => {
			for (const kind of state.dirty) void persist(kind, state.lineups[kind]).catch(() => undefined)
			state.dirty.clear()
		}
	}, [persist])

	let status: TrialsLineupsState["status"] = "ready"
	if (!guest) {
		if (query.isError) status = "error"
		else if (query.isPending || !handedOver) status = "loading"
	}

	return {
		status,
		lineups,
		saveState: timerIsGoing ? "pending" : requestState,
		setLineup,
		retry: () => void query.refetch(),
	}
}
