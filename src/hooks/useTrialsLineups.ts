/**
 * The Team Trials page's two lineups (Current and Goal), the account's
 * planned runners, and their auto-save.
 *
 * Loaded once, then the page's own copy is the truth: every edit replaces one
 * lineup or the plan list, and a short while after the last edit what
 * changed is saved (a lineup WHOLE: the API replaces every slot in one
 * transaction; a plan whole, one PUT per plan). The save state is the bar's
 * "Saving…" / "Saved" / "Not saved", the same words My team uses.
 *
 * A refused save (the API's sentence is toasted) leaves everything it held
 * marked unsaved, and the next change tries again with everything since.
 * Leaving the page with a save still waiting sends it on the way out.
 *
 * Why not an optimistic mutation per edit: an edit here is a click on a
 * board, several a second while a team is laid out. One debounced whole-
 * lineup PUT is one request for the burst and cannot arrive out of order.
 *
 * ONE CHAIN, ONE ORDER (notes/team-trials-plan-2.md, PR 5.4). A lineup may
 * name a plan made a moment ago, and the server refuses a whole lineup that
 * names a key it has not seen. A plan the lineup no longer holds may be
 * deleted, and the server refuses to delete a plan a saved slot still holds.
 * So every write, the leave-the-page one included, goes on one promise chain,
 * and each flush sends, in this order:
 *
 *   1. the plans that changed (PUT),
 *   2. the lineups that changed (PUT),
 *   3. the plans removed (DELETE).
 *
 * A flush starts only when the one before it has finished, so a lineup never
 * overtakes a plan PUT still on the wire.
 *
 * A REFUSED PLAN (PR 5.5: a deck or parent the server's rules turn down, a
 * 400 with its sentence) is held where the player made it: its sentence goes
 * in `refusals` under the plan's key, for her column to show, and is not
 * toasted. The page keeps the refused edit, so the player sees what was
 * turned down and fixes it there; the bar says "Not saved" until they do.
 * The refused plan is not sent again until it is edited (the same body
 * would be refused again), and the other plans and the lineups still save,
 * except a lineup that names a plan the server has never stored, which
 * waits for her (the server would refuse the whole lineup for her).
 *
 * Every lineup edit passes through `settlePlans` first (utils/teamTrialsPlans.ts):
 * a slot carried into another race by a trade gets a copy of her plan there.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { failureText } from "../services/galleryQueries"
import { HttpError } from "../services/queryClient"
import type { PvpTeamsSaveState } from "../services/PvpTeamsContext"
import {
	removeTeamTrialsPlan, saveTeamTrialsLineup, saveTeamTrialsPlan, teamTrialsKeys, useTeamTrialsLineups,
} from "../services/teamTrialsQueries"
import type { TrialsLineupKind, TrialsLineupsPayload, TrialsPlannedRunner, TrialsRaces } from "../types/teamTrials"
import { normaliseRaces } from "../utils/teamTrialsLineup"
import { settlePlans } from "../utils/teamTrialsPlans"
import { useAutoSave } from "./useAutoSave"

const SAVE_DELAY_MS = 1200

const KINDS: TrialsLineupKind[] = ["current", "goal"]

const NO_PLANS: TrialsPlannedRunner[] = []

export type TrialsLineups = Record<TrialsLineupKind, TrialsRaces>

/** One edit, whole: either lineup, the plan list, or any of them together (a plan made and slotted at once). */
export interface TrialsChange {
	current?: TrialsRaces
	goal?: TrialsRaces
	plans?: readonly TrialsPlannedRunner[]
}

export interface TrialsLineupsState {
	status: "loading" | "error" | "ready"
	/** Both lineups as the page shows them. Empty boards until loaded. */
	lineups: TrialsLineups
	/** Every planned runner on the account, every race. */
	plans: readonly TrialsPlannedRunner[]
	saveState: PvpTeamsSaveState
	/** The server's sentence for each plan it refused, by key, until she saves. */
	refusals: ReadonlyMap<string, string>
	/**
	 * Whether the API keeps notes, as the plans IT has sent say (the cached
	 * GET, which every plan save writes); null while it has sent none. Never
	 * read from `plans`: a plan the page has just made carries no note until
	 * one is typed, so it says nothing about the API (RacePage.tsx `notesOn`).
	 */
	plansKeepNotes: boolean | null
	/** Replace one lineup and schedule its save. */
	setLineup: (kind: TrialsLineupKind, races: TrialsRaces) => void
	/** Apply one edit to the lineups and plans together, and schedule what changed. */
	commit: (change: TrialsChange) => void
	retry: () => void
}

