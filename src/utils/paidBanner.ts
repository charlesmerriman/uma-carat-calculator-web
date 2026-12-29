import type { BannerStepUp } from "../types"
import type { CalculationConstants } from "../types/constants"
import type { PullCountStatus, StepUpStrategyResult } from "./bannerHelpers"

/**
 * The two kinds of paid banner a "StepUp" row can hold, and everything that
 * differs between them.
 *
 *   step_up  a five-step ladder with ten picks and odds (stepUpLadder.ts)
 *   scout    a 10-pull with a guaranteed ★3 or SSR for one flat price, each
 *            sold once. 3 scouts are 4,500 paid carats and 3 guaranteed cards.
 *
 * They share the row type because they share what a row needs: dates, one pool,
 * paid carats only, and a planned number that isn't pulls. THIS FILE IS THE ONE
 * PLACE `kind` IS READ. Everything else asks `isScout()` or `paidUnit()`, so a
 * third kind has one file to start from.
 */

/** Which cards a paid banner gives: its `card_type`. */
export type PaidPool = BannerStepUp["card_type"]

/** What the kind check reads, so a Timeline summary or an old API's row passes too. */
type HasKind = { kind?: BannerStepUp["kind"] }

/**
 * A missing `kind` is a step-up: every paid banner was one before the field
 * existed, and during a deploy the API may not send it yet.
 */
export const isScout = (banner: HasKind | null | undefined): boolean => banner?.kind === "scout"

/**
 * Which of the pull simulator's rules a paid banner runs on (simulateRow.ts), or
 * null for a kind it has none for: that row then gets no Simulate button. The
 * check is by name, so a new kind is never simulated as a step-up by accident.
 */
export function simulatedKind(banner: HasKind): "step_up" | "scout" | null {
	switch (banner.kind) {
		case undefined:
		case "step_up":
			return "step_up"
		case "scout":
			return "scout"
		default:
			return null
	}
}

/** A scout is one ten-pull, and its last pull is the guaranteed ★3 or SSR. */
export const PULLS_PER_SCOUT = 10

/** The word for one, and for many, of what a paid banner's planned number counts. */
export interface PaidUnit {
	one: "step" | "scout"
	many: "steps" | "scouts"
	/** The same as a label: "Steps", "Scouts". */
	label: "Steps" | "Scouts"
}

const STEP_UNIT: PaidUnit = { one: "step", many: "steps", label: "Steps" }
const SCOUT_UNIT: PaidUnit = { one: "scout", many: "scouts", label: "Scouts" }

/** Steps on a step-up, and on a row that hasn't picked a banner yet; scouts on a scout. */
export const paidUnit = (banner: HasKind | null | undefined): PaidUnit => (isScout(banner) ? SCOUT_UNIT : STEP_UNIT)

/** "1 step", "3 scouts". */
export const paidCountText = (count: number, banner: HasKind | null | undefined): string => {
	const unit = paidUnit(banner)
	return `${count.toLocaleString()} ${count === 1 ? unit.one : unit.many}`
}

/** The pool as the game writes it: "★3" or "SSR". */
export const poolLabel = (pool: PaidPool): string => (pool === "support" ? "SSR" : "★3")

/**
 * A scout's carats are counted to the banner's end, but never further than this
 * many days from its start (the team, 2026-10-05): a scout is something you buy
 * when it opens, and two months of later income would make it look affordable.
 */
export const SCOUT_COUNT_DAYS = 30

export interface ScoutStrategyInput {
	/** Scouts the user planned. Not clamped by the caller. */
	plannedScouts: number
	/** How many the batch sells, each once (`banner_count`). */
	bannerCount: number
	/** Purchased carats available before this banner. A scout takes NOTHING else. */
	paidCarats: number
	constants: CalculationConstants
}

/**
 * The payment strategy for one batch of scouts, in the shape
 * applyStepUpStrategy returns, so the engine reads both the same way.
 *
 * The same two clamps, for the same reasons: what you can BUY is held to what
 * is sold and what you can afford, and what you are CHARGED only to what is
 * sold. With 4,000 paid carats and 3 of 10 scouts planned:
 *
 *   cost 3 x 1,500 = 4,500, balance after -500 (the shortfall is the message)
 *   most possible: 2
 */
export function applyScoutStrategy(input: ScoutStrategyInput): StepUpStrategyResult {
	const { plannedScouts, bannerCount, paidCarats, constants } = input
	const cost = constants.paid_scout_cost
	const sold = Math.max(0, Math.floor(bannerCount))
	// `!(x > 0)` also catches NaN. A price of 0 would divide by zero: everything
	// sold is then affordable.
	const affordable = !(paidCarats > 0) ? 0 : cost > 0 ? Math.floor(paidCarats / cost) : sold
	const charged = Math.min(Math.max(0, Math.floor(plannedScouts)), sold)
	const caratsSpent = charged * cost
	return {
		paidCarats: paidCarats - caratsSpent,
		caratsSpent,
		maxPossibleSteps: Math.min(sold, affordable),
		chargeableSteps: charged,
		stepLabel: String(charged),
	}
}

/**
 * How a planned number of scouts is coloured. Every scout is complete by itself,
 * so any affordable number is "ok": there is no round to stop part-way through.
 */
export function getScoutCountStatus(scouts: number, maxScouts: number): PullCountStatus {
	if (scouts > maxScouts) return "over"
	return scouts > 0 ? "ok" : "neutral"
}

/** What the scouts give for certain, in place of odds: one card each, "3 guaranteed SSR". */
export const guaranteedCardsText = (scouts: number, pool: PaidPool): string => `${scouts} guaranteed ${poolLabel(pool)}`

/**
 * Every paid banner a saved row can point at: the ones on offer, then the ones
 * an editor hid. For resolving an id, never for a list of choices. A guest's
 * row, a shared plan and a posted one hold ids only, and a banner hidden after
 * it was planned must not take the row with it.
 */
export const knownPaidBanners = (data: {
	banner_step_up_data?: BannerStepUp[]
	banner_step_up_hidden_data?: BannerStepUp[]
}): BannerStepUp[] => [...(data.banner_step_up_data ?? []), ...(data.banner_step_up_hidden_data ?? [])]

/** A batch's groups as a list: "Sprint, Mile" is ["Sprint", "Mile"], and nothing is []. */
export const scoutGroups = (banner: { groups?: string }): string[] =>
	(banner.groups ?? "").split(",").map((group) => group.trim()).filter(Boolean)
