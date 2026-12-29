import type { PullResult } from "../../../utils/pullSimulator"
import type { RowRun } from "../../../utils/simulateRow"

/**
 * How big a moment one pull is. Only the drawing reads this.
 *
 *   yours   the card the row is about, or the second one of a two-card row, at
 *           any rarity: the one the player came for
 *   top     any other SSR or ★3, a rate-up the row isn't about included
 *   middle  an SR or ★2
 *   low     an R or ★1
 *   blank   nothing is known about the pull, but that it was no SSR (no pool)
 */
export type PullTier = "yours" | "top" | "middle" | "low" | "blank"

const BY_RARITY: Record<number, PullTier> = { 3: "top", 2: "middle", 1: "low" }

export function pullTier(result: PullResult, { first, second, cards }: Pick<RowRun, "first" | "second" | "cards">): PullTier {
	if (typeof result === "number") {
		if (result === first?.id || result === second?.id) return "yours"
		return BY_RARITY[cards.find((card) => card.id === result)?.rarity ?? 3] ?? "low"
	}
	if (typeof result === "object") return BY_RARITY[result.rarity] ?? "low"
	return result === "other" ? "top" : result === "sr" ? "middle" : result === "r" ? "low" : "blank"
}

/** Whether a pull is held face down until the rest are turned. */
export const isHeld = (tier: PullTier | null): boolean => tier === "yours" || tier === "top"
