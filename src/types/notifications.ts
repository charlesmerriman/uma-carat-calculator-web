/**
 * The bell's items (GET /notifications; notes/comment-notifications-plan.md).
 *
 * Every item says its `kind`, and the kind decides the rest of its shape, so
 * the union is narrowed on `kind` and nothing sniffs for a field.
 */

import type { GalleryPoster } from "./gallery"

/**
 * Every kind, in the Account page's order. The keys are the API's
 * (notifications.KINDS) and what `notifications_off` stores.
 */
export const NOTIFICATION_KINDS = [
	"comments",
	"changelog",
	"banner_confirmed",
	"banner_started",
	"banner_ending",
	"pvp_registration",
	"pvp_guide",
	"new_video",
] as const

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

interface ItemBase {
	/** Stable across fetches: "comment-12", "banner-73-started". */
	id: string
	created_at: string
	read: boolean
	/** An in-app path, except a `new_video`'s, which is the video's YouTube watch page. */
	link: string
}

export interface CommentWhere {
	/** A post's kind, or the site's own guide. */
	kind: "team" | "plan" | "guide" | "official_guide"
	/** Whether the post is the reader's own. */
	own: boolean
	/** The CM or LoH name; null on a plan post. */
	event: string | null
	/** An official guide's running style, "" for the whole guide. */
	section: string
}

export interface CommentNotification extends ItemBase {
	kind: "comments"
	/** "guide": a comment on one of the site's guides, sent to every guide editor. It reads
	 * like "post" ("commented on the CM 21 guide, Pace"); only "reply" changes the verb. */
	reason: "post" | "reply" | "guide"
	who: GalleryPoster
	snippet: string
	where: CommentWhere
}

export interface NotificationBanner {
	id: number
	/** The Timeline card's title: who is on it, or the banner's name. */
	title: string
	names: string[]
	image: string | null
	starts_at: string | null
	ends_at: string | null
}

export interface BannerNotification extends ItemBase {
	kind: "banner_confirmed" | "banner_started" | "banner_ending"
	banner: NotificationBanner
}

export interface ChangelogNotification extends ItemBase {
	kind: "changelog"
	version: string
}

export interface EventNotification extends ItemBase {
	kind: "pvp_registration" | "pvp_guide"
	event: string
}

/** Henry Handsome Derby posted a long-form video (notes/latest-video-plan.md). */
export interface VideoNotification extends ItemBase {
	kind: "new_video"
	/** The video's own title. */
	title: string
}

export type NotificationItem =
	| CommentNotification
	| BannerNotification
	| ChangelogNotification
	| EventNotification
	| VideoNotification

export interface NotificationList {
	unread: number
	items: NotificationItem[]
}
