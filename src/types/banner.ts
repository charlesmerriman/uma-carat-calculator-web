/**
 * Banner-related type definitions.
 *
 * TYPESCRIPT CONCEPT: Interfaces vs Types
 * We use `interface` here because these represent object shapes coming from the API.
 * Interfaces are preferred for object shapes because they give better error messages
 * and can be extended later. Use `type` for unions, intersections, or aliases.
 */

import type { AttachedAnniversaryEvent } from "./anniversary"
import type { PortraitLayers } from "./portraitLayers"

/**
 * What kind of banner window a BannerTimeline is — the backend's
 * `BannerCategory` TextChoices, mirroring the source sheet's "Banner Type"
 * column so the two can be diffed.
 *
 * NOT to be confused with "banner type", which throughout the planner means
 * Uma-vs-Support (`initialBannerType`, `bannerKey`, `banner-type-tab--uma`).
 * Category is a different axis entirely and the two names must stay distinct.
 *
 * Drives presentation only: the timeline card's chrome and the category
 * filter. Never the pull maths.
 */
export type BannerCategory =
	| "standard"
	| "race_prep_support"
	| "golden_week_revival"
	| "rerun"

/** Represents a time window during which banners are available for pulling.
 *
 * `start_date`/`end_date` are the RESOLVED global dates: the confirmed global
 * dates when available, otherwise dates predicted from the JP schedule by the
 * backend. `is_predicted` is true when they're an estimate. The raw jp and
 * global date fields are exposed for reference (the global dates are null
 * until a banner is confirmed).
 */
export interface BannerTimeline {
	id: number
	name: string
	banner_category: BannerCategory
	start_date: string
	end_date: string
	is_predicted: boolean
	jp_start_date: string | null
	jp_end_date: string | null
	global_start_date: string | null
	global_end_date: string | null
	// Manual correction applied on top of the prediction, for when global slips
	// its schedule. `schedule_offset_days` is this row's own value (set in the
	// Django admin); `applied_offset_days` is the running total — its own plus
	// every offset earlier in the calendar — already baked into start_date and
	// end_date above. Both are 0 on confirmed rows. Diagnostic only: the dates
	// are complete without them.
	schedule_offset_days: number
	applied_offset_days: number
	// The API also sends a banner's relative offset here; only the Timeline's
	// type (BannerTimelineForViewing) declares it, since nothing reads it off
	// this one. `applied_offset_days` can be a decimal once a rule reaches it.
	image: string
}

/** Which of a banner's dates a relative offset counts from or places. */
export type OffsetPoint = "start" | "end"

/**
 * The card's earliest JP banner appearance, which is what selector eligibility
 * is judged on: a selector may only take cards whose first_jp_date is on or
 * before its cutoff. Derived server-side, never stored.
 *
 * Null means the card has never been featured on a banner in our data — treat
 * that as UNKNOWN, not "ancient". Eligibility refuses null under a real cutoff.
 */
interface JpDated {
	first_jp_date: string | null
}

/** An individual uma (horse girl character) that can appear on a banner */
export interface Uma extends JpDated {
	id: number
	name: string
	image: string
	/**
	 * The borderless cut when there is one, else the bordered art (the API's
	 * Uma.portrait). What FramedUma draws inside the site's own frame; `image`
	 * keeps the game's bordered card art. Optional only for fixtures written
	 * before it existed: the API always sends it.
	 */
	portrait?: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	admin_comments: string
	recommendation: string
	/**
	 * The card's public one-liner ("Great pace parent"), shown as an overlay on
	 * its Timeline tile on hover, keyboard focus or tap. Card-level, unlike
	 * `recommendation`, which is per banner. "" means none, and the tile then
	 * renders exactly as it would without the field.
	 */
	purpose: string
	/**
	 * The INTRINSIC selector gates, stored server-side rather than derived —
	 * both of these units sit on ordinary banners and are indistinguishable
	 * from a selectable one from the client's side.
	 *
	 * Unlike `first_jp_date` these are independent of any cutoff and bite even
	 * under an unrestricted (null) one. Never read them directly; go through
	 * `isCardSelectable` in utils/selectorTickets.
	 */
	is_time_limited: boolean
	is_three_star: boolean
	/**
	 * The game's star count (1..3), for the rate-up rule: a featured ★2 is
	 * 2.25%, not 0.75%. Null until imported and absent on an older API; both
	 * read as ★3, the same default `is_three_star` applies. Read rates through
	 * utils/rateUpRates.ts, never this directly.
	 */
	rarity?: number | null
	/**
	 * The game's id, the key of its Encyclopedia page (utils/encyclopediaRoutes).
	 * Null until imported; optional for a frontend deployed ahead of the API.
	 */
	game_id?: number | null
}

