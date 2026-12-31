/** What an uma's Star Pieces are for: unlocking her, a star level, or a count of the player's own. */
export type StarPieceGoalKind = "unlock" | "star" | "number"

/**
 * One uma's Star Pieces, as the player keeps them. The API's shape both ways
 * (`user_star_piece_data`, `PUT /star-pieces`) and the guest store's.
 */
export interface StarPieceRow {
	/** `Uma.id`, the exact outfit, as her mark names her. */
	uma: number
	/** What she had at `pieces_at`. Both null: no count typed, only a goal or a place in the order. */
	pieces: number | null
	pieces_at: string | null
	goal_kind: StarPieceGoalKind
	/** Null for `unlock`, 4 or 5 for `star` (the star, never its cost), the count for `number`. */
	goal: number | null
}

/** The account's rows in the player's order, unmarked umas included, with the version a save must name. */
export interface StarPieces {
	version: number
	rows: StarPieceRow[]
}
