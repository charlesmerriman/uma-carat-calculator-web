/**
 * The income ledger — the flat, date-sorted timeline the projection queries.
 *
 * Mirrors `IncomeLedgerRowSerializer` in `backend/calculatorapi/views/ledger.py`;
 * see `backend/docs/api-reference.md` for the field-by-field contract.
 */

/**
 * Which model a row came from. A real discriminated-union tag owned by the
 * backend, not a structural guess — `champions_meeting` and `league_of_heroes`
 * rows are field-identical, so nothing distinguishes them but this.
 */
export type LedgerRowKind = "event" | "champions_meeting" | "league_of_heroes"

export interface IncomeLedgerRow {
	/**
	 * ISO instant the reward lands: an event's start; for a race event, its end
	 * MINUS that kind's lead time. A Champions Meeting settles its placements
	 * 24h before its window closes, so this deliberately sits a day ahead of the
	 * end date the Timeline card shows. The backend owns that offset
	 * (`RACE_REWARD_LEAD_TIME`); never re-apply it here.
	 */
	date: string
	kind: LedgerRowKind
	/** Primary key within `kind` — NOT unique across the ledger. */
	source_id: number
	name: string
	is_predicted: boolean
	/**
	 * Which race event this is (its `cm_number` / `loh_number`), and null on
	 * `event` rows. The engine needs it because what a rank pays depends on
	 * the event's number (`raceRewardAmount` in utils/incomeLedger). Absent on a
	 * response from an API older than the field, so read it with `== null`,
	 * which covers both.
	 */
	event_number: number | null
	/**
	 * The instants a race event pays, one per payout day (5 for a CM, 8 for
	 * an LoH; backend `race_payouts.py`), the last equal to `date`. Empty on
	 * `event` rows, absent from an API older than the field: both mean
	 * "everything at `date`".
	 */
	payouts?: string[]
	/**
	 * When a race event pays the rank's gacha tickets, and its shards: a CM
	 * both on day 4, an LoH shards on day 3 and tickets on day 4 (backend
	 * `race_payouts.ITEM_PAYOUT_DAYS`), each one of `payouts`. Null on `event`
	 * rows, absent from an API older than the fields: both mean "at `date`".
	 */
	tickets_at?: string | null
	shards_at?: string | null
	/**
	 * On an event row: the event's kind, and on a multi-day event the carats
	 * each of `payouts` brings (backend `reward_schedule.py`). `carats` is then
	 * the WHOLE event. Null / [] / absent otherwise, which means "all of
	 * `carats` at `date`".
	 */
	event_kind?: string | null
	day_carats?: number[]
	/**
	 * Never served: what the player's CM Runs say this Champions Meeting paid
	 * them, put on by utils/raceResults. One amount per `payouts`, null where it
	 * isn't known and the picked finish counts instead; the tickets are null until
	 * the Finals are logged. Absent on a meeting with nothing logged in full.
	 */
	logged_carats?: ReadonlyArray<number | null>
	logged_tickets?: { uma: number; support: number } | null

	/** Lump carats on `date`. */
	carats: number
	uma_tickets: number
	support_tickets: number
	ssr_shards: number
	ssr_crystals: number
	sr_shards: number
	sr_crystals: number
	/**
	 * The hint books the event pays on `date`, as [Book, Textbook, Rare Book,
	 * Rare Textbook] (utils/hintBooks). Null on the rows that pay none, which is
	 * most of them, and absent from an API older than the field.
	 */
	hint_books?: number[] | null
}

/**
 * A ledger row with its dates parsed once.
 *
 * The engine scans the ledger once per planned banner, so re-parsing ~235 date
 * strings on every pass is work the caller can do a single time up front.
 */
export interface ParsedLedgerRow extends IncomeLedgerRow {
	parsedDate: Date
	/** `payouts` parsed; `[parsedDate]` when the row has none. */
	parsedPayouts: Date[]
	/** `tickets_at` / `shards_at` parsed; `parsedDate` when the row has none. */
	parsedTicketsAt: Date
	parsedShardsAt: Date
}

/** Hint books given once, on the row's `start`. Every other source repeats. */
export type HintBookOneOff = "shop_club_once" | "transfer_event" | "monies_shop" | "outing" | "daily_race"

/**
 * One step of the hint books no event pays: what a monthly shop sells, what
 * the Training Pass or a week's transfer requests give, or a one-off. Mirrors `stock_payload()` in
 * `backend/calculatorapi/hint_book_stock.py`.
 *
 * Except a one-off, a step is in force from `start` until the same source's next one. A null
 * start is "from the beginning". `pass_paid` comes ON TOP of `pass_free`.
 */
export interface HintBookStockStep {
	source:
		| "shop" | "shop_rainbow" | "shop_gold" | "shop_silver" | "shop_club"
		| "pass_free" | "pass_paid" | "transfers" | HintBookOneOff
	start: string | null
	hint_book_amount: number
	hint_textbook_amount: number
	rare_hint_book_amount: number
	rare_hint_textbook_amount: number
}
