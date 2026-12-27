/**
 * The gallery's routes: posting a team, an event's feed, one post, votes,
 * views, copies, comments and reports. Shapes and refusals:
 * backend/docs/api-reference.md ("Gallery").
 *
 * Every call returns the raw Response, like the rest of the fetch modules, so
 * the component decides what a failure means. A refusal carries
 * {"error": "<one sentence>"}, written for the player; refusalText reads it.
 */
import { authHeaders } from "./authToken"
import type {
	GalleryFilters,
	GalleryReportReason,
	GallerySort,
	PlanFilters,
	PlanSort,
	PlanStrategy,
	PlanSticker,
	PlanSweat,
	PlanVisibility,
	PlanWindow,
	ProfileCardTarget,
	ShownResults,
	VoteChoice,
} from "../types/gallery"
import type { PvpEventRef } from "../utils/pvpEvent"

const API_URL = import.meta.env.VITE_API_URL

const jsonHeaders = (): HeadersInit => ({
	"Content-Type": "application/json",
	...authHeaders(),
})

const post = (path: string, body?: unknown, method = "POST"): Promise<Response> =>
	fetch(`${API_URL}${path}`, {
		method,
		headers: jsonHeaders(),
		body: body === undefined ? undefined : JSON.stringify(body),
	})

/**
 * What a gallery rate limit says, with the wait when the server gave one.
 * DRF words it "Request was throttled. Expected available in 2100 seconds."
 * The Retry-After header holds the same number, but a cross-origin page can't
 * read it (it isn't a CORS-safelisted header), so the number comes from the
 * sentence. If DRF ever rewords it, the message just loses the number.
 */
export function throttledText(detail: unknown): string {
	const seconds = typeof detail === "string" ? Number(/(\d+) second/.exec(detail)?.[1]) : NaN
	if (!Number.isFinite(seconds)) return "You've been busy in the gallery. Give it a little while and try again."
	const minutes = Math.max(1, Math.ceil(seconds / 60))
	return `You've been busy in the gallery. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`
}

/** The sentence a refusal carries, or `fallback` when it has none. */
export async function refusalText(response: Response, fallback: string): Promise<string> {
	return (await refusal(response, fallback)).text
}

/**
 * A refusal's sentence, and the request field it was about when the API
 * names one (`caption` or `strategy` on a post), so a form with two text
 * boxes can mark the right one.
 */
export async function refusal(response: Response, fallback: string): Promise<{ text: string; field: string | null; code?: string }> {
	try {
		const body = (await response.json()) as { error?: unknown; field?: unknown; detail?: unknown; code?: unknown }
		// A gallery rate limit is DRF's own 429, which carries `detail`, never `error`.
		// Without this the player saw the route's generic "didn't load" and a
		// Try again button that kept failing for up to an hour.
		// A route that words its own limit (Team Trials' match saves) sends `error`.
		if (response.status === 429 && !(typeof body.error === "string" && body.error)) return { text: throttledText(body.detail), field: null }
		return {
			text: typeof body.error === "string" && body.error ? body.error : fallback,
			field: typeof body.field === "string" ? body.field : null,
			// Which refusal it is, on an import (gameAccount.ts reads "different_account").
			...(typeof body.code === "string" ? { code: body.code } : {}),
		}
	} catch {
		return { text: fallback, field: null }
	}
}

/** A person's card, from a post of theirs or a comment. */
export function profileCardFetch(target: ProfileCardTarget): Promise<Response> {
	return fetch(`${API_URL}/profile-cards/${target.kind}/${target.id}`, { method: "GET", headers: jsonHeaders() })
}

/**
 * Post a team, or update the event's post. `shown` is the dialog's boxes for a
 * Finals win and win rates. Both always go out: leaving one off would mean
 * "keep what shows".
 */
export function pvpTeamPublish(teamId: number, caption: string, strategy: string, shown: Required<ShownResults> & { show_parents: boolean }): Promise<Response> {
	return post(`/pvp-teams/${teamId}/publish`, { confirm_public_identity: true, caption, strategy, ...shown })
}

/** One event's feed: the top `limit` rows for the sort, only teams that match every filter set. */
export function galleryFeedFetch(
	ref: PvpEventRef,
	{ sort, filters, limit }: { sort: GallerySort; filters: GalleryFilters; limit: number }
): Promise<Response> {
	const query = new URLSearchParams({ sort, limit: String(limit) })
	if (filters.uma !== null) query.set("uma", String(filters.uma))
	if (filters.card !== null) query.set("card", String(filters.card))
	if (filters.styles.length) query.set("styles", filters.styles.join(","))
	if (filters.supporters) query.set("supporters", filters.supporters)
	if (filters.won) query.set("won", "1")
	return fetch(`${API_URL}/pvp-gallery/${ref.kind}/${ref.id}?${query}`, { headers: jsonHeaders() })
}

