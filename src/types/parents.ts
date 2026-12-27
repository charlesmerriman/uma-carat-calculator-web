/**
 * The parents and grandparents planned for an uma: a Team Trials planned
 * runner's two, or a My team uma's six (notes/pvp-parents-plan.md). Who may
 * stand where, and what they pass on: utils/parents.ts.
 */

/** The two parents' places. */
export type ParentPosition = 1 | 2
/** Parent 1's own two parents (11, 12) and parent 2's (21, 22). */
export type GrandparentPosition = 11 | 12 | 21 | 22
export type LegacyPosition = ParentPosition | GrandparentPosition

/** One planned parent or grandparent, on the wire and on the device. */
export interface PlannedParent<Position extends LegacyPosition = LegacyPosition> {
	position: Position
	uma: number
	/** The player's veteran of this outfit, or null. */
	trained_uma: number | null
	/**
	 * The game's spark ids the player typed for her (utils/typedSparks.ts).
	 * Empty on a linked veteran, whose sparks come from her file. Optional: a
	 * parent made before the field, or by a picker that doesn't set it, has
	 * none. A Team Trials save without the key keeps what the server holds for
	 * the same outfit in the same place.
	 */
	sparks?: number[]
}