/**
 * A support card that can appear on a banner.
 *
 * Deliberately has no `is_time_limited` / `is_three_star`: those flags are
 * uma-side. A support card is gated on its cutoff date and on `rarity`
 * (a selector grants only an SSR; see `isCardSelectable`).
 */
export interface SupportCard extends JpDated {
	id: number
	name: string
	image: string
	admin_comments: string
	recommendation: string
	/** See Uma.purpose. */
	purpose: string
	/** See Uma.rarity: R / SR / SSR as 1 / 2 / 3. Null reads as SSR. */
	rarity?: number | null
	/** See Uma.game_id. Also null for a placeholder card, which has no page. */
	game_id?: number | null
	/** Its character's 4-digit id, for her nicknames in search; null for a group card. Absent from an older API. */
	character_id?: number | null
	/**
	 * What FramedCard builds the card from (utils/cardFrame.ts): the game's art
	 * with no frame, null until uploaded, and the card's type. Absent from an
	 * API older than api #311, which draws the bordered `image` as before.
	 */
	image_borderless?: string | null
	card_type?: string | null
}

/** An uma gacha banner — contains one or more featured umas */
export interface BannerUma {
	id: number
	banner_timeline: BannerTimeline
	name: string
	admin_comments: string
	umas: Uma[]
	free_pulls: number
	/**
	 * The editorial "Recommended" flag: a gold star in the planner's dropdown,
	 * and the SSR treatment on this banner's Timeline panel. Presentation only;
	 * nothing in the projection reads it. Per banner — the uma and support
	 * banners sharing a window are flagged independently.
	 *
	 * Read it through `isRecommendedBanner`, which also answers for a step-up
	 * (never recommended; it has no such flag).
	 */
	is_recommended: boolean
	/**
	 * Select banners only ("10 Select 2"): how many of the listed cards the
	 * player picks to rate up. Null (or absent, on an older API) means every
	 * listed card is a rate-up. Input to utils/rateUpRates.ts.
	 */
	rate_up_picks?: number | null
	/**
	 * `{card id: rate}` for the featured cards whose rate breaks the rule,
	 * set by an editor. Usually empty. Input to utils/rateUpRates.ts.
	 */
	rate_overrides?: Record<number, number>
}

/**
 * How an SR or R rate-up shows on the Timeline, as the API resolved it
 * (calculatorapi/banner_rate_ups.py): listed in the "Also on rate-up" row under
 * the banner card, drawn as a tile beside the SSRs, or left off. The Timeline
 * only: the odds, release dates and search use every rate-up whatever it says.
 */
export type RateUpDisplay = "named" | "picture" | "hidden"

/** An SR or R rate-up on a support banner. See BannerSupport.other_rate_ups. */
export interface OtherRateUp extends SupportCard {
	display: RateUpDisplay
}

/** A support card gacha banner — contains one or more featured support cards */
export interface BannerSupport {
	id: number
	banner_timeline: BannerTimeline
	name: string
	admin_comments: string
	/**
	 * The banner's SSRs: what a planner row draws, what a selector's "oldest
	 * featured card" reads, the tiles on the Timeline. A reader that wants EVERY
	 * rate-up (the odds, a card's first banner, search) goes through
	 * `allRateUps()` in utils/bannerHelpers.ts.
	 */
	support_cards: SupportCard[]
	/**
	 * Its SR and R rate-ups, SRs first, each with its Timeline `display`. Absent
	 * from an API older than this field (notes/banner-sr-r-plan.md).
	 */
	other_rate_ups?: OtherRateUp[]
	free_pulls: number
	/** See BannerUma.is_recommended. */
	is_recommended: boolean
	/** See BannerUma.rate_up_picks. */
	rate_up_picks?: number | null
	/** See BannerUma.rate_overrides. */
	rate_overrides?: Record<number, number>
}

/**
 * A banner that takes paid carats only: a Select Step-Up sold during a
 * campaign, a guaranteed scout or a Stamp Banner (`kind`; read it through utils/paidBanner.ts,
 * never here). What follows was written for the step-up. The others
 * share the dates, the pool and the picture, and have no ladder, no picks and
 * maybe no campaign.
 *
 * The third peer of BannerUma and BannerSupport, and deliberately shaped like
 * them: the same `banner_timeline` FK (pointed at the campaign's Part 2), so
 * every date, ordering and income path in the projection resolves it through
 * the same code as its siblings. Only the SPEND half of the engine branches.
 *
 * What it does NOT have is a card list. The player picks 10 cards themselves
 * from the back catalogue, bounded by the campaign's `jp_cutoff_date`, so there
 * are no featured cards to borrow art from — hence its own `image`.
 *
 * `banner_count` is how many banners of this card type the campaign sells (the
 * sheet's Selector Planner X/Y columns). It is the hard ceiling on steps:
 * `banner_count * 5`.
 *
 * NOTE: inert until the backend model lands. The exact serializer shape is
 * settled in Phase 2 of `step-up-banners-plan.md`; this is the minimum the
 * planner's narrowing needs.
 */