// ── Community plans ──────────────────────────────────────────────────────
// Reading one, votes, views, comments, reports and taking it down are the
// shared /gallery/posts routes above, as a team's are.

/** Community plans: the top `limit` plans for one sort, window and set of filters. */
export function planFeedFetch({
	sort,
	window: topWindow,
	filters,
	limit,
}: {
	sort: PlanSort
	window: PlanWindow
	filters: PlanFilters
	limit: number
}): Promise<Response> {
	const query = new URLSearchParams({ sort, limit: String(limit) })
	if (sort === "top") query.set("window", topWindow)
	if (filters.range !== null) query.set("range", String(filters.range))
	if (filters.strategies.length) query.set("strategy", filters.strategies.join(","))
	// Against null, never truthiness: "at most $0" is a real limit.
	if (filters.spendMin !== null) query.set("spend_min", String(filters.spendMin))
	if (filters.spendMax !== null) query.set("spend_max", String(filters.spendMax))
	if (filters.sweat) query.set("sweat", filters.sweat)
	if (filters.sticker) query.set("sticker", filters.sticker)
	return fetch(`${API_URL}/plan-gallery?${query}`, { headers: jsonHeaders() })
}

/**
 * Take a copy of a posted plan. Signed in, `name` names the new plan and the
 * answer is the plan with its rows (201, inactive: the caller switches to
 * it). A guest sends nothing and gets the rows for the device store.
 */
export function planPostCopy(publicId: string, name?: string): Promise<Response> {
	return post(`/plan-gallery/posts/${encodeURIComponent(publicId)}/copy`, name === undefined ? {} : { name })
}

/** The parts of a plan post its author writes or picks, and who may read it. */
export type PlanPostWords = Pick<
	PlanPublishBody,
	"caption" | "strategy" | "yearly_spend" | "sweat" | "sticker" | "strategies" | "visibility" | "confirm_public_identity"
>

/** What the posting dialog sends. The ticks are the person's own, every time. */
export interface PlanPublishBody {
	caption: string
	strategy: string
	/**
	 * Whole US dollars, null for none; text that isn't a number goes as typed,
	 * for the API to refuse. Left out for an API older than the amounts.
	 */
	yearly_spend?: number | string | null
	sweat: PlanSweat | ""
	/** "" for none. Always sent, so an update can take one off. */
	sticker: PlanSticker | ""
	strategies: PlanStrategy[]
	include_notes: boolean
	include_income: boolean
	/** Selectors, packs and step-up picks. With include_notes too, the campaigns' notes as well. */
	include_purchases: boolean
	/** What the author holds now: carats, tickets, shards, crystals. */
	include_resources: boolean
	confirm_public_identity: boolean
	/**
	 * True: a new post even though this plan has one (a plan may have several
	 * since 2026-11-24). False: a posted plan updates its newest post.
	 */
	as_new: boolean
	/**
	 * Who can see it. Always sent, updates included: the server keeps a
	 * post's level only when the body names none (an older client).
	 */
	visibility: PlanVisibility
}

/** Post one of your plans, or update its newest post: 201 for a new post, 200 for an update. */
export function planPublish(planId: number, body: PlanPublishBody): Promise<Response> {
	return post(`/plans/${planId}/publish`, body)
}

/**
 * Change your own plan post's words, picks and level (PATCH
 * /gallery/posts/<id>). The banners and notes stay as they were posted, so it
 * works when the plan behind the post is gone. The answer is the post in full.
 */
export function galleryPostSetWords(publicId: string, words: PlanPostWords): Promise<Response> {
	return post(`/gallery/posts/${encodeURIComponent(publicId)}`, { ...words }, "PATCH")
}

/**
 * Move your own plan post to another level (PATCH /gallery/posts/<id>). The
 * answer is the post in full. `confirm_public_identity` is needed only when
 * it comes out of "Only me" (the name starts showing).
 */
export function galleryPostSetLevel(publicId: string, visibility: PlanVisibility, confirmPublicIdentity: boolean): Promise<Response> {
	return post(
		`/gallery/posts/${encodeURIComponent(publicId)}`,
		{ visibility, confirm_public_identity: confirmPublicIdentity },
		"PATCH"
	)
}

/**
 * Change your own plan post's sticker without posting it again (PATCH
 * /gallery/posts/<id>); "" takes it off. Moves no date. The answer is the
 * post in full.
 */
export function galleryPostSetSticker(publicId: string, sticker: PlanSticker | ""): Promise<Response> {
	return post(`/gallery/posts/${encodeURIComponent(publicId)}`, { sticker }, "PATCH")
}

/**
 * Change the yearly spend on your own plan post without posting it again
 * (PATCH /gallery/posts/<id>); null takes it off. Moves no date. The answer is
 * the post in full.
 */
export function galleryPostSetSpend(publicId: string, amount: number | string | null): Promise<Response> {
	return post(`/gallery/posts/${encodeURIComponent(publicId)}`, { yearly_spend: amount }, "PATCH")
}

