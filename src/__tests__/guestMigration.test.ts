import {
	DEFAULT_GUEST_STATS,
	statsAreDirty,
	mergeCampaignNotes,
	mergeStepUpSelections,
} from '../services/guestMigration'
import { toBannerPayload } from '../services/calculatorFetchCalls'
import type { UserPlannedBanner } from '../types'
import type { BannerUma, BannerSupport } from '../types'

// Minimal nested banner objects — toBannerPayload only reads `.id`.
const umaBanner = { id: 7 } as BannerUma
const supportBanner = { id: 9 } as BannerSupport

beforeEach(() => {
	sessionStorage.clear()
})

// ── statsAreDirty ─────────────────────────────────────────────────────────────

describe('statsAreDirty', () => {
	it('is false for null (guest state never even loaded)', () => {
		expect(statsAreDirty(null)).toBe(false)
	})

	it('is false for untouched defaults', () => {
		expect(statsAreDirty({ ...DEFAULT_GUEST_STATS })).toBe(false)
	})

	it('is true when any scalar field differs', () => {
		expect(statsAreDirty({ ...DEFAULT_GUEST_STATS, uma_ticket: 3 })).toBe(true)
		expect(statsAreDirty({ ...DEFAULT_GUEST_STATS, daily_carat: true })).toBe(true)
	})

	it('is true when a rank is selected (null → id)', () => {
		expect(statsAreDirty({ ...DEFAULT_GUEST_STATS, club_rank: 2 })).toBe(true)
	})

	it('is true when only the balance date is set, and false when an older bundle never had one', () => {
		expect(statsAreDirty({ ...DEFAULT_GUEST_STATS, balances_at: '2026-12-07T18:00:00Z' })).toBe(true)
		const { balances_at: _none, ...older } = DEFAULT_GUEST_STATS
		expect(statsAreDirty(older)).toBe(false)
	})

	it('is true when only hint books are set, and false when an older bundle never had them', () => {
		expect(statsAreDirty({ ...DEFAULT_GUEST_STATS, rare_hint_books: 5 })).toBe(true)
		expect(statsAreDirty({ ...DEFAULT_GUEST_STATS, monthly_shop_books: false })).toBe(true)
		expect(statsAreDirty({ ...DEFAULT_GUEST_STATS, club_point_books: true })).toBe(true)
		const {
			hint_books: _a, hint_textbooks: _b, rare_hint_books: _c, rare_hint_textbooks: _d, monthly_shop_books: _e,
			rainbow_cleat_books: _f, gold_cleat_books: _g, silver_cleat_books: _h, club_point_books: _i, ...older
		} = DEFAULT_GUEST_STATS
		expect(statsAreDirty(older)).toBe(false)
		expect(statsAreDirty({ ...older, current_carat: 1 })).toBe(true)
	})
})

// ── toBannerPayload ───────────────────────────────────────────────────────────

describe('toBannerPayload', () => {
	it('reduces nested banner objects to FK ids and strips tempId', () => {
		const local: UserPlannedBanner = {
			tempId: 123,
			number_of_pulls: 20, reserved_copies: 0,
			banner_uma: umaBanner,
			banner_support: null,
		}

		expect(toBannerPayload([local])).toEqual([
			{ number_of_pulls: 20, reserved_copies: 0, banner_uma: 7, banner_support: null, banner_step_up: null },
		])
	})

	it("carries a row's note through, so every save path sends it", () => {
		const local: UserPlannedBanner = {
			tempId: 5,
			number_of_pulls: 20, reserved_copies: 0,
			note: 'skip if the selector covers her',
			banner_uma: umaBanner,
		}

		expect(toBannerPayload([local])[0].note).toBe('skip if the selector covers her')
	})

	it('keeps id (and user) on saved banners so the PATCH preserves them', () => {
		const saved: UserPlannedBanner = {
			id: 42,
			number_of_pulls: 30, reserved_copies: 0,
			banner_support: supportBanner,
		}

		const [payload] = toBannerPayload([saved])
		expect(payload.id).toBe(42)
		expect(payload.banner_support).toBe(9)
		expect(payload.banner_uma).toBeNull()
	})

	it('drops rows with neither an uma nor a support banner selected', () => {
		const empty: UserPlannedBanner = {
			tempId: 1,
			number_of_pulls: 10, reserved_copies: 0,
			banner_uma: null,
			banner_support: null,
		}

		expect(toBannerPayload([empty])).toEqual([])
	})
})

describe('mergeStepUpSelections', () => {
	const pick = (bannerStepUp: number, slot: number) => ({
		banner_step_up: bannerStepUp,
		uma: 100 + slot,
		support: null,
		slot,
		is_target: false,
		later_pick: null,
	})

	it('keeps the account rows and adds the guest\'s untouched step-ups', () => {
		const merged = mergeStepUpSelections([pick(7, 1)], [pick(8, 1), pick(8, 2)])
		expect(merged.map((s) => s.banner_step_up)).toEqual([7, 8, 8])
	})

	it('drops the guest\'s picks for a step-up the account already has', () => {
		// Concatenating would duplicate slot 1 and trip the server's unique
		// (user, banner_step_up, slot) index, 400ing the whole migration PATCH —
		// stats, banners and purchases with it.
		const merged = mergeStepUpSelections([pick(7, 1)], [pick(7, 1), pick(7, 2)])
		expect(merged).toEqual([pick(7, 1)])
	})

	it('never produces two rows in the same slot of the same step-up', () => {
		const merged = mergeStepUpSelections(
			[pick(7, 1), pick(7, 2)],
			[pick(7, 1), pick(8, 1)]
		)
		const keys = merged.map((s) => `${s.banner_step_up}:${s.slot}`)
		expect(new Set(keys).size).toBe(keys.length)
	})

	it('takes everything from the guest when the account has none', () => {
		const guest = [pick(7, 1), pick(7, 2)]
		expect(mergeStepUpSelections([], guest)).toEqual(guest)
	})
})

describe('mergeCampaignNotes', () => {
	const note = (campaign: number, text: string) => ({ anniversary_event: campaign, note: text })

	it("keeps every note the account has and fills in the guest's for the rest", () => {
		expect(mergeCampaignNotes([note(1, 'account'), note(2, 'account')], [note(2, 'guest'), note(3, 'guest')])).toEqual([
			note(1, 'account'),
			note(2, 'account'),
			note(3, 'guest'),
		])
	})
})
