/**
 * The gallery: teams players posted for an event, Community plans (pull plans
 * players posted), their comments, and what a post shows about the person who
 * made it.
 *
 * Mirrors backend views/gallery.py, views/pvp_gallery.py and
 * views/plan_gallery.py; shapes and refusals in backend/docs/api-reference.md
 * ("Gallery"). A post is a team or a plan: narrow with isPlanPost() /
 * isTeamPost() (utils/galleryPost.ts), never by which keys it has.
 */

import type { CreatorChannel } from "./account"
import type { PlannedBannerPayload } from "../services/calculatorFetchCalls"
import type { UserStats, UserStepUpSelection } from "./user"
import type { PvpEventKind } from "../utils/pvpEvent"
import type { MemberStyle, PvpTeamMember } from "./pvpTeam"
import type { PlannedParent } from "./parents"
import type { PortraitLayers } from "./portraitLayers"
import type { PvpGuide } from "./pvpGuide"

/**
 * A supporter's look on a post, by tier: the game's rarity ladder at the top
 * (an SSR rainbow foil, then SR gold) and a rose edge for the first tier. A
 * KEY the CSS styles by (`data-gallery-style`), never a tier order: the client
 * does no tier arithmetic.
 */
export type GalleryStyle = "ssr" | "sr" | "rose"

export type GallerySort = "hot" | "top" | "new"
export const GALLERY_SORTS: Array<{ id: GallerySort; label: string }> = [
	{ id: "hot", label: "Hot" },
	{ id: "top", label: "Top" },
	{ id: "new", label: "New" },
]

/** What a post or comment shows about the person who made it. */
export interface GalleryPoster {
	/** "" once they blank it: the UI says "Unnamed trainer". */
	display_name: string
	portrait: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	/** Their Patreon tier's name, or null (no pledge, or they hid it). */
	tier_name: string | null
	gallery_style: GalleryStyle | null
	/** Staff marked them a content creator (backend public_identity.py). Absent from an older API. */
	creator?: boolean
}

/** What a name opens: a person is reached through something they posted. */
export type ProfileCardTarget = { kind: "post"; id: string } | { kind: "comment"; id: number }

/**
 * A person's card (backend views/profile_card.py). No name, picture or tier:
 * the post or comment it opens from already has them. "label", never "name":
 * the gallery's guard against a team's private name reaching a payload.
 */
export interface ProfileCardData {
	/** Every favorite their tier covers, in their order. */
	favorites: { uma: number; label: string; image: string; layers?: PortraitLayers | null; layers_small?: PortraitLayers | null }[]
	/** Their visible posts, teams and plans, newest first, ten at most. */
	posts: Array<
		| { kind?: "pvp_team"; public_id: string; caption: string; score: number; event: { kind: PvpEventKind; id: number; label: string } }
		| { kind: "plan"; public_id: string; caption: string; score: number; totals: { row_count: number; pull_count: number; step_count: number; scout_count?: number } }
		| { kind: "pvp_guide"; public_id: string; caption: string; score: number; event: { kind: PvpEventKind; id: number; label: string } }
	>
	/** Their shared plans' totals. Empty unless they turned that on. */
	plans: { public_id: string; row_count: number; pull_count: number; step_count: number; scout_count?: number }[]
	/** A content creator's channel link, or null. Absent from an older API. */
	channel?: CreatorChannel | null
}

/** The viewer's vote on a post or a comment. A guest's is null: they can't vote. */
export type VoteChoice = "up" | "down" | "none"

/** Staff only: how many each way, never who. */
export interface VoteSplit {
	up: number
	down: number
}

export interface GalleryStats {
	views: number
	/** Ups minus downs, never below 0 here (the ranking uses the real number). */
	score: number
	split?: VoteSplit
	comments: number
}

