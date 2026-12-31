/**
 * Signing in on a device that has a guest plan: move that plan into the account.
 *
 * Runs once per load, from CalculatorProvider, on the raw /calculator-data
 * payload and BEFORE any state is set, so auto-save cannot race it.
 *
 * WHAT GOES WHERE. "A plan holds choices, the account holds facts" decides it:
 *
 *   | The account                    | Rows                      | Stats, purchases | Step-up picks    | Campaign notes     |
 *   |--------------------------------|---------------------------|------------------|------------------|--------------------|
 *   | is empty (new sign-up)         | into its one plan         | the guest's      | the guest's      | merged per campaign|
 *   | has data                       | a NEW plan, not opened    | the account's    | merged per banner| merged per campaign|
 *   | has data and no room (limits)  | left on the device        | the account's    | the account's    | the account's      |
 *
 * The umas marked on Legend Races and their Star Pieces are in no column: they
 * belong to the account and not to a plan, so they go first and in saves of
 * their own (moveMarks, moveStarPieces).
 *
 * "Merged" never replaces anything: the guest's fills a banner or campaign the
 * account has nothing for. A note is the guest's own words and changes no
 * number, so it is carried in the one case purchases are dropped.
 *
 * The middle row is the reason this file exists. The old rule appended the
 * guest's rows to the active plan and let edited guest stats overwrite the
 * account's. That was fine for a handoff at most an hour old that the person had
 * just asked to save. A plan kept on a device can be weeks old:
 *
 *   Sep 1   plans on a work PC as a guest: 5,000 carats, 4 rows
 *   Sep 30  the account, used at home all month, says 41,000 carats, 9 rows
 *   Oct 1   signs in on the work PC
 *
 * Appending would add 4 stale rows (some duplicating the 9) and set the
 * account back to 5,000 carats. Rows are choices and can sit in a plan of their
 * own without changing a number anywhere else; stats are facts, and the
 * account's are the ones the person has been keeping up to date.
 *
 * THE DEVICE COPY OUTLIVES A FAILURE. It is cleared only once the server has
 * confirmed. A 5xx or a dropped connection keeps it for the next load; a 4xx
 * (the server refused the body) keeps it too but marks it so it is not offered
 * again until the guest changes it. See GuestPlan.importBlocked.
 */

import { toast } from "sonner"
import { FREE_LIMITS } from "../hooks/useLimit"
import type { CalculatorData, PlanWithRows, StarPieceRow, StarPieces, UserCampaignNote } from "../types"
import { deleteForRoom, plansFullIn, type PlansFull } from "../utils/planLimit"
import { mergedRows } from "../utils/starPieceQueue"
import {
	initialCalculatorDataFetch,
	readCalculatorData,
	refusedNotes,
	toBannerPayload,
	toPurchasePayload,
	toStepUpSelectionPayload,
	userCalculatorDataPatch
} from "./calculatorFetchCalls"
import {
	mergeCampaignNotes,
	mergeStepUpSelections,
	statsAreDirty
} from "./guestMigration"
import {
	blockGuestPlanImport,
	clearGuestPlan,
	forgetGuestLegendRaceMarks,
	guestPlanToState,
	readGuestNotePass,
	readGuestPlan,
	writeGuestPlan,
	writeGuestStarPieces
} from "./guestPlanStore"
import { planCreate, planDelete } from "./planFetchCalls"
import { toastPlansFull } from "./plansFullToast"
import { starPiecesPut } from "./starPieceFetchCalls"

/** The name the device's rows arrive under when the account already has a plan. */
export const IMPORTED_PLAN_NAME = "From this device"

// One notice per tab session when the account has no room for another plan. The
// import is retried on every load (the person may have deleted a plan since),
// and a toast on every one of those loads would be nagging.
const CAP_NOTICE_KEY = "guestPlanCapNotice"

function capNoticeAlreadyShown(): boolean {
	try {
		if (sessionStorage.getItem(CAP_NOTICE_KEY)) return true
		sessionStorage.setItem(CAP_NOTICE_KEY, "1")
		return false
	} catch {
		return false
	}
}

/** The numbers when the account was refused a plan for having no room, else null. */
async function noRoom(refused: Response, count: number): Promise<PlansFull | null> {
	const full = plansFullIn(await refused.json().catch(() => null))
	if (full !== null || refused.status !== 400 || count < FREE_LIMITS.plans) return full
	// An API from before the numbers: five for everyone.
	return { count, limit: FREE_LIMITS.plans, highest: FREE_LIMITS.plans }
}

/**
 * Add the device's marked umas to the account's. Returns the payload with both,
 * or as it was when they couldn't go, in which case they wait on the device.
 *
 * In a save of their own so that nothing about the PLAN can hold them back: a
 * plan the server refused, or one the account has no room for, stays on the
 * device for weeks. Nor can they hold it back, so a failure here is silent and
 * is offered again on the next load.
 */
