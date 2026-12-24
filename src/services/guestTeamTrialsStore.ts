/**
 * A guest's Team Trials lineups (Current and Goal) and planned runners, kept
 * on this device (notes/team-trials-plan.md, PR 6).
 *
 * The same three rules as a guest's PvP teams (services/guestPvpTeamStore.ts)
 * and plan (services/guestPlanStore.ts), for the same reasons:
 *
 *   1. IDS, NEVER OBJECTS. A slot stores the uma's catalogue id, a strategy,
 *      the target evaluation typed for her and the key of her plan; a plan
 *      its uma, race, strategy, target, note, deck (card ids) and parents
 *      (outfit ids and typed spark ids). Names and art come from the catalogue when
 *      the board is drawn.
 *   2. ONLY WHAT WAS LAID OUT WHILE SIGNED OUT. An account's lineups never
 *      land here; useTrialsLineups picks device or server once, at load.
 *   3. LOCALSTORAGE IS NOT DURABLE. Every call is wrapped, a failed write is
 *      reported (writeGuestTrialsLineups returns false), and a damaged slot or
 *      plan costs that slot or plan, never the lineup.
 *
 * A GUEST HAS NO VETERANS, so every slot here is a plan: `trained_uma` is
 * always null and `retrain` always false (a stronger runner is a veteran
 * trained again), whatever storage says, and a plan's parent is always an
 * outfit with no veteran. That also keeps a veteran id (which is some
 * account's row) from ever being read off a device and sent at sign-in.
 * The three target letters an earlier build stored are not read (the page
 * stopped using them, notes/team-trials-plan-2.md PR 5).
 *
 * PLANNED RUNNERS (notes/team-trials-plan-2.md, PR 5.4 and 5.5) are kept as
 * the server keeps an account's: keyed by the UUIDs the page makes, so the
 * sign-in hand-off can PUT them under the same keys, and capped at the API's
 * 30 a race. A slot's plan key is read only when a plan of that race and uma
 * is here too; otherwise the slot keeps her as a slot of its own, as
 * utils/teamTrialsPlans.ts settlePlans would.
 *
 * Read field by field, so anything a later bundle (or a hand edit) put in
 * storage stays out of what the page draws and the sign-in import sends.
 */

import type {
	TrialsLineupKind, TrialsPlannedCard, TrialsPlannedParent, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle,
} from "../types/teamTrials"
import { RACE_SIZE, TARGET_SCORE_MAX, emptyRaces, isEmpty } from "../utils/teamTrialsLineup"
import { BORROW_SLOT, PLANS_PER_RACE } from "../utils/teamTrialsPlans"
import { TRIALS_RACES, TRIALS_STYLES } from "../utils/teamTrialsRating"
import { NOTE_MAX_LENGTH } from "../utils/trainedUmas"

const STORAGE_KEY = "guestTeamTrials.v1"
const BOARD_KEY = "guestTeamTrials.board"
const KINDS: readonly TrialsLineupKind[] = ["current", "goal"]