/** What every post's row carries, a team's or a plan's. */
export interface GalleryRowBase {
	public_id: string
	/** "pvp_team", "plan" or "pvp_guide". Optional on a team only for an API older than plans. */
	kind?: "pvp_team" | "plan" | "pvp_guide"
	caption: string
	published_at: string
	content_updated_at: string
	is_mine: boolean
	stats: GalleryStats
	/** null for a guest: "not voted" and "can't vote" are drawn differently. */
	my_vote: VoteChoice | null
	/**
	 * Whether the viewer saved it; null for a guest, absent from an API older
	 * than saves. Only ever the viewer's own: no post carries a save count.
	 */
	my_save?: boolean | null
	poster: GalleryPoster
}

/**
 * A Champions Meeting Finals win the author chose to show. `group` is null
 * when they didn't log one. Who won is `won` on her entry in `umas` and `team`.
 */
export interface GalleryWin {
	group: "A" | "B" | null
}

/**
 * The win rates an author chose to show: how many of the races that same team
 * ran in their CM Runs each uma won. One number of races for all three. An uma
 * who left the catalogue is missing, so match by `uma`, never by place.
 */
export interface GalleryWinRates {
	races: number
	umas: Array<{ uma: number; wins: number }>
}

/**
 * What an author shows or hides on their team post. A key left out stays as it
 * is. Parents aren't here: they go with the team, so only a re-post changes them.
 */
export interface ShownResults {
	show_win?: boolean
	show_win_rates?: boolean
}

/** One TEAM post in a feed: a compact row. */
export interface GalleryRow extends GalleryRowBase {
	kind?: "pvp_team"
	/** `is_debuffer` is sent only for a debuffer, `won` only for the uma who won the Finals. */
	umas: Array<{ uma: number; style: MemberStyle; is_debuffer?: boolean; won?: boolean }>
	/** The win on show, or null. Absent from an API older than wins, and then nothing offers one. */
	win?: GalleryWin | null
	/** The win rates on show, or null. Absent from an API older than them, as `win` is. */
	win_rates?: GalleryWinRates | null
}

/** A parent on a post: who she is and what she passes on, and never whose (backend gallery_parents.py). */
export type PostedParent = Pick<PlannedParent, "position" | "uma" | "sparks">

/**
 * One of a posted team's umas: a team member, `won` on the Finals winner, and
 * `parents` when the player shows them. Both are the post's: teamMemberOf
 * (utils/galleryWin.ts) turns a member into one for anyone's own team.
 */
export type GalleryTeamMember = Omit<PvpTeamMember, "parents"> & { won?: boolean; parents?: PostedParent[] }

/** One post in full, for the post panel. */
export interface GalleryPost extends GalleryRow {
	/**
	 * The longer text ("Strategy"), "" when there is none. Only here, never
	 * on a feed row. Not "notes": that is a team's private notes, which no
	 * gallery payload may carry.
	 */
	strategy: string
	team: GalleryTeamMember[]
	/** `label` is the event's name. */
	event: { kind: PvpEventKind; id: number; label: string }
	/** Hidden by moderation. Only ever true for the author's own post. */
	hidden: boolean
	stats: GalleryStats & { copies: number }
}

/**
 * One event's feed: the top `limit` rows. "Load more" asks for a longer
 * limit rather than a next page, because Hot and Top are re-ranked on every
 * request and an offset page would repeat or skip posts that moved.
 */
export interface GalleryFeed {
	/** Posts matching the filter, all of them, not just the rows sent. */
	count: number
	sort: GallerySort
	limit: number
	has_more: boolean
	results: GalleryRow[]
	/**
	 * What each filter offers, counted over the teams that match the OTHER
	 * filters, so every choice finds something. Most used first. While the
	 * `won` filter is on, `umas` counts winners only. Each one after `umas` is
	 * absent from an API older than its filter, and then its control is not
	 * drawn.
	 */
	umas: Array<{ uma: number; count: number }>
	cards?: Array<{ support_card: number; count: number }>
	/** A row per number of a style that finds teams: at least that many of it. */
	styles?: Array<{ style: MemberStyle; at_least: number; count: number }>
	/** Only tiers that show on a post (`poster.tier_name`), by how many teams have them. */
	supporters?: { count: number; tiers: Array<{ tier_name: string; gallery_style: GalleryStyle | null; count: number }> }
	/**
	 * How many teams the `won` filter finds beside the other filters, the same
	 * number whether it is on or off. With an uma picked, the ones SHE won.
	 */
	won?: number
}