async function moveMarks(data: CalculatorData, marks: number[]): Promise<CalculatorData> {
	const account = data.user_legend_race_mark_data
	// Undefined is an API from before marks, which would drop them unsaid.
	if (marks.length === 0 || account === undefined) return data
	const merged = [...new Set([...account, ...marks])]
	if (merged.length > account.length) {
		const saved = await userCalculatorDataPatch(
			data.active_plan_id ?? null, null, null, null, null, null, null, merged
		).then((response) => response.ok, () => false)
		if (!saved) return data
	}
	forgetGuestLegendRaceMarks()
	return { ...data, user_legend_race_mark_data: merged }
}

/**
 * Add the device's Star Piece counts, goals and order to the account's, in the
 * same way and for the same reasons as moveMarks. After it, because a mark that
 * came from the device starts her count again (mergedRows).
 */
async function moveStarPieces(data: CalculatorData, device: StarPieceRow[], markedBefore: number[]): Promise<CalculatorData> {
	const account = data.user_star_piece_data
	if (device.length === 0 || account === undefined) return data
	const { star_pieces_to_star_4: star4, star_pieces_to_star_5: star5 } = data.calculation_constants ?? {}
	// The API refuses the whole list for a star nobody is offered any more.
	const rows = device.map((row): StarPieceRow =>
		row.goal_kind === "star" && (row.goal === 4 ? star4 : star5) == null ? { ...row, goal_kind: "unlock", goal: null } : row
	)
	const before = new Set(markedBefore)
	const joined = new Set((data.user_legend_race_mark_data ?? []).filter((uma) => !before.has(uma)))
	const merge = ({ version, rows: theirs }: StarPieces): StarPieces => ({ version, rows: mergedRows(theirs, rows, joined, new Date()) })
	try {
		let response = await starPiecesPut(merge(account))
		// Saved from somewhere else since this page asked for them.
		if (response.status === 409) response = await starPiecesPut(merge(((await response.json()) as { current: StarPieces }).current))
		if (!response.ok) return data
		const saved = (await response.json()) as StarPieces
		writeGuestStarPieces([])
		return { ...data, user_star_piece_data: saved }
	} catch {
		return data
	}
}

/**
 * Import the device's plan, if there is one, and return the payload the
 * provider should render: re-fetched after a successful import so the new rows
 * carry real ids, otherwise `data` as it was given.
 *
 * Never throws for a failed import; it toasts and returns `data`. It rethrows
 * only an AbortError, which is the provider's own cleanup cancelling the load.
 */