export interface GuestTrialsLineups {
	current: TrialsRaces
	goal: TrialsRaces
	/** Every planned runner, every race: the bench and the plans the slots run. */
	plans: readonly TrialsPlannedRunner[]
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

/** The API's cap on one parent's typed sparks (models TEAM_TRIALS_TYPED_SPARKS_MAX). */
const SPARKS_MAX = 30

/** The shape crypto.randomUUID makes: the only keys a plan here ever has. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A whole number from `low` to `high`, else null. */
function inRange(value: unknown, low: number, high: number): number | null {
	return typeof value === "number" && Number.isInteger(value) && value >= low && value <= high ? value : null
}

const readStyle = (value: unknown) => TRIALS_STYLES.find((entry) => entry.key === value)?.key as TrialsStyle | undefined

function readSlot(raw: unknown, race: TrialsRaceKey, plans: readonly TrialsPlannedRunner[]): TrialsSlot | null {
	if (typeof raw !== "object" || raw === null) return null
	const row = raw as Record<string, unknown>
	if (!isId(row.uma)) return null
	const style = readStyle(row.style)
	if (!style) return null
	// Her plan, when the device holds one of this race and uma (the header comment).
	const plan = plans.find((each) => each.key === row.planned_runner && each.race === race && each.uma === row.uma)
	return {
		uma: row.uma,
		// A plan owns her strategy, as on the server.
		style: plan?.style ?? style,
		// Never read: a guest has no veterans (the header comment).
		trained_uma: null,
		// A slot with a plan keeps none of its own: the plan holds it.
		target_score: plan ? null : inRange(row.target_score, 1, TARGET_SCORE_MAX),
		retrain: false,
		planned_runner: plan?.key ?? null,
	}
}

function readCards(raw: unknown): TrialsPlannedCard[] {
	if (!Array.isArray(raw)) return []
	const cards: TrialsPlannedCard[] = []
	for (const entry of raw as unknown[]) {
		if (typeof entry !== "object" || entry === null) continue
		const row = entry as Record<string, unknown>
		const slot = inRange(row.slot, 1, BORROW_SLOT)
		// One card a slot: the first wins.
		if (slot === null || !isId(row.support_card) || cards.some((card) => card.slot === slot)) continue
		cards.push({ slot, support_card: row.support_card })
	}
	return cards.sort((a, b) => a.slot - b.slot)
}

function readParents(raw: unknown, runner: number): TrialsPlannedParent[] {
	if (!Array.isArray(raw)) return []
	const parents: TrialsPlannedParent[] = []
	for (const entry of raw as unknown[]) {
		if (typeof entry !== "object" || entry === null) continue
		const row = entry as Record<string, unknown>
		const position = row.position === 1 || row.position === 2 ? row.position : null
		if (position === null || !isId(row.uma) || row.uma === runner || parents.some((parent) => parent.position === position)) continue
		const sparks = Array.isArray(row.sparks) ? [...new Set((row.sparks as unknown[]).filter(isId))].slice(0, SPARKS_MAX) : []
		// Never a veteran (the header comment): an outfit and the sparks typed for her.
		parents.push({ position, uma: row.uma, trained_uma: null, sparks })
	}
	return parents.sort((a, b) => a.position - b.position)
}

function readPlan(raw: unknown): TrialsPlannedRunner | null {
	if (typeof raw !== "object" || raw === null) return null
	const row = raw as Record<string, unknown>
	const race = TRIALS_RACES.find((entry) => entry.key === row.race)?.key
	const style = readStyle(row.style)
	if (typeof row.key !== "string" || !UUID.test(row.key) || !race || !isId(row.uma) || !style) return null
	return {
		key: row.key,
		race,
		uma: row.uma,
		style,
		target_score: inRange(row.target_score, 1, TARGET_SCORE_MAX),
		order: inRange(row.order, 0, Number.MAX_SAFE_INTEGER) ?? 0,
		// The server's to set; nothing on the page reads it.
		updated_at: "",
		cards: readCards(row.cards),
		parents: readParents(row.parents, row.uma),
		// Cut to the API's length, so a note can never be what refuses her at sign-in.
		...(typeof row.note === "string" ? { note: row.note.slice(0, NOTE_MAX_LENGTH) } : {}),
	}
}

/** Every readable plan, each key once, at most the API's cap a race (the first in bench order stay). */
function readPlans(raw: unknown): TrialsPlannedRunner[] {
	if (!Array.isArray(raw)) return []
	const plans: TrialsPlannedRunner[] = []
	for (const entry of raw as unknown[]) {
		const plan = readPlan(entry)
		if (plan && !plans.some((each) => each.key === plan.key)) plans.push(plan)
	}
	return TRIALS_RACES.flatMap((race) =>
		plans.filter((plan) => plan.race === race.key).sort((a, b) => a.order - b.order).slice(0, PLANS_PER_RACE)
	)
}

function readRaces(raw: unknown, plans: readonly TrialsPlannedRunner[]): TrialsRaces {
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
			const slot = readSlot(list[index], race.key, plans)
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
		// An envelope from before plans has none.
		const plans = readPlans(row.plans)
		return { current: readRaces(row.current, plans), goal: readRaces(row.goal, plans), plans, declined }
	} catch {
		return null
	}
}

/**
 * Write the guest's lineups and plans. Returns whether the write LANDED, so
 * the page can tell the guest when this browser won't keep their work. Two
 * empty lineups and no plans remove the key instead of storing an empty
 * envelope.
 */
export function writeGuestTrialsLineups(lineups: GuestTrialsLineups): boolean {
	try {
		if (isEmpty(lineups.current) && isEmpty(lineups.goal) && lineups.plans.length === 0) {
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
						? { uma: slot.uma, style: slot.style, trained_uma: null, target_score: slot.target_score, retrain: false, planned_runner: slot.planned_runner }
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
			// Plan by plan, the same way: no veteran, no server time.
			plans: lineups.plans.map((plan) => ({
				key: plan.key,
				race: plan.race,
				uma: plan.uma,
				style: plan.style,
				target_score: plan.target_score,
				order: plan.order,
				updated_at: "",
				cards: plan.cards.map((card) => ({ slot: card.slot, support_card: card.support_card })),
				parents: plan.parents.map((parent) => ({ position: parent.position, uma: parent.uma, trained_uma: null, sparks: parent.sparks ?? [] })),
				...(plan.note !== undefined ? { note: plan.note } : {}),
			})),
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

/**
 * The lineup a guest's board opens on: the Goal, unless this guest last
 * switched to Current. A guest's runners are all plans, and a plan counts only
 * on the Goal, so Current would greet them with a Team Rank of 0.
 */
export function readGuestTrialsBoard(): TrialsLineupKind {
	try {
		return localStorage.getItem(BOARD_KEY) === "current" ? "current" : "goal"
	} catch {
		return "goal"
	}
}

/** Keep the guest's own switch for their next visit. */
export function rememberGuestTrialsBoard(kind: TrialsLineupKind): void {
	try {
		if (kind === "current") localStorage.setItem(BOARD_KEY, kind)
		else localStorage.removeItem(BOARD_KEY)
	} catch {
		// Storage blocked: the switch holds until the page is left.
	}
}
