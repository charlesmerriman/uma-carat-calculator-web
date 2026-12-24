/**
 * The sign-in hand-off for a guest's Team Trials lineups and planned runners
 * (notes/team-trials-plan.md, PR 6): what was laid out on this device while
 * signed out goes into the account, once, when the account's page loads.
 *
 * AN ACCOUNT HAS ONE LINEUP OF EACH KIND, AND A SAVE REPLACES IT WHOLE. So
 * unlike a guest's PvP teams, which are added beside the account's own, a
 * device lineup is sent only into a kind the account has EMPTY (never saved,
 * or saved with nobody in it). Where the account already has one, it is left
 * exactly as it is: the device's copy stays on the device, marked as offered
 * so this runs once, and the player is told, once, where it is.
 *
 * A LINEUP TAKES ITS PLANS WITH IT (notes/team-trials-plan-2.md, PR 5.4).
 * The server refuses a whole lineup that names a plan key it has not seen,
 * so for each lineup that goes, the plans its slots run are PUT first (under
 * the keys the device made: a PUT is an upsert), then the lineup. A plan the
 * server refuses keeps her lineup on the device, to be tried again at the
 * next load; the plans already sent are harmless there, and the retry PUTs
 * them again under the same keys. A plan that a lineup STAYING on the device
 * runs stays there with it (one plan can run in both lineups, so one that
 * went with the other lineup keeps a copy here).
 *
 * A PLAN NO DEVICE LINEUP RUNS (the bench) is added beside the account's own,
 * as a guest's PvP team is: plans are a list keyed by fresh UUIDs, so adding
 * one never replaces anything the account has. One whose key the account
 * already holds (sent with a lineup at an earlier sign-in, and kept here for
 * a lineup that stayed) is the account's now: it leaves the device unsent,
 * so a stale copy never overwrites it. One the server refuses (a race's list
 * at its 30) stays on the device.
 *
 * Every device slot is a plan (the store never keeps a veteran), so the
 * server's own checks are the only ones that can refuse one. A lineup that
 * could not go is said too, at each load it is tried: the board the player
 * just laid out would otherwise be missing without a word.
 */

import type {
	TrialsLineupKind, TrialsLineupPayload, TrialsLineupsPayload, TrialsPlannedRunner, TrialsRaces,
} from "../types/teamTrials"
import { emptyRaces, isEmpty, normaliseRaces } from "../utils/teamTrialsLineup"
import { readGuestTrialsLineups, writeGuestTrialsLineups } from "./guestTeamTrialsStore"

const KINDS: readonly TrialsLineupKind[] = ["current", "goal"]
const NAMES: Record<TrialsLineupKind, string> = { current: "Current lineup", goal: "Goal lineup" }

export interface GuestTrialsImport {
	/**
	 * The account's lineups and plans after the import: what the page should
	 * show. The `account` passed in, the same object, when nothing was saved.
	 */
	lineups: TrialsLineupsPayload
	/** One sentence for the player, or null when nothing happened worth saying. */
	message: string | null
}

/** The page's own writes: one lineup PUT whole, one plan PUT whole (services/teamTrialsQueries.ts). */
export interface GuestTrialsSavers {
	saveLineup: (kind: TrialsLineupKind, races: TrialsRaces) => Promise<TrialsLineupPayload>
	savePlan: (plan: TrialsPlannedRunner) => Promise<TrialsPlannedRunner>
}

/** The plan keys a lineup's slots run. */
function keysOf(races: TrialsRaces): Set<string> {
	return new Set(Object.values(races).flatMap((slots) => slots.flatMap((slot) => (slot?.planned_runner != null ? [slot.planned_runner] : []))))
}

