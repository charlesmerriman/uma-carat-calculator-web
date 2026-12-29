import type { NotificationKind } from "./notifications"
import type { PortraitLayers } from "./portraitLayers"
/**
 * Types for GET /account — the signed-in user's identity and entitlement.
 *
 * Kept separate from types/user.ts on purpose. That file describes the PLAN a
 * user is building (stats, planned banners, tickets); this one describes the
 * ACCOUNT itself. They change for entirely different reasons.
 */

/** One identity the account can sign in with. */
export interface LinkedProvider {
	/**
	 * The raw stored value — "google", "discord", later "patreon". Not a display
	 * label: how to spell it for a human is the UI's decision, and matching on a
	 * label would break the moment one is reworded.
	 */
	provider: string
	/** ISO date (not a timestamp) — the API deliberately emits day precision. */
	linked_at: string
}

/**
 * One of the person's favorite umas ("oshi" on the wire and in the code;
 * "your favorite uma musume" on screen), in the order they picked them. The
 * first is their picture. The server lists EVERY stored row, covered by the
 * current tier or not, so the page can grey out the ones a lapse or downgrade
 * stopped covering rather than pretend they are gone; `oshi_slots` on the
 * account says how many are covered.
 */
export interface Oshi {
	/** 0-based rank in the list. 0 is the picture. */
	position: number
	id: number
	name: string
	/** The storage URL of the uma's art, or "" if an editor has since cleared it. */
	image: string
	/** The same uma's layered art, or null: the favorites card frames her. */
	layers?: PortraitLayers | null
}

/**
 * Patreon entitlement, derived by the server on every request.
 *
 * `tier` and `benefits` are optional because they are genuinely ABSENT rather
 * than null: when there is no entitlement the API sends `is_supporter` and
 * nothing else, so a client cannot read an empty tier as a tier or an empty
 * benefits list as "checked, and they have none". TypeScript makes you handle
 * the absence.
 *
 * There is no tier ORDER here on purpose. Ordering tiers is internal
 * arithmetic, and the server has already done it to produce `benefits` — a
 * client comparing numbers would be a second implementation of the paywall,
 * free to disagree with the real one.
 */
export interface SupporterStatus {
	is_supporter: boolean
	/** The tier's display name, for a badge. Absent unless `is_supporter`. */
	tier?: string
	/**
	 * Keys of the capabilities this account has, e.g. "ad_free". Gate on a key
	 * being present, never on the tier name — renaming a tier on Patreon is the
	 * page owner's business and must not turn a feature off.
	 */
	benefits?: string[]
}

/**
 * A content creator's one link (backend channel_links.describe). `url` is
 * always an https address on youtube.com or twitch.tv, built by the server.
 */
export interface CreatorChannel {
	platform: "youtube" | "twitch"
	/** The name as the platform writes it, or "" when the address holds only a channel id. */
	label: string
	url: string
}

/** The Admin panel's pages (backend site_admin/registry.SECTIONS), in order. */
export type AdminSection = "today" | "content" | "site" | "people" | "history"

/**
 * The Admin panel's pages as the overhaul draws them (backend
 * site_admin/registry.PAGES, notes/admin-overhaul-plan.md): the schedule board
 * has a page of its own, and the content and site tables share the Library.
 * The Lab (notes/data-lab-plan.md) reads and stages content across tables.
 */
export type AdminPage = "today" | "schedule" | "library" | "lab" | "people" | "history"

/** GET /account's `site_admin` block (notes/admin-mode-plan.md). */
export interface SiteAdmin {
	on: boolean
	sections: AdminSection[]
	/** The pages to draw. Absent from an API older than the overhaul's: then they are worked out from `sections`. */
	pages?: AdminPage[]
	/**
	 * Whether Admin mode asks this account for its authenticator code: "setup"
	 * when it has no authenticator to read one from. Not whether this browser has
	 * typed one. Absent from an API older than the code, which asks for nothing.
	 */
	code?: "off" | "on" | "setup"
	/** The unlock for people and settings: "none" until release 3. */
	unlock: "none" | "locked" | "open"
}

/** The limits this page asks about. The server sends a few more, for lists it counts itself. */
export interface AccountLimits {
	/** Characters in a planner note: a banner's, a campaign's. */
	note_length: number
	/** Characters in a note on a PvP team or a veteran. */
	pvp_note_length: number
	comment_length: number
	/** How many pull plans the account may keep. */
	plans: number
}