/** An event feed's filters. A team must match every one that is set. */
export interface GalleryFilters {
	uma: number | null
	card: number | null
	/** A style per uma asked for: two Front and one Late is ["front", "front", "late"]. */
	styles: MemberStyle[]
	/** ANY_SUPPORTER, or one tier's name. */
	supporters: string | null
	/** Only teams that show a Finals win; with `uma` too, one that she won. */
	won: boolean
}

export const NO_GALLERY_FILTERS: GalleryFilters = { uma: null, card: null, styles: [], supporters: null, won: false }

/** `supporters=all`: any tier at all. The API's gallery_filters.ANY_SUPPORTER. */
export const ANY_SUPPORTER = "all"

/** Rows a feed asks for at first, and how many more each "Load more" adds. */
export const GALLERY_FEED_STEP = 20

/**
 * visible       shown with its text and person
 * deleted       "[deleted]": its author deleted it after people replied
 * removed       "[removed]": hidden by moderation, kept for its replies
 * under_review  your OWN hidden comment, so you know why nobody sees it
 */
export type GalleryCommentState = "visible" | "deleted" | "removed" | "under_review"

export interface GalleryComment {
	id: number
	state: GalleryCommentState
	body: string
	created_at: string
	edited: boolean
	/** Written before the post's author last re-posted the team. */
	earlier_version: boolean
	/** Written by the post's author. */
	is_author: boolean
	is_mine: boolean
	poster: GalleryPoster | null
	/**
	 * For someone who helps make the site: the title beside their name, and the
	 * comment's look if that title has one (a strip of hazard tape at its side). Null for everyone else;
	 * an API older than flair sends no key.
	 */
	flair?: { title: string; look: "hazard_tape" | null } | null
	/** Thumbs up minus thumbs down, never below 0; who voted is never sent. */
	score: number
	/** The viewer's vote; null for a guest. */
	my_vote: VoteChoice | null
	split?: VoteSplit
	replies: GalleryComment[]
}

export interface GalleryThread {
	count: number
	page: number
	has_more: boolean
	results: GalleryComment[]
}

export type GalleryReportReason = "spam" | "harassment" | "sexual_or_violent" | "personal_info" | "other"

export const GALLERY_REPORT_REASONS: Array<{ id: GalleryReportReason; label: string }> = [
	{ id: "spam", label: "Spam or advertising" },
	{ id: "harassment", label: "Harassment or hate" },
	{ id: "sexual_or_violent", label: "Sexual or violent content" },
	{ id: "personal_info", label: "Someone's personal information" },
	{ id: "other", label: "Something else" },
]

/** The team "Copy to my teams" adds. */
export interface GalleryCopy {
	kind: PvpEventKind
	event: number
	members: GalleryTeamMember[]
}

// ── Community plans ──────────────────────────────────────────────────────

export type PlanSort = "top" | "new"
export type PlanWindow = "day" | "week" | "month" | "all"
export type PlanSweat = "casual" | "semi_comp" | "comp" | "no_life"
export type PlanStrategy = "front" | "pace" | "late" | "end"
/**
 * What a plan post is FOR, its author's pick (the team's three,
 * notes/plan-post-stickers-plan.md): Advice Wanted, Guide, Oshi Player. One
 * at most, changed on the post without re-posting.
 */
export type PlanSticker = "advice" | "plan_guide" | "oshi"

/** A banner a plan's row draws: exactly one id is set. */
export interface PlanLeadBanner {
	banner_uma: number | null
	banner_support: number | null
	banner_step_up: number | null
}