export async function importGuestPlan(
	loaded: CalculatorData,
	signal: AbortSignal
): Promise<CalculatorData> {
	const source = readGuestPlan()
	if (!source) return loaded
	const data = await moveStarPieces(
		await moveMarks(loaded, source.legendRaceMarks ?? []),
		source.starPieces ?? [],
		loaded.user_legend_race_mark_data ?? []
	)
	if (source.importBlocked) return data

	// Through guestPlanToState and back out: that is what drops a row whose
	// banner or product has left the catalogue since it was stored. One id the
	// server does not know would 400 the whole body.
	const state = guestPlanToState(source, data)
	const stats = statsAreDirty(state.stats) ? state.stats : null
	const banners = toBannerPayload(state.banners)
	const purchases = toPurchasePayload(state.purchases)
	const selections = toStepUpSelectionPayload(state.stepUpSelections)
	const notes = state.campaignNotes
	const notePass = readGuestNotePass()

	// Called once the server has everything it can take. An API from before
	// campaign notes can't take those, so they stay on the device by themselves
	// until a visit that finds one that can. So do marks and Star Pieces that couldn't move.
	const forget = (): void => {
		const keptNotes = data.user_campaign_note_data === undefined ? notes : []
		const { legendRaceMarks: keptMarks = [], starPieces: keptPieces = [] } = readGuestPlan() ?? {}
		if ([keptNotes, keptMarks, keptPieces].some((kept) => kept.length > 0)) writeGuestPlan(null, [], [], [], keptNotes, keptMarks, keptPieces)
		else clearGuestPlan()
	}
	// The body's notes: `account` is the block being written to. null leaves
	// them out of the save, which is all a guest without notes needs.
	const withNotes = (account: UserCampaignNote[] | undefined): UserCampaignNote[] | null =>
		account === undefined || notes.length === 0 ? null : mergeCampaignNotes(account, notes)

	if (
		!stats &&
		banners.length === 0 &&
		purchases.length === 0 &&
		selections.length === 0 &&
		withNotes(data.user_campaign_note_data) === null
	) {
		forget()
		return data
	}

	const accountSelections = toStepUpSelectionPayload(data.user_step_up_selection_data ?? [])
	const accountPurchases = data.user_planned_purchase_data ?? []
	const accountPlans = data.user_plans ?? []
	const activePlanId = data.active_plan_id ?? null
	// "Empty" is judged on what a person would miss: rows and purchases. Stats
	// are left out on purpose. Comparing them against the guest defaults would
	// send a brand-new account down the "has data" path the day a server
	// default and DEFAULT_GUEST_STATS drift apart.
	const accountIsEmpty =
		accountPlans.length <= 1 &&
		data.user_planned_banner_data.length === 0 &&
		accountPurchases.length === 0

	let createdPlanId: number | null = null
	let successMessage = "Your plan from this device is now saved to your account."
	try {
		let response: Response
		if (accountIsEmpty || activePlanId === null) {
			// Everything the guest built, into the account's one plan. The
			// account's own rows are resent WITH their ids because the server
			// deletes whatever a body omits. (`activePlanId === null` is an API
			// from before plans existed: one plan, nothing else to choose.)
			response = await userCalculatorDataPatch(
				activePlanId,
				stats,
				[...toBannerPayload(data.user_planned_banner_data), ...banners],
				[...toPurchasePayload(accountPurchases), ...purchases],
				// Per step-up, not concatenated: two partial selections for one
				// banner collide on the unique slot index and 400 the lot.
				mergeStepUpSelections(accountSelections, selections),
				withNotes(data.user_campaign_note_data),
				notePass
			)
		} else if (banners.length === 0) {
			// Only facts on the device, and the account's facts win. The picks
			// and notes are still worth carrying: they change no number and only
			// fill banners and campaigns the account has none for.
			const mergedNotes = withNotes(data.user_campaign_note_data)
			if (selections.length === 0 && mergedNotes === null) {
				forget()
				return data
			}
			response = await userCalculatorDataPatch(
				activePlanId,
				null,
				null,
				null,
				selections.length > 0 ? mergeStepUpSelections(accountSelections, selections) : null,
				mergedNotes
			)
			successMessage = ""
		} else {
			const created = await planCreate(IMPORTED_PLAN_NAME)
			if (created.ok) {
				const createdPlan = (await created.json()) as PlanWithRows
				createdPlanId = createdPlan.plan.id
				// Stats and purchases are OMITTED, not sent empty: the purchases
				// in `data` are the ACTIVE plan's (which may read its own stats
				// block), not this new plan's, so resending them here could
				// write one block's purchases over another's. The notes merge
				// into the ones the new plan's own answer carries, never `data`'s.
				response = await userCalculatorDataPatch(
					createdPlanId,
					null,
					banners,
					null,
					selections.length > 0
						? mergeStepUpSelections(accountSelections, selections)
						: null,
					withNotes(createdPlan.user_campaign_note_data),
					notePass
				)
				successMessage = `We added the plan from this device to your account. It is in your plans as "${IMPORTED_PLAN_NAME}".`
			} else {
				// No room is no fault of the plan's, so it is not marked: it waits
				// here and is offered again on the next load.
				const full = await noRoom(created, accountPlans.length)
				if (full !== null) {
					if (!capNoticeAlreadyShown()) {
						toastPlansFull(full, `${deleteForRoom(full)} and reload to bring in the plan on this device.`)
					}
					return data
				}
				response = created
			}
		}

		if (response.ok) {
			// Everything landed but a note too long for this account, which only
			// a damaged or missing note pass can cause. The device copy is the
			// one place that text still is, so it stays, and is not offered again.
			if (await refusedNotes(response)) {
				blockGuestPlanImport()
				toast.error("A note on this device was too long to add. It is still here when you sign out.")
			} else {
				forget()
			}
			if (successMessage) toast.success(successMessage)
			// Re-fetch so the imported rows come back with real database ids
			// and the new plan is in the plan list.
			const refreshed = await initialCalculatorDataFetch(signal)
			return refreshed.ok ? await readCalculatorData(refreshed) : data
		}

		// The plan was created but its rows were refused. Left alone it would
		// be an empty "From this device" tab, and one more on every retry.
		if (createdPlanId !== null) await planDelete(createdPlanId).catch(() => undefined)

		if (response.status < 500) {
			// 4xx: the same body would fail on every load. Keep the plan on the
			// device, stop offering it.
			blockGuestPlanImport()
			toast.error(
				"Couldn't add the plan from this device to your account. It is still here when you sign out."
			)
		} else {
			toast.error("Couldn't add the plan from this device right now. We'll try again on your next visit.")
		}
	} catch (error: unknown) {
		if (error instanceof Error && error.name === "AbortError") throw error
		if (createdPlanId !== null) await planDelete(createdPlanId).catch(() => undefined)
		toast.error("Couldn't add the plan from this device right now. We'll try again on your next visit.")
	}
	return data
}