export interface Account {
	/** The generated handle ("user_a3f9c1"). Never a real name — see the API. */
	username: string
	/**
	 * The name they chose on the account page, or "" when they have not. Never
	 * null: "" is the stored value, and the UI shows the handle in its place.
	 * Shown to the owner alone; the server never puts it on a public route.
	 */
	display_name: string
	/**
	 * Whether their Patreon tier and its look show beside their gallery posts
	 * and comments. Their own switch; the pledge is unaffected.
	 */
	show_supporter_badge: boolean
	/**
	 * Whether the home page's supporter list thanks them by `display_name`
	 * while their Patreon is linked. Their own switch, on by default. Absent
	 * from an older API (read it as on).
	 */
	show_name_on_supporters?: boolean
	/**
	 * Whether their shared plans are listed on their profile card. Their own
	 * switch, off until they turn it on. Absent from an older API.
	 */
	show_shared_plans_on_card?: boolean
	/**
	 * The picture for the navbar, chosen by the server: the first oshi's art,
	 * or `null` until they have picked one. Null rather than "" so a component
	 * branches to its default instead of trying to load an empty `src`. No
	 * provider picture is ever held or served.
	 */
	avatar_url: string | null
	/** The picture's layered art, or null; drawn only where it is framed. */
	avatar_layers?: PortraitLayers | null
	/** Every favorite they hold, first to last. Empty until they pick one. */
	oshis: Oshi[]
	/**
	 * How many favorites the account covers: 1 for everyone, more by Patreon
	 * tier (the free slot plus 2, 4 or 6), and the most for creators and staff. A count the server has already
	 * resolved from its ladder, not a tier order — draw this many tiles and do
	 * no arithmetic. Top-level rather than inside `supporter` because a free
	 * account has a count too.
	 */
	oshi_slots: number
	/**
	 * Every uma the rainbow favorite frame goes on: each covered pick and every
	 * other outfit of its character, resolved by the server. Read it through
	 * useOshiIds. Optional only because a frontend deployed ahead of the API
	 * can briefly get an account without it.
	 */
	oshi_uma_ids?: number[]
	/**
	 * Whether a costume variant ("Special Week (Summer)") may be ADDED as a
	 * favorite: supporters, creators and staff. Resolved by the server like
	 * `oshi_slots`, so the picker only locks tiles; the rule lives in the
	 * serializer. A variant already held is never taken away.
	 */
	oshi_variants: boolean
	/**
	 * The limits a pledge raises, resolved by the server (backend
	 * benefits.LIMITS), and the most any account gets of each. Read them
	 * through useLimit. An older API leaves out some or all of them.
	 */
	limits?: Partial<AccountLimits>
	highest_limits?: Partial<AccountLimits>
	/**
	 * Whether the ad script should show this account no ads: supporters on
	 * any paid tier, creators and staff (backend benefits.ad_free_for). The provider
	 * turns it into the body class Raptive's layout honours
	 * (services/adFreeClass.ts). Optional because an API older than the
	 * field sends nothing, which reads as "ads".
	 */
	ad_free?: boolean
	/**
	 * Whether features still in early access are open to this account:
	 * supporters, creators, staff, and accounts the owner granted it in the admin
	 * (backend benefits.early_access_for). It says who;
	 * which features are early is the client's (hooks/usePvpAccess.ts).
	 */
	early_access: boolean
	/**
	 * Whether staff marked them a content creator: the label beside their name,
	 * and every paid feature with no pledge (already resolved in the fields
	 * above). `supporter` stays about the pledge alone. Absent from an older API.
	 */
	content_creator?: boolean
	/** Their channel link as their profile card shows it, or null. Absent from an older API. */
	channel?: CreatorChannel | null
	/**
	 * Whether the PvP page offers this account the guide editor: staff
	 * accounts only (backend pvp_guide_editing.can_edit). Draws the tab only;
	 * every write is checked again server side. Optional because an API older
	 * than the field sends nothing.
	 */
	guide_editor?: boolean
	/**
	 * Admin mode (backend site_admin/access.account_block). `on`: offer the
	 * Admin mode switch (an active staff account, while the site has it
	 * switched on). `sections`: the Admin panel pages this account's Django
	 * permissions open. Draws the menu row, the navbar button and the panel's
	 * pages only; every route checks again server side. Absent from an API
	 * older than the feature, which reads as off.
	 */
	site_admin?: SiteAdmin
	/**
	 * The bell's badge on load (backend views/notifications.unread_total):
	 * unread comment rows plus news since the bell was last opened. Absent
	 * from an API older than the bell.
	 */
	unread_notifications?: number
	/** The bell's kinds this person switched off (types/notifications.ts). */
	notifications_off?: NotificationKind[]
	linked_providers: LinkedProvider[]
	supporter: SupporterStatus
}

/**
 * The body of PATCH /account. Partial: send only what changed. The server
 * writes these fields and ignores anything else in the body.
 *
 * `oshis` is the WHOLE ordered list of uma ids, replacing what is stored; the
 * first becomes the picture and `[]` clears them. The server refuses a list
 * that adds past `oshi_slots` (a subset of what is already held may always be
 * reordered or trimmed) and answers with the reason in DRF's per-field shape.
 */
export interface AccountPreferencesPatch {
	display_name?: string
	oshis?: number[]
	show_supporter_badge?: boolean
	show_shared_plans_on_card?: boolean
	show_name_on_supporters?: boolean
	/** The whole list of kinds switched off; the server keeps its own order. */
	notifications_off?: NotificationKind[]
	/**
	 * A content creator's YouTube or Twitch channel as they typed it, or "" to
	 * remove it. The server stores an address it builds itself and answers with
	 * that one as `channel`.
	 */
	channel_url?: string
}

/**
 * One row of GET /umas: what the favorites picker needs to draw a tile. The
 * route lists only umas that have an image, minus the "(All)" placeholder, so
 * `image` is never "". The same list for everyone: `is_variant` marks the
 * costume variants, which the picker locks unless `account.oshi_variants`.
 */
export interface OshiOption {
	id: number
	name: string
	/** Her outfit's game id, for her nicknames in search. Absent from an older API. */
	game_id?: number | null
	image: string
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	is_variant: boolean
}

/**
 * How far the account lookup has got.
 *
 * This exists as its own axis because "we don't know yet" and "not a supporter"
 * must never collapse into the same value. The ad loader in Phase 3 has to FAIL
 * OPEN — show ads unless we positively know the viewer is a supporter — and it
 * can only express that if it can tell `loading` and `error` apart from `ready`.
 *
 *   anonymous — no token; no request was made (most traffic, costs nothing)
 *   loading   — token present, /account in flight
 *   ready     — `account` is populated and current
 *   error     — the request failed or the server errored; `account` stays null
 */
export type AccountStatus = "anonymous" | "loading" | "ready" | "error"
