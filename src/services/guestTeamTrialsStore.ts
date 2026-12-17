/**
 * A guest's Team Trials lineups (Current and Goal), kept on this device
 * (notes/team-trials-plan.md, PR 6).
 *
 * The same three rules as a guest's PvP teams (services/guestPvpTeamStore.ts)
 * and plan (services/guestPlanStore.ts), for the same reasons:
 *
 *   1. IDS, NEVER OBJECTS. A slot stores the uma's catalogue id, a strategy
 *      and the target evaluation typed for her; names and art come from the
 *      catalogue when the board is drawn.
 *   2. ONLY WHAT WAS LAID OUT WHILE SIGNED OUT. An account's lineups never
 *      land here; useTrialsLineups picks device or server once, at load.
 *   3. LOCALSTORAGE IS NOT DURABLE. Every call is wrapped, a failed write is
 *      reported (writeGuestTrialsLineups returns false), and a damaged slot
 *      costs that slot, never the lineup.
 *
 * A GUEST HAS NO VETERANS, so every slot here is a plan: `trained_uma` is
 * always null and `retrain` always false (a stronger runner is a veteran
 * trained again), whatever storage says. That also keeps a veteran id (which
 * is some account's row) from ever being read off a device and sent at sign-in.
 * The three target letters an earlier build stored are not read (the page
 * stopped using them, notes/team-trials-plan-2.md PR 5).
 *
 * Read field by field, so anything a later bundle (or a hand edit) put in
 * storage stays out of what the page draws and the sign-in import sends.
 */

import type { TrialsLineupKind, TrialsRaces, TrialsSlot, TrialsStyle } from "../types/teamTrials"
import { RACE_SIZE, TARGET_SCORE_MAX, emptyRaces, isEmpty } from "../utils/teamTrialsLineup"
import { TRIALS_RACES, TRIALS_STYLES } from "../utils/teamTrialsRating"

const STORAGE_KEY = "guestTeamTrials.v1"
const KINDS: readonly TrialsLineupKind[] = ["current", "goal"]

export interface GuestTrialsLineups {
	current: TrialsRaces
	goal: TrialsRaces
	/**
	 * Lineups already offered to an account that had its own (services/
	 * guestTrialsImport.ts): they stay on the device, and the sign-in import
	 * neither sends them nor mentions them again.
	 */
	declined: TrialsLineupKind[]
}

interface Envelope extends GuestTrialsLineups {
	version: 1
	savedAt: number
}

const isId = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0

/** A whole number from `low` to `high`, else null. */
function inRange(value: unknown, low: number, high: number): number | null {
	return typeof value === "number" && Number.isInteger(value) && value >= low && value <= high ? value : null
}

function readSlot(raw: unknown): TrialsSlot | null {
	if (typeof raw !== "object" || raw === null) return null
	const row = raw as Record<string, unknown>
	if (!isId(row.uma)) return null
	const style = TRIALS_STYLES.find((entry) => entry.key === row.style)?.key as TrialsStyle | undefined
	if (!style) return null
	return {
		uma: row.uma,
		style,
		// Never read: a guest has no veterans (the header comment).
		trained_uma: null,
		target_score: inRange(row.target_score, 1, TARGET_SCORE_MAX),
		retrain: false,
	}
}

function readRaces(raw: unknown): TrialsRaces {
	const out = emptyRaces()
	if (typeof raw !== "object" || raw === null) return out
	// One uma once in a lineup: the first place to hold her keeps her. (Two
	// outfits of one character need the catalogue to spot; the board trades
	// them on the next edit, and the server refuses the pair at sign-in.)
	const seen = new Set<number>()
	for (const race of TRIALS_RACES) {
		const list = (raw as Record<string, unknown>)[race.key]
		if (!Array.isArray(list)) continue
		for (let index = 0; index < RACE_SIZE; index++) {
			const slot = readSlot(list[index])
			if (!slot || seen.has(slot.uma)) continue
			seen.add(slot.uma)
			out[race.key][index] = slot
		}
	}
	return out
}

/** The lineups on this device, or null when there are none or storage is blocked. */
export function readGuestTrialsLineups(): GuestTrialsLineups | null {
	try {
		const raw = localStorage.getItem(STORAGE_KEY)
		if (!raw) return null
		const parsed: unknown = JSON.parse(raw)
		// An unknown version is left alone: it may be a newer bundle's.
		if (typeof parsed !== "object" || parsed === null || (parsed as Envelope).version !== 1) return null
		const row = parsed as Record<string, unknown>
		const declined = Array.isArray(row.declined) ? KINDS.filter((kind) => (row.declined as unknown[]).includes(kind)) : []
		return { current: readRaces(row.current), goal: readRaces(row.goal), declined }
	} catch {
		return null
	}
}

/**
 * Write the guest's lineups. Returns whether the write LANDED, so the page
 * can tell the guest when this browser won't keep their work. Two empty
 * lineups remove the key instead of storing an empty envelope.
 */
export function writeGuestTrialsLineups(lineups: GuestTrialsLineups): boolean {
	try {
		if (isEmpty(lineups.current) && isEmpty(lineups.goal)) {
			localStorage.removeItem(STORAGE_KEY)
			return true
		}
		// Slot by slot, so only the fields above are ever stored.
		const stored = (races: TrialsRaces): TrialsRaces => {
			const out = emptyRaces()
			for (const race of TRIALS_RACES) {
				for (let index = 0; index < RACE_SIZE; index++) {
					const slot = races[race.key][index]
					out[race.key][index] = slot
						? { uma: slot.uma, style: slot.style, trained_uma: null, target_score: slot.target_score, retrain: false }
						: null
				}
			}
			return out
		}
		const envelope: Envelope = {
			version: 1,
			savedAt: Date.now(),
			current: stored(lineups.current),
			goal: stored(lineups.goal),
			// A declined lineup that has since been emptied has nothing left to decline.
			declined: lineups.declined.filter((kind) => !isEmpty(lineups[kind])),
		}
		localStorage.setItem(STORAGE_KEY, JSON.stringify(envelope))
		return true
	} catch {
		return false
	}
}

/**
 * Watch for ANOTHER TAB changing the lineups (the browser fires `storage`
 * everywhere but the tab that wrote). Returns an unsubscribe function.
 */
export function subscribeToGuestTrialsLineups(listener: () => void): () => void {
	const handleStorage = (event: StorageEvent): void => {
		if (event.key === null || event.key === STORAGE_KEY) listener()
	}
	window.addEventListener("storage", handleStorage)
	return () => window.removeEventListener("storage", handleStorage)
}
