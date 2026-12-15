/**
 * The sign-in hand-off for a guest's Team Trials lineups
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
 * Every device slot is a plan (the store never keeps a veteran), so the
 * server's own checks are the only ones that can refuse it: a lineup it
 * refuses also stays on the device, to be tried again at the next load.
 */

import type { TrialsLineupKind, TrialsLineupPayload, TrialsLineupsPayload, TrialsRaces } from "../types/teamTrials"
import { emptyRaces, isEmpty, normaliseRaces } from "../utils/teamTrialsLineup"
import { readGuestTrialsLineups, writeGuestTrialsLineups } from "./guestTeamTrialsStore"

const KINDS: readonly TrialsLineupKind[] = ["current", "goal"]
const NAMES: Record<TrialsLineupKind, string> = { current: "Current lineup", goal: "Goal lineup" }

export interface GuestTrialsImport {
	/** The account's lineups after the import: what the page should show. */
	lineups: TrialsLineupsPayload
	/** One sentence for the player, or null when nothing happened worth saying. */
	message: string | null
}

/**
 * Hand this device's lineups to the account whose lineups are `account`.
 * `save` is the page's own PUT (one lineup, whole). Resolves with nothing to
 * do, and nothing said, when the device holds no lineup.
 */
export async function importGuestTrialsLineups(
	account: TrialsLineupsPayload,
	save: (kind: TrialsLineupKind, races: TrialsRaces) => Promise<TrialsLineupPayload>
): Promise<GuestTrialsImport> {
	const stored = readGuestTrialsLineups()
	if (!stored) return { lineups: account, message: null }

	const lineups: TrialsLineupsPayload = { ...account }
	const added: TrialsLineupKind[] = []
	const left: TrialsLineupKind[] = []
	const remaining = { current: stored.current, goal: stored.goal, declined: [...stored.declined] }
	for (const kind of KINDS) {
		if (isEmpty(stored[kind]) || stored.declined.includes(kind)) continue
		if (!isEmpty(normaliseRaces(account[kind]?.races))) {
			// The account has its own: never replaced. Offered once, then left alone.
			remaining.declined.push(kind)
			left.push(kind)
			continue
		}
		try {
			lineups[kind] = await save(kind, stored[kind])
			remaining[kind] = emptyRaces()
			added.push(kind)
		} catch {
			// Refused or offline: it stays on the device and is tried at the next load.
		}
	}
	if (added.length > 0 || left.length > 0) writeGuestTrialsLineups(remaining)

	const list = (kinds: TrialsLineupKind[]) => kinds.map((kind) => NAMES[kind]).join(" and ")
	const parts: string[] = []
	if (added.length > 0) parts.push(`Your ${list(added)} from this device ${added.length > 1 ? "were" : "was"} added to your account.`)
	if (left.length > 0) {
		parts.push(`Your account already has a ${list(left)}, so the one${left.length > 1 ? "s" : ""} on this device stayed there. Sign out to see ${left.length > 1 ? "them" : "it"}.`)
	}
	return { lineups, message: parts.length > 0 ? parts.join(" ") : null }
}
