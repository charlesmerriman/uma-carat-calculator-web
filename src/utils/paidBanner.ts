import type { BannerStepUp } from "../types"
import type { CalculationConstants } from "../types/constants"
import type { PullCountStatus, StepUpStrategyResult } from "./bannerHelpers"

/**
 * The three kinds of paid banner a "StepUp" row can hold, and everything that
 * differs between them.
 *
 *   step_up  a five-step ladder with ten picks and odds (stepUpLadder.ts)
 *   scout    a 10-pull with a guaranteed ★3 or SSR for one flat price, each
 *            sold once. 3 scouts are 4,500 paid carats and 3 guaranteed cards.
 *   stamp    pulls that collect stamps toward three guaranteed SSRs
 *            (stampBanner.ts). Its number IS pulls, bought five at a time.
 *
 * They share the row type because they share what a row needs: dates, one pool,
 * paid carats only, and a planned number. THIS FILE IS THE ONE PLACE `kind` IS
 * READ. Everything else asks `paidKind()`, `hasLadder()` or `paidUnit()`.
 *
 * Never write "not a scout" for "a step-up": it was true with two kinds, and
 * would have given a Stamp Banner ten picks.
 */
export type PaidKind = NonNullable<BannerStepUp["kind"]>

/** Which cards a paid banner gives: its `card_type`. */
export type PaidPool = BannerStepUp["card_type"]

/** What the kind check reads, so a Timeline summary or an old API's row passes too. */
type HasKind = { kind?: BannerStepUp["kind"] }

/** The word for one, and for many, of what a paid banner's planned number counts. */
export interface PaidUnit {
	one: "step" | "scout" | "pull"
	many: "steps" | "scouts" | "pulls"
	/** The same as a label: "Steps", "Scouts", "Pulls". */
	label: "Steps" | "Scouts" | "Pulls"
}

/** Every word that depends on the kind. A fourth kind doesn't compile without its own. */
const WORDS: Record<PaidKind, { unit: PaidUnit; badge: string; name: string }> = {
	step_up: { unit: { one: "step", many: "steps", label: "Steps" }, badge: "STEP UP", name: "Step-up" },
	scout: { unit: { one: "scout", many: "scouts", label: "Scouts" }, badge: "SCOUT", name: "Paid scouts" },
	stamp: { unit: { one: "pull", many: "pulls", label: "Pulls" }, badge: "STAMP", name: "Stamp Banner" },
}

/**
 * A missing `kind` is a step-up: every paid banner was one before the field
 * existed, and during a deploy the API may not send it yet. So is a row that
 * hasn't picked a banner, and a kind this build has never heard of.
 */
export const paidKind = (banner: HasKind | null | undefined): PaidKind =>
	banner?.kind && banner.kind in WORDS ? banner.kind : "step_up"

/** The one with rounds, ten picks and copies to reserve: a Select Step-Up. */
export const hasLadder = (banner: HasKind | null | undefined): boolean => paidKind(banner) === "step_up"

export const isScout = (banner: HasKind | null | undefined): boolean => paidKind(banner) === "scout"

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

/** What the row's badge says. */
export const paidBadge = (kind: PaidKind): string => WORDS[kind].badge

/** What a list or a search result calls it. */
export const paidName = (banner: HasKind | null | undefined): string => WORDS[paidKind(banner)].name

/**
 * The kinds a list of paid banners holds, in the order they are always named.
 * What the staging area's type filter offers, and whether an open list has to
 * say each option's type at all (with one kind in it, no).
 */
export const paidKindsIn = (banners: HasKind[]): PaidKind[] => {
	const held = new Set(banners.map(paidKind))
	return (Object.keys(WORDS) as PaidKind[]).filter((kind) => held.has(kind))
}

export const paidUnit = (banner: HasKind | null | undefined): PaidUnit => WORDS[paidKind(banner)].unit

/** "1 step", "3 scouts", "130 pulls". */
export const paidCountText = (count: number, banner: HasKind | null | undefined): string => {
	const unit = paidUnit(banner)
	return `${count.toLocaleString()} ${count === 1 ? unit.one : unit.many}`
}

/** The pool as the game writes it: "★3" or "SSR". */
export const poolLabel = (pool: PaidPool): string => (pool === "support" ? "SSR" : "★3")

/**
 * A scout's and a Stamp Banner's carats are counted to the banner's end, but never
 * further than this many days from its start (the team, 2026-10-05): both are bought
 * when they open, and two months of later income would make them look affordable.
 */
export const PAID_COUNT_DAYS = 30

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