/**
 * Show your Finals win or win rates on your own team post, or hide them (PATCH
 * /gallery/posts/<id>). The server reads the results from your CM Runs; this
 * only says show or hide, and only about the keys it names. The answer is the
 * post in full.
 */
export function galleryPostShowResults(publicId: string, shown: ShownResults): Promise<Response> {
	return post(`/gallery/posts/${encodeURIComponent(publicId)}`, { ...shown }, "PATCH")
}

export function galleryPostFetch(publicId: string): Promise<Response> {
	return fetch(`${API_URL}/gallery/posts/${encodeURIComponent(publicId)}`, { headers: jsonHeaders() })
}

export function galleryPostTakeDown(publicId: string): Promise<Response> {
	return post(`/gallery/posts/${encodeURIComponent(publicId)}`, undefined, "DELETE")
}

export function galleryMyPosts(): Promise<Response> {
	return fetch(`${API_URL}/gallery/my-posts`, { headers: jsonHeaders() })
}

/**
 * Save a post (PUT) or take the save back (DELETE). Answers {my_save}. A save
 * is the saver's alone: nothing counts them and nobody else sees them.
 */
export function galleryPostSave(publicId: string, save: boolean): Promise<Response> {
	return post(`/gallery/posts/${encodeURIComponent(publicId)}/save`, undefined, save ? "PUT" : "DELETE")
}

/** Your saved posts, newest save first, or the posts you upvoted, newest vote first. */
export function galleryOwnList(list: "saved" | "upvoted", limit: number): Promise<Response> {
	return fetch(`${API_URL}/gallery/${list}?limit=${limit}`, { headers: jsonHeaders() })
}

/** Vote up or down (PUT), or take the vote back ("none", a DELETE). */
export function galleryVote(publicId: string, choice: VoteChoice): Promise<Response> {
	return voteRequest(`/gallery/posts/${encodeURIComponent(publicId)}/vote`, choice)
}

function voteRequest(path: string, choice: VoteChoice): Promise<Response> {
	return choice === "none" ? post(path, undefined, "DELETE") : post(path, { value: choice }, "PUT")
}

/** Count one view. Fire and forget: the answer is always 204. */
export function galleryView(publicId: string): void {
	void fetch(`${API_URL}/gallery/posts/${encodeURIComponent(publicId)}/view`, {
		method: "POST",
		headers: jsonHeaders(),
		keepalive: true,
	}).catch(() => undefined)
}

export function galleryCopy(publicId: string): Promise<Response> {
	return post(`/gallery/posts/${encodeURIComponent(publicId)}/copy`)
}

export function galleryCommentsFetch(publicId: string, page = 1): Promise<Response> {
	return fetch(`${API_URL}/gallery/posts/${encodeURIComponent(publicId)}/comments?page=${page}`, {
		headers: jsonHeaders(),
	})
}

export function galleryCommentCreate(publicId: string, body: string, parent?: number): Promise<Response> {
	return post(`/gallery/posts/${encodeURIComponent(publicId)}/comments`, parent ? { body, parent } : { body })
}

export function galleryCommentEdit(id: number, body: string): Promise<Response> {
	return post(`/gallery/comments/${id}`, { body }, "PATCH")
}

export function galleryCommentDelete(id: number): Promise<Response> {
	return post(`/gallery/comments/${id}`, undefined, "DELETE")
}

/** A thumbs-up or thumbs-down on a comment, or taking it back; answers `{score, my_vote, split?}`. */
export function galleryCommentVote(id: number, choice: VoteChoice): Promise<Response> {
	return voteRequest(`/gallery/comments/${id}/vote`, choice)
}

/** One section of a PvP guide's comments: "" for the whole guide, else a running style. */
export function guideCommentsFetch(ref: PvpEventRef, section: string, page = 1): Promise<Response> {
	const query = new URLSearchParams({ section, page: String(page) })
	return fetch(`${API_URL}/pvp-guides/${ref.kind}/${ref.id}/comments?${query}`, { headers: jsonHeaders() })
}

export function guideCommentCreate(ref: PvpEventRef, section: string, body: string, parent?: number): Promise<Response> {
	return post(`/pvp-guides/${ref.kind}/${ref.id}/comments`, parent ? { body, parent, section } : { body, section })
}

export type GalleryReportTarget = { post: string } | { comment: number }

export function galleryReport(target: GalleryReportTarget, reason: GalleryReportReason, note: string): Promise<Response> {
	return post("/gallery/reports", { ...target, reason, note })
}

/**
 * A post's permanent link, the one people paste in Discord. Built from the
 * page's own origin, so it is only called from an event handler (never at
 * render time: /app is prerendered). `/post` is served by the API through an
 * ingress rule; see backend/views/gallery_share.py.
 */
export function galleryShareUrl(publicId: string): string {
	return `${window.location.origin}/post/${publicId}`
}