/** "A", "A and B", "A, B and C". */
function listed(items: string[]): string {
	return items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`
}

/**
 * Hand this device's lineups and plans to the account whose lineups are
 * `account`. Resolves with nothing to do, and nothing said, when the device
 * holds nothing.
 */
export async function importGuestTrialsLineups(account: TrialsLineupsPayload, { saveLineup, savePlan }: GuestTrialsSavers): Promise<GuestTrialsImport> {
	const stored = readGuestTrialsLineups()
	if (!stored) return { lineups: account, message: null }

	const lineups: TrialsLineupsPayload = { ...account }
	const added: TrialsLineupKind[] = []
	const left: TrialsLineupKind[] = []
	const failed: TrialsLineupKind[] = []
	const remaining = { current: stored.current, goal: stored.goal, declined: [...stored.declined] }
	// The plans the server now holds from this device, by key, as it answered them.
	const sent = new Map<string, TrialsPlannedRunner>()
	const send = async (plan: TrialsPlannedRunner) => {
		if (!sent.has(plan.key)) sent.set(plan.key, await savePlan(plan))
	}

	for (const kind of KINDS) {
		if (isEmpty(stored[kind]) || stored.declined.includes(kind)) continue
		if (!isEmpty(normaliseRaces(account[kind]?.races))) {
			// The account has its own: never replaced. Offered once, then left alone.
			remaining.declined.push(kind)
			left.push(kind)
			continue
		}
		try {
			// Her plans first (the header comment), then the lineup that runs them.
			const keys = keysOf(stored[kind])
			for (const plan of stored.plans) if (keys.has(plan.key)) await send(plan)
			lineups[kind] = await saveLineup(kind, stored[kind])
			remaining[kind] = emptyRaces()
			added.push(kind)
		} catch {
			// Refused or offline: it stays on the device and is tried at the next load.
			failed.push(kind)
		}
	}

	// The bench: added beside the account's own, plan by plan.
	const run = new Set([...keysOf(stored.current), ...keysOf(stored.goal)])
	const accountHas = new Set((account.planned_runners ?? []).map((plan) => plan.key))
	// Bench plans the account holds already: off the device, never sent (the header comment).
	const theirs = new Set<string>()
	let benchSent = 0
	for (const plan of stored.plans) {
		if (run.has(plan.key)) continue
		if (accountHas.has(plan.key)) {
			theirs.add(plan.key)
			continue
		}
		try {
			await send(plan)
			benchSent += 1
		} catch {
			// A race's list is full, or offline: she stays on the device.
		}
	}

	if (added.length > 0 || left.length > 0 || sent.size > 0 || theirs.size > 0) {
		// What stays: every plan a lineup still on the device runs, and every plan the server did not take.
		const kept = new Set([...keysOf(remaining.current), ...keysOf(remaining.goal)])
		const gone = (key: string) => sent.has(key) || theirs.has(key)
		writeGuestTrialsLineups({ ...remaining, plans: stored.plans.filter((plan) => kept.has(plan.key) || !gone(plan.key)) })
		if (sent.size > 0) {
			const own = (account.planned_runners ?? []).filter((plan) => !sent.has(plan.key))
			lineups.planned_runners = [...own, ...sent.values()]
		}
	}

	const things = added.map((kind) => NAMES[kind])
	if (benchSent > 0) things.push(benchSent === 1 ? "planned runner" : "planned runners")
	const parts: string[] = []
	if (things.length > 0) {
		const plural = things.length > 1 || benchSent > 1
		parts.push(`Your ${listed(things)} from this device ${plural ? "were" : "was"} added to your account.`)
	}
	if (left.length > 0) {
		parts.push(`Your account already has a ${listed(left.map((kind) => NAMES[kind]))}, so the one${left.length > 1 ? "s" : ""} on this device stayed there. Sign out to see ${left.length > 1 ? "them" : "it"}.`)
	}
	if (failed.length > 0) {
		parts.push(`Your ${listed(failed.map((kind) => NAMES[kind]))} from this device ${failed.length > 1 ? "weren't" : "wasn't"} added to your account.`)
	}
	// The same object when the server took nothing, so the page can tell nothing changed.
	return { lineups: added.length > 0 || sent.size > 0 ? lineups : account, message: parts.length > 0 ? parts.join(" ") : null }
}
