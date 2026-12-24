/**
 * How many copies of each rate-up card the player already has, for the odds
 * on the planner's rows (notes/planner-dates-plan.md, Design 4).
 *
 * A support card in the Collection fills its own number in; the odds panel's
 * stepper changes it until the next reload (services/ownedCopiesStore.ts).
 * Three cases start from 0: a guest, an uma (the Collection holds no copy
 * count for one), and a plan with separate resources, which is another game
 * account while the Collection is only the main one's.
 *
 * Called once by CaratCalculator, not per row: the rows stay free of queries,
 * and one place decides whether the Collection is worth asking for at all.
 */

import { useContext, useMemo } from "react"
import { AuthContext } from "../services/AuthContext"
import { editOwnedCopies, resolveOwnedCopies, useOwnedCopiesEdits } from "../services/ownedCopiesStore"
import { useRoster } from "../services/rosterQueries"
import type { UserPlannedBanner } from "../types"
import { allRateUps, plannedBannerTarget } from "../utils/bannerHelpers"
import { cardCopies } from "../utils/roster"

/** The banners whose odds count owned copies; a step-up has its own ladder. */
export type OwnedCopiesKind = "Uma" | "Support"

export interface OwnedCopies {
	/** Copies of a card the odds should count, 0..MAX_COPIES. */
	of: (kind: OwnedCopiesKind, cardId: number) => number
	/** The stepper's change: this visit only, never saved. */
	set: (kind: OwnedCopiesKind, cardId: number, copies: number) => void
}

export function useOwnedCopies(
	plannedBanners: UserPlannedBanner[],
	/** The active plan's own resources ("separate resources"), null when it uses the account's. */
	incomeProfileId: number | null
): OwnedCopies {
	const signedIn = Boolean(useContext(AuthContext)?.isLoggedIn)
	const readsCollection =
		signedIn &&
		incomeProfileId === null &&
		plannedBanners.some((row) => {
			const target = plannedBannerTarget(row)
			return target.type === "Support" && allRateUps(target.banner).length > 0
		})
	const roster = useRoster(readsCollection).data
	const edits = useOwnedCopiesEdits()

	return useMemo(() => {
		// `readsCollection` again: a switched-off query still hands back what
		// another page cached, and that must not reach a separate-resources plan.
		const collection = new Map(
			(readsCollection ? roster?.support_cards ?? [] : []).map((row) => [row.support_card, cardCopies(row)] as const)
		)
		const base = (kind: OwnedCopiesKind, cardId: number): number =>
			kind === "Support" ? collection.get(cardId) ?? 0 : 0
		// Whose copies, then which card: uma and support ids overlap, and a
		// separate-resources plan is another account's box.
		const whose = signedIn ? incomeProfileId ?? "account" : "guest"
		const key = (kind: OwnedCopiesKind, cardId: number): string => `${whose}:${kind}:${cardId}`
		return {
			of: (kind, cardId) => resolveOwnedCopies(edits, key(kind, cardId), base(kind, cardId)),
			set: (kind, cardId, copies) => editOwnedCopies(key(kind, cardId), base(kind, cardId), copies),
		}
	}, [signedIn, readsCollection, roster, edits, incomeProfileId])
}
