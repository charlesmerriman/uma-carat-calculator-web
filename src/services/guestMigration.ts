/**
 * A guest's default stats, and how a guest's plan merges into an account's.
 * The plan itself is kept on the device: guestPlanStore.ts is the store,
 * guestPlanImport.ts what happens to it at sign-in.
 */

import type { UserCampaignNote, UserStats } from "../types"
import type { StepUpSelectionPayload } from "./calculatorFetchCalls"

/**
 * The stats a guest session starts with. Also the baseline for
 * statsAreDirty(): stats that still equal these defaults are never
 * migrated, so they can't clobber real stats on an existing account.
 */
export const DEFAULT_GUEST_STATS: UserStats = {
	current_carat: 0,
	current_paid_carat: 0,
	uma_ticket: 0,
	support_ticket: 0,
	uma_selector_ticket: 0,
	support_selector_ticket: 0,
	daily_carat: false,
	training_pass: false,
	// On by default to mirror the source sheet (and the backend model default),
	// so guest estimates match the sheet out of the box.
	misc_earnings: true,
	custom_misc_earnings_monthly: null,
	// All four projection toggles ship on, matching the backend model defaults.
	monthly_shop_tickets: true,
	// null = the default purchase, the same as the backend's NULL default.
	shop_uma_tickets_bought: null,
	shop_support_tickets_bought: null,
	spend_tickets_on_banners: true,
	discounted_paid_pulls: true,
	full_price_paid_pulls: true,
	// Off, like the backend: daily pulls on banners outside the plan are opt-in.
	daily_pulls_other_uma_banners: false,
	daily_pulls_other_support_banners: false,
	// Off, and 0 careers: nothing moves until a number is typed.
	careers_enabled: false,
	careers_per_day: 0,
	races_per_career: 0,
	rerolls_per_day: 0,
	reroll_pack: false,
	// Off so planned purchases stay budgeting-only until explicitly opted into,
	// and estimates never move on their own.
	include_purchases_in_projection: false,
	webstore_bonus: false,
	club_rank: null,
	team_trials_rank: null,
	champions_meeting_rank: null,
	league_of_heroes_rank: null,
	ssr_crystals: 0,
	sr_crystals: 0,
	ssr_shards: 0,
	sr_shards: 0,
	hint_books: 0,
	hint_textbooks: 0,
	rare_hint_books: 0,
	rare_hint_textbooks: 0,
	monthly_shop_books: true,
	rainbow_cleat_books: false,
	gold_cleat_books: false,
	silver_cleat_books: false,
	club_point_books: false,
	// The balances are from now, the same as the backend's NULL.
	balances_at: null,
	// Taking part in every race event, the same as the backend's {} default.
	skipped_race_events: {}
}

/**
 * True if the guest actually changed anything from the defaults.
 * Every field is a flat scalar except `skipped_race_events`, which is an object
 * and so can't be compared with `!==` (a fresh `{}` never equals the default's):
 * it counts as changed when it skips anything.
 */
export function statsAreDirty(stats: UserStats | null): boolean {
	if (!stats) return false
	return (Object.keys(DEFAULT_GUEST_STATS) as (keyof UserStats)[]).some((key) =>
		key === "skipped_race_events"
			? Object.values(stats.skipped_race_events ?? {}).some((ids) => ids.length > 0)
			: // A field an older bundle or API never sent is one at its default.
				stats[key] !== undefined && stats[key] !== DEFAULT_GUEST_STATS[key]
	)
}

/**
 * Merge the guest's step-up selections into the account's for the migration PATCH.
 *
 * Per STEP-UP, not per row: the guest's picks for a banner are kept only when
 * the account has none for that banner. Same conflict rule as banners — keep
 * what is saved, add what the guest built — but applied at the banner level
 * because rows here are not independent.
 *
 * That granularity is load-bearing rather than tidy. UserStepUpSelection carries
 * a unique (user, banner_step_up, slot) index, so concatenating two partial
 * selections for the same step-up would collide on slot 1 and the server would
 * reject the WHOLE PATCH — stats, banners and purchases with it — and the user
 * would land on their account with the migration silently failed. Interleaving
 * the two into free slots would be worse still: it would invent a ten-card
 * selection that neither side chose.
 */
export function mergeStepUpSelections(
	account: StepUpSelectionPayload[],
	guest: StepUpSelectionPayload[]
): StepUpSelectionPayload[] {
	const claimed = new Set(account.map((selection) => selection.banner_step_up))
	return [
		...account,
		...guest.filter((selection) => !claimed.has(selection.banner_step_up))
	]
}


/**
 * Merge the guest's campaign notes into the account's for the migration PATCH.
 *
 * Per campaign: where both wrote one, the account's stays. The whole of the
 * account's list is kept because the server deletes the note of any campaign a
 * body leaves out, and refuses a body that names a campaign twice.
 */
export function mergeCampaignNotes(
	account: UserCampaignNote[],
	guest: UserCampaignNote[]
): UserCampaignNote[] {
	const claimed = new Set(account.map((row) => row.anniversary_event))
	return [...account, ...guest.filter((row) => !claimed.has(row.anniversary_event))]
}