/**
 * The income settings an author chose to show (backend
 * plan_gallery.POSTED_INCOME_FIELDS): what the Calculator's Average Monthly
 * Income tiles read, never a balance (PostedResources, its own box). The page
 * runs them through the same engine to show "average a month".
 */
export type PostedIncome = Pick<
	UserStats,
	| "club_rank" | "team_trials_rank" | "champions_meeting_rank" | "league_of_heroes_rank"
	| "daily_carat" | "training_pass" | "misc_earnings" | "custom_misc_earnings_monthly"
	| "monthly_shop_tickets" | "shop_uma_tickets_bought" | "shop_support_tickets_bought"
>

/**
 * What an author held when they posted, and chose to show (backend
 * plan_gallery.POSTED_BALANCE_FIELDS). For reading only: it never reaches the
 * engine, "Your max" or a copy.
 */
export type PostedResources = Pick<
	UserStats,
	| "current_carat" | "current_paid_carat" | "uma_ticket" | "support_ticket"
	| "ssr_crystals" | "sr_crystals" | "ssr_shards" | "sr_shards"
>

/**
 * Who may read a plan post (notes/pull-plan-database-plan-3.md): its author
 * alone, anyone holding its link, or everyone in the Library.
 */
export type PlanVisibility = "private" | "link" | "public"

/** One Community plans post in the feed: enough to draw the whole row. */
export interface PlanPostRow extends GalleryRowBase {
	kind: "plan"
	/** Absent from an API older than the levels, where every post is public. */
	visibility?: PlanVisibility
	/**
	 * The author left the title blank (allowed below the Library). `caption`
	 * then carries "Pull plan, N banners" for readers, and the author's own
	 * dialog starts the box empty.
	 */
	untitled?: boolean
	plan: {
		row_count: number
		pull_count: number
		step_count: number
		/** Missing on an older API. */
		scout_count?: number
		/** The first four banners still ahead, else the first four. */
		lead: PlanLeadBanner[]
		has_notes: boolean
		has_income: boolean
		/** Absent from an API older than posted selectors, which ignores the tick. */
		has_purchases?: boolean
		/** Absent from an API older than posted resources, which ignores the tick. */
		has_resources?: boolean
	}
	/**
	 * What the author says they spend in a year, in whole US dollars. 0 is an
	 * answer, null is "didn't say". Absent from an API older than the amounts.
	 */
	yearly_spend?: number | null
	sweat: PlanSweat | null
	/** Absent from an API older than stickers. */
	sticker?: PlanSticker | null
	strategies: PlanStrategy[]
	/** The scenario the plan runs up to; "label", never "name". */
	range: { id: number; label: string } | null
	/** A plan's row carries its copies (the list has a Copies column); a team's only in full. */
	stats: GalleryStats & { copies: number }
}

/** One planned purchase on a post: ids and a count, the rest read live from the catalogue. */
export interface PostedPurchase {
	product: number
	quantity: number
	target_uma: number | null
	target_support: number | null
}

/** One Community plans post in full, fetched when its row is opened. */
export interface PlanPost extends PlanPostRow {
	/** True for its author. Absent from an API whose posts can't be edited in place. */
	can_edit?: boolean
	/** "About this plan" (the gallery's `strategy` column), "" when there is none. */
	strategy: string
	hidden: boolean
	stats: GalleryStats & { copies: number }
	/** The share link's row shape; `note` only when the author posted notes. */
	rows: PlannedBannerPayload[]
	income: PostedIncome | null
	/** Null when the author didn't share them; absent from an older API. */
	resources?: PostedResources | null
	/**
	 * The author's selectors and packs, null when they weren't shared. The API
	 * sends all three keys or, before posted selectors, none.
	 */
	purchases?: PostedPurchase[] | null
	/** Only step-ups the author picked cards for; `is_target` is the first climb's guaranteed one. */
	step_up_picks?: UserStepUpSelection[] | null
	/** Only with the author's notes ticked too, and only for a campaign that shows. */
	campaign_notes?: { anniversary_event: number; note: string }[] | null
}

