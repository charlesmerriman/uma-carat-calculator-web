/**
 * Whose settings the Ledger's engine runs on (notes/data-lab-plan.md,
 * Design 4, "Whose settings").
 *
 * The engine needs an income profile: ranks, and the switches for the paid
 * and optional income. The Ledger offers two, and never a third:
 *
 *   - "My plan": the editor's own, exactly what their Calculator runs on.
 *   - A sample profile typed into the Lab: ranks and switches only, kept on
 *     this device. It is how an editor checks "what does a Class 6 player
 *     see?" without changing their own plan.
 *
 * It never loads another player's settings.
 */

import type { UserStats } from "../../../../types"
import { storedRerollsPerDay } from "../../../../utils/careerExpenses"
import { CAREER_FIELDS } from "../../../carat-calculator/careerFields"

export interface SampleProfile {
	club_rank: number | null
	team_trials_rank: number | null
	champions_meeting_rank: number | null
	league_of_heroes_rank: number | null
	daily_carat: boolean
	training_pass: boolean
	misc_earnings: boolean
	monthly_shop_tickets: boolean
	careers_enabled: boolean
	careers_per_day: number
	races_per_career: number
	rerolls_per_day: number
	reroll_pack: boolean
}

export const EMPTY_SAMPLE: SampleProfile = {
	club_rank: null, team_trials_rank: null, champions_meeting_rank: null, league_of_heroes_rank: null,
	daily_carat: false, training_pass: false, misc_earnings: true, monthly_shop_tickets: false,
	careers_enabled: false, careers_per_day: 0, races_per_career: 0, rerolls_per_day: 0, reroll_pack: false,
}

const STORAGE_KEY = "lab.ledger.sample"

const RANKS = ["club_rank", "team_trials_rank", "champions_meeting_rank", "league_of_heroes_rank"] as const
const SWITCHES = ["daily_carat", "training_pass", "misc_earnings", "monthly_shop_tickets", "careers_enabled", "reroll_pack"] as const

/** The sample kept on this device, or the empty one. Anything unexpected in storage is ignored field by field. */
export function readSample(): SampleProfile {
	try {
		const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")
		if (typeof stored !== "object" || stored === null) return EMPTY_SAMPLE
		const held: Record<string, unknown> = { ...stored }
		held.rerolls_per_day = storedRerollsPerDay(held)
		const sample = { ...EMPTY_SAMPLE }
		for (const key of RANKS) if (typeof held[key] === "number") sample[key] = held[key]
		for (const { key } of CAREER_FIELDS) if (typeof held[key] === "number") sample[key] = held[key]
		for (const key of SWITCHES) if (typeof held[key] === "boolean") sample[key] = held[key]
		return sample
	} catch {
		return EMPTY_SAMPLE
	}
}

export function writeSample(sample: SampleProfile): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(sample))
	} catch {
		// Storage is full or off: the sample lasts as long as the page does.
	}
}

/**
 * The sample as the engine's input. Only what income reads is set; balances
 * are zero (the Ledger shows income, never what is held) and every spending
 * switch is off (nothing here spends).
 */
export function sampleStats(sample: SampleProfile): UserStats {
	return {
		current_carat: 0,
		current_paid_carat: 0,
		uma_ticket: 0,
		support_ticket: 0,
		uma_selector_ticket: 0,
		support_selector_ticket: 0,
		daily_carat: sample.daily_carat,
		training_pass: sample.training_pass,
		misc_earnings: sample.misc_earnings,
		custom_misc_earnings_monthly: null,
		monthly_shop_tickets: sample.monthly_shop_tickets,
		careers_enabled: sample.careers_enabled,
		careers_per_day: sample.careers_per_day,
		races_per_career: sample.races_per_career,
		rerolls_per_day: sample.rerolls_per_day,
		reroll_pack: sample.reroll_pack,
		shop_uma_tickets_bought: null,
		shop_support_tickets_bought: null,
		spend_tickets_on_banners: false,
		discounted_paid_pulls: false,
		full_price_paid_pulls: false,
		include_purchases_in_projection: false,
		webstore_bonus: false,
		club_rank: sample.club_rank,
		team_trials_rank: sample.team_trials_rank,
		champions_meeting_rank: sample.champions_meeting_rank,
		league_of_heroes_rank: sample.league_of_heroes_rank,
		ssr_crystals: 0,
		sr_crystals: 0,
		ssr_shards: 0,
		sr_shards: 0,
		balances_at: null,
	}
}