/** What the saver reads and what it still owes the server. */
interface SaveBox {
	lineups: TrialsLineups
	plans: readonly TrialsPlannedRunner[]
	dirty: Set<TrialsLineupKind>
	/** Plans to PUT, by key. */
	dirtyPlans: Set<string>
	/** Plans to DELETE, by key. */
	gone: Set<string>
}

/** A fresh key for a plan the page makes (the server upserts by it). */
const newKey = () => crypto.randomUUID()

const NO_REFUSALS: ReadonlyMap<string, string> = new Map()

/** The plan keys a lineup's slots name. */
function namedPlans(races: TrialsRaces): string[] {
	return Object.values(races).flatMap((slots) => slots.flatMap((slot) => (slot?.planned_runner != null ? [slot.planned_runner] : [])))
}

export function useTrialsLineups(enabled: boolean): TrialsLineupsState {
	const client = useQueryClient()
	const query = useTeamTrialsLineups(enabled)

	// What the server last sent, as the page keeps it (five races, three places each).
	const loaded = useMemo(
		() => ({
			lineups: { current: normaliseRaces(query.data?.current?.races), goal: normaliseRaces(query.data?.goal?.races) } as TrialsLineups,
			plans: query.data?.planned_runners ?? NO_PLANS,
		}),
		[query.data]
	)
	// The page's own copy, from the first edit on. Until then the loaded one shows.
	const [edited, setEdited] = useState<{ lineups: TrialsLineups; plans: readonly TrialsPlannedRunner[] } | null>(null)
	const shown = edited ?? loaded
	// From the server's plans, not the page's copy: the page's copy never takes
	// a save's answer back, so a first plan made here would otherwise stay
	// "no note field" until a reload.
	const plansKeepNotes = useMemo(() => {
		const stored = query.data?.planned_runners ?? NO_PLANS
		return stored.length === 0 ? null : stored.some((plan) => plan.note !== undefined)
	}, [query.data])
	const [requestState, setRequestState] = useState<"idle" | "saving" | "saved" | "error">("idle")
	// Refused plans (the header). A ref for the saver, which runs between renders, and state to draw.
	const refused = useRef(new Map<string, string>())
	const [refusals, setRefusals] = useState<ReadonlyMap<string, string>>(NO_REFUSALS)
	const setRefused = useCallback((key: string, sentence: string | null) => {
		if (sentence === null ? !refused.current.has(key) : refused.current.get(key) === sentence) return
		if (sentence === null) refused.current.delete(key)
		else refused.current.set(key, sentence)
		setRefusals(new Map(refused.current))
	}, [])

	// One box, so the leave-the-page flush below can hold it without reading a ref in a cleanup.
	const box = useRef<SaveBox>({ lineups: shown.lineups, plans: shown.plans, dirty: new Set(), dirtyPlans: new Set(), gone: new Set() })
	useEffect(() => {
		box.current.lineups = shown.lineups
		box.current.plans = shown.plans
	}, [shown])
	// The tail of every write the page has sent or queued (the header: one chain, one order).
	const chain = useRef<Promise<void>>(Promise.resolve())

	/** Write into the cached GET, so coming back to the page shows what was saved. */
	const cache = useCallback(
		(edit: (old: TrialsLineupsPayload) => TrialsLineupsPayload) =>
			client.setQueryData<TrialsLineupsPayload>(teamTrialsKeys.lineups, (old) => edit({ current: null, goal: null, planned_runners: [], ...old })),
		[client]
	)

	/**
	 * Send everything owed, in the header's order. Resolves when done; rejects
	 * with the first refusal, after marking what was taken as owed again.
	 */
	const flush = useCallback(async () => {
		const state = box.current
		const keys = [...state.dirtyPlans]
		const kinds = [...state.dirty]
		const gone = [...state.gone]
		if (keys.length + kinds.length + gone.length === 0) return
		state.dirtyPlans.clear()
		state.dirty.clear()
		state.gone.clear()
		// The plans answered (saved, or refused and held), so a failure part way re-queues only the rest.
		const sentPlans = new Set<string>()
		try {
			for (const key of keys) {
				const plan = state.plans.find((each) => each.key === key)
				sentPlans.add(key)
				// Removed since it was edited: its DELETE is owed instead.
				if (!plan) continue
				try {
					const saved = await saveTeamTrialsPlan(plan)
					// An API older than notes ignores one, and answers without the field. The
					// page offers the box before it can tell (a first plan, nothing else on
					// record: RacePage.tsx `notesOn`), so say so rather than drop it quietly.
					if (plan.note && saved.note === undefined) toast.error("Your note wasn't saved. Notes aren't available here yet.")
					cache((old) => ({ ...old, planned_runners: [...(old.planned_runners ?? []).filter((each) => each.key !== key), saved] }))
					setRefused(key, null)
				} catch (error) {
					// The rules turned her down: held in her column (the header), not re-sent as is.
					if (error instanceof HttpError && error.status === 400) setRefused(key, error.message)
					else {
						sentPlans.delete(key)
						throw error
					}
				}
			}
			// The plans the server holds now (the cached GET is written on every success).
			const stored = new Set((client.getQueryData<TrialsLineupsPayload>(teamTrialsKeys.lineups)?.planned_runners ?? []).map((plan) => plan.key))
			for (const kind of kinds) {
				// It names a plan the server has never stored (one it refused): it waits for her.
				if (namedPlans(state.lineups[kind]).some((key) => !stored.has(key))) {
					state.dirty.add(kind)
					continue
				}
				const saved = await saveTeamTrialsLineup(kind, state.lineups[kind])
				cache((old) => ({ ...old, [kind]: saved }))
			}
			for (const key of gone) {
				await removeTeamTrialsPlan(key)
				setRefused(key, null)
				cache((old) => ({ ...old, planned_runners: (old.planned_runners ?? []).filter((each) => each.key !== key) }))
			}
		} catch (error) {
			// Still owed: the next change sends everything since. Every write is
			// an upsert or a delete, so sending one twice does no harm.
			for (const key of keys) if (!sentPlans.has(key)) state.dirtyPlans.add(key)
			for (const kind of kinds) state.dirty.add(kind)
			for (const key of gone) state.gone.add(key)
			throw error
		}
	}, [cache, client, setRefused])

	/** Queue a flush behind the one before it. */
	const enqueue = useCallback(() => {
		const next = chain.current.then(flush)
		// The chain itself never rejects, so one refusal does not stop every later save.
		chain.current = next.catch(() => undefined)
		return next
	}, [flush])

	const saveDirty = useCallback(async () => {
		setRequestState("saving")
		try {
			await enqueue()
			// A refused plan (shown in her column) or a lineup waiting for her: not everything is saved.
			setRequestState(refused.current.size > 0 || box.current.dirty.size > 0 ? "error" : "saved")
		} catch (error) {
			setRequestState("error")
			toast.error(failureText(error, "Your lineup wasn't saved."))
		}
	}, [enqueue])

	const { timerIsGoing, startTimer } = useAutoSave({ saveFn: saveDirty, delayMs: SAVE_DELAY_MS })

	const commit = useCallback(
		(change: TrialsChange) => {
			const state = box.current
			let plans = change.plans ?? state.plans
			const lineups = { ...state.lineups }
			for (const kind of KINDS) {
				const races = change[kind]
				if (!races || races === state.lineups[kind]) continue
				// A slot carried into another race gets a copy of her plan there (the header).
				const settled = settlePlans(races, plans, newKey)
				lineups[kind] = settled.races
				plans = settled.plans
				state.dirty.add(kind)
			}
			// What the plan list owes the server: a plan new or changed (a new object) is
			// PUT, one gone is DELETEd. A plan removed then made again under its key is PUT.
			if (plans !== state.plans) {
				const before = new Map(state.plans.map((plan) => [plan.key, plan]))
				for (const plan of plans) {
					if (before.get(plan.key) !== plan) {
						state.dirtyPlans.add(plan.key)
						state.gone.delete(plan.key)
					}
					before.delete(plan.key)
				}
				for (const key of before.keys()) {
					state.gone.add(key)
					state.dirtyPlans.delete(key)
				}
			}
			// The box is updated here too, not only by the effect: a save timer
			// that fires before the next render must send this edit.
			state.lineups = lineups
			state.plans = plans
			setEdited({ lineups, plans })
			startTimer()
		},
		[startTimer]
	)

	const setLineup = useCallback((kind: TrialsLineupKind, races: TrialsRaces) => commit({ [kind]: races }), [commit])

	// Leaving the page with a save still waiting: send it on the way out, on
	// the same chain, so its lineup still waits for its plans.
	// useAutoSave drops its timer on unmount without running it.
	useEffect(() => {
		return () => {
			void enqueue().catch(() => undefined)
		}
	}, [enqueue])

	return {
		status: query.isPending && enabled ? "loading" : query.isError ? "error" : "ready",
		lineups: shown.lineups,
		plans: shown.plans,
		saveState: timerIsGoing ? "pending" : requestState,
		refusals,
		plansKeepNotes,
		setLineup,
		commit,
		retry: () => void query.refetch(),
	}
}