// ── Community guides ─────────────────────────────────────────────────────
// A player's own PvP guide, posted (backend guide_gallery.py,
// notes/community-guides-plan.md). Read, voted on, commented on, reported and
// taken down through the shared /gallery/posts routes, as a team is.

export type GuideSort = "top" | "new"
export const GUIDE_SORTS: Array<{ id: GuideSort; label: string }> = [
	{ id: "top", label: "Top" },
	{ id: "new", label: "New" },
]

/** A community guide on its event's list. `caption` is the guide's title. */
export interface GuidePostRow extends GalleryRowBase {
	kind: "pvp_guide"
	event: { kind: PvpEventKind; id: number; label: string }
	/** The umas the row draws: most stars first, at most three. */
	umas: Array<{ uma: number }>
}

/** One community guide in full. */
export interface GuidePost extends GuidePostRow {
	strategy: string
	hidden: boolean
	stats: GalleryStats & { copies: number }
	/**
	 * The guide itself, in the reader's own shape (exactly what the site's
	 * guide route sends), drawn by the server for this reader. Only on the
	 * post's own route: "Your posts" never carries it.
	 */
	guide?: PvpGuide
}

export interface GuideFeed {
	count: number
	sort: GuideSort
	has_more: boolean
	results: GuidePostRow[]
}

/** Any kind of post in full: the Your posts page's list holds all three. */
export type AnyGalleryPost = GalleryPost | PlanPost | GuidePost

/**
 * A post on one of your own lists: a feed's row, with a team's event and every
 * kind's copies. What is inside the post is on its own page.
 */
export type OwnListRow =
	| (GalleryRow & Pick<GalleryPost, "event" | "stats">)
	| PlanPostRow
	| (GuidePostRow & Pick<GuidePost, "stats">)

/** A page of one of your own lists (GET /gallery/saved, /gallery/upvoted): newest first, any kind. */
export interface OwnPostList {
	results: OwnListRow[]
	has_more: boolean
	/** What to ask for the page after this one with; null on the last. Absent from an API older than the pages. */
	next?: string | null
}

/** Every choice the sidebar offers, from the API so nothing is hard-coded. */
export interface PlanFilterChoices {
	/**
	 * Where the yearly spend slider can stop; the last one means "or more".
	 * Empty while no listed plan has an amount, absent from an older API.
	 */
	spend_stops?: number[]
	sweat: Array<{ value: PlanSweat; label: string }>
	/** Absent from an API older than stickers. */
	stickers?: Array<{ value: PlanSticker; label: string }>
	strategies: Array<{ value: PlanStrategy; label: string }>
	/** Only the scenarios some visible plan reaches, in release order. */
	ranges: Array<{ value: number; label: string }>
}

/** The filters set on the page. An empty one is no filter. */
export interface PlanFilters {
	range: number | null
	strategies: PlanStrategy[]
	/** Dollars a year, both included; null is no limit on that side. */
	spendMin: number | null
	spendMax: number | null
	sweat: PlanSweat | null
	sticker: PlanSticker | null
}

export const NO_PLAN_FILTERS: PlanFilters = { range: null, strategies: [], spendMin: null, spendMax: null, sweat: null, sticker: null }

/** GET /plan-gallery: the top `limit` plans for one sort and set of filters. */
export interface PlanFeed {
	count: number
	sort: PlanSort
	/** Top's window; null for New. */
	window: PlanWindow | null
	limit: number
	has_more: boolean
	results: PlanPostRow[]
	filters: PlanFilterChoices
}

export const GALLERY_CAPTION_MAX = 140
export const GALLERY_STRATEGY_MAX = 2000
export const GALLERY_REPORT_NOTE_MAX = 200