export interface BannerStepUp {
	id: number
	/** Absent only while an older API is still running, when every one is a step-up. */
	kind?: "step_up" | "scout" | "stamp"
	/** The window it opened with. Its `end_date` and `is_predicted` are this banner's own, which may be later. */
	banner_timeline: BannerTimeline
	/**
	 * True when its end isn't its window's. Only for saying so (PaidPictureShelf):
	 * the end itself is always `banner_timeline.end_date`. An API older than the
	 * field leaves it out.
	 */
	own_end?: boolean
	/** FK id: the campaign itself arrives in `anniversary_event_data`. Null on a scout or Stamp Banner sold alone. */
	anniversary_event: number | null
	name: string
	/** Which pool this step-up draws from. Drives the odds labels. */
	card_type: "uma" | "support"
	banner_count: number
	/** A scout batch's own words for what each gives cards from: "Sprint, Mile, Medium". Empty on a step-up. */
	groups?: string
	/**
	 * banner_count x 5 (banner_count on a scout, 170 pulls on a Stamp Banner): the real ceiling on a plan. Served rather than derived
	 * client-side so the count and the rule that turns it into steps stay
	 * together.
	 */
	max_steps: number
	/**
	 * The campaign's cutoff, already folded in by the backend the same way it is
	 * onto a selector product. A step-up's candidates are back-catalogue cards
	 * released on JP on or before this date; null means unrestricted.
	 *
	 * Read this rather than joining anniversary_event_data — one place resolves
	 * the cutoff, and it is the server.
	 */
	jp_cutoff_date: string | null
	image: string | null
	admin_comments: string
	order: number
	/**
	 * What the game sells under this one row, in order: 8 for a batch of 8
	 * scouts, 1 for a step-up. Only in the catalogue's own list: a planned row's
	 * nested copy leaves it out, and so does an API older than the field.
	 */
	game_banners?: PaidGameBanner[]
}

/** One paid banner as the game sells it, to look at (PaidPictureShelf). The planner never reads it. */
export interface PaidGameBanner {
	id: number
	game_id: number
	/** What tells it from the others: "Mile", "Medium 2", "2024 releases", "Step-Up". */
	label: string
	/** The game's own 696 x 256 picture. */
	image: string | null
	/** The umas or cards a scout can give, by the game's ids. Empty on the other kinds. */
	card_game_ids: number[]
}

/**
 * An enriched banner timeline used by the Timeline view.
 * Includes nested uma and support banner arrays so the timeline
 * can display what's available during each time window.
 */
export interface BannerTimelineForViewing {
	id: number
	name: string
	banner_category: BannerCategory
	// Constant tag from the backend; see ChampionsMeeting in types/events.ts for
	// why the merged timeline array narrows on this rather than on shape.
	event_type: "banner_timeline"
	start_date: string
	end_date: string
	is_predicted: boolean
	jp_start_date: string | null
	jp_end_date: string | null
	global_start_date: string | null
	global_end_date: string | null
	// See BannerTimeline for what the first two mean. The rest are a
	// relative offset (notes/relative-offsets-plan.md): this banner's own
	// start or end is placed `offset_relative_days` after the reference
	// banner's start or end, and the API works out the offset that makes it
	// true. `rule_offset_days` is that number (a decimal such as 5.04; null
	// with no rule or when the rule can't apply), `rule_met` whether the
	// final dates obey it (null with no rule). One rule or a plain offset per
	// banner, never both.
	schedule_offset_days: number
	applied_offset_days: number
	offset_relative_to: number | null
	offset_reference_point: OffsetPoint
	offset_own_point: OffsetPoint
	offset_relative_days: number
	rule_offset_days: number | null
	rule_met: boolean | null
	// Null when a banner has no art uploaded yet (common for far-future,
	// still-predicted banners); the DRF ImageField serializes empty as null.
	image: string | null
	banner_umas: BannerUma[]
	banner_supports: BannerSupport[]
	/**
	 * The campaign this banner is a part of, or null. A summary rather than the
	 * whole campaign — the full record (with its products) arrives separately in
	 * anniversary_event_data, and nesting it here would repeat the catalogue on
	 * every part.
	 */
	anniversary_event: AttachedAnniversaryEvent | null
	/**
	 * Step-ups running in this window. A summary (name, pool, count) rather than
	 * the whole record — the full ones arrive in banner_step_up_data. Because a
	 * step-up attaches to the campaign PART it runs in, this is non-empty on
	 * exactly one banner per campaign.
	 */
	banner_step_ups: BannerStepUpSummary[]
}

/** Just enough of a step-up to caption it on the Timeline. */
export interface BannerStepUpSummary {
	id: number
	kind?: BannerStepUp["kind"]
	name: string
	card_type: "uma" | "support"
	banner_count: number
}