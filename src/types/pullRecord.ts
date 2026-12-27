/**
 * The Collection's Pulls tab: what a player pulled on each banner, and what
 * they got. Mirrors backend/calculatorapi/views/{game_gacha,pull_record}.py;
 * shapes in backend/docs/api-reference.md ("/game-gachas", "/pull-records").
 */

/** A banner in the game's own list: every one since launch, the paid and ticket ones included. */
export interface GameGacha {
	/** The game's banner id. */
	id: number
	/** "other" is a kind the site doesn't know yet: recorded like a rate-up. */
	kind: "rate_up" | "paid_once" | "ticket" | "other"
	card_type: "uma" | "support"
	title: string
	/** Null when the game's own date is from before launch, so not a real one. */
	starts_at: string | null
	ends_at: string | null
	/** Can be pulled on once, ten cards at a time: the paid "scamcha" banners. */
	once_only: boolean
	/** Carats for one pull, and for the daily discounted one; 0 where it has none. */
	pull_cost: number
	daily_cost: number
	/** GAME ids of the rate-ups; empty when the whole pool is on offer. */
	featured: number[]
	/** The site's banner for it, at most one of the two. */
	banner_uma: number | null
	banner_support: number | null
}

export interface PullCounts {
	full_price_pulls: number
	daily_pulls: number
	free_pulls: number
	ticket_pulls: number
}

/** One ★3 or SSR got (★2 and SR too on a ticket banner). */
export interface PulledCard {
	/** The GAME id (`game_id` in the catalogue): an uma's has six digits, a support card's five. */
	card: number
	pulled: number
	/** Got with the 200-pull exchange. */
	exchanged: number
}

/** What a PUT sends: one record, written whole. */
export interface PullRecordContent extends PullCounts {
	cards: PulledCard[]
}

/** Exactly one of `gacha` and `product` (a campaign's selector) is set. */
export interface PullRecord extends PullRecordContent {
	gacha: number | null
	product: number | null
	/** Typed, or from umadump's gacha history. */
	source: "hand" | "file"
	/** What the file's draws cost; null on a typed record. */
	carats: number | null
	updated_at: string
}

/** What POST /pull-records/import answers. */
export interface PullImportOutcome {
	/** `new`: draws added. `typed`: the player's own record, left as it is. */
	banners: Array<{ gacha: number; new: number; typed: boolean }>
	/** Banners the site doesn't have. */
	unknown: number[]
	/** Every record as it is now. */
	records: PullRecord[]
}

/** What a record is OF: how the API addresses one. */
export interface PullTarget {
	kind: "gacha" | "product"
	id: number
}
