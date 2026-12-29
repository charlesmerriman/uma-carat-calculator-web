/**
 * The gallery's server state: what is cached, under which key, and how a
 * change made here reaches every place a post is drawn.
 *
 * One post can be on screen three times at once: as a feed row (in every
 * cached sort and filter of its event), in the post panel, and on the account
 * page's "Your gallery posts". A vote or a new comment patches all of them
 * through patchPost, so the row and the panel can never disagree, and nothing
 * has to pass the change back up through props.
 *
 * Every fetcher throws an HttpError carrying the API's own sentence
 * (refusalText), so a component shows `error.message` and never invents one.
 * The routes themselves are services/galleryFetchCalls.ts.
 */

import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
	type InfiniteData,
	type QueryClient,
} from "@tanstack/react-query"
import {
	galleryCommentCreate,
	galleryCommentDelete,
	galleryCommentEdit,
	galleryCommentVote,
	galleryCommentsFetch,
	galleryFeedFetch,
	galleryMyPosts,
	galleryOwnList,
	galleryPostSave,
	galleryPostFetch,
	galleryPostSetLevel,
	galleryPostSetSticker,
	galleryPostSetWords,
	galleryPostShowResults,
	galleryPostTakeDown,
	galleryVote,
	planFeedFetch,
	refusal,
	refusalText,
	type PlanPostWords,
} from "./galleryFetchCalls"
import { guideFeedFetch } from "./guideGalleryFetchCalls"
import { HttpError } from "./queryClient"
import { sameEvent, type PvpEventRef } from "../utils/pvpEvent"
import { isTeamPost } from "../utils/galleryPost"
import type { PostPlanResult } from "../types/calculator"
import { NO_PLAN_FILTERS } from "../types/gallery"
import type {
	AnyGalleryPost,
	GalleryComment,
	GalleryFeed,
	GalleryFilters,
	GalleryPost,
	GalleryRow,
	GalleryRowBase,
	GallerySort,
	GalleryThread,
	GuideFeed,
	GuidePost,
	GuideSort,
	OwnListRow,
	OwnPostList,
	PlanFeed,
	PlanFilters,
	PlanPost,
	PlanPostRow,
	PlanSort,
	PlanSticker,
	PlanVisibility,
	PlanWindow,
	ShownResults,
	VoteChoice,
	VoteSplit,
} from "../types/gallery"

/** Throws the API's sentence (or `fallback`) for anything but a 2xx. */
async function readJson<T>(response: Response, fallback: string): Promise<T> {
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, fallback))
	return (await response.json()) as T
}

async function expectOk(response: Response, fallback: string): Promise<void> {
	if (!response.ok) throw new HttpError(response.status, await refusalText(response, fallback))
}

/** The message to show for a failure, whatever was thrown. */
export function failureText(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback
}

/**
 * Every gallery key starts with "gallery", so one call can reach them all.
 * A feed's key holds everything that changes its rows: event, sort, filters
 * and how many rows were asked for.
 */
export const galleryKeys = {
	all: ["gallery"] as const,
	feeds: () => ["gallery", "feed"] as const,
	feed: (ref: PvpEventRef, sort: GallerySort, filters: GalleryFilters, limit: number) =>
		[
			"gallery", "feed", ref.kind, ref.id, sort,
			filters.uma, filters.card, filters.styles.join(","), filters.supporters, filters.won, limit,
		] as const,
	/**
	 * Community plans' feed sits under the same "feed" prefix as the teams',
	 * so a vote, a take-down or a new post reaches it through the same calls.
	 * "plans" in the place of an event kind keeps it apart from every team feed.
	 */
	planFeed: (sort: PlanSort, window: PlanWindow, filters: PlanFilters, limit: number) =>
		[
			"gallery", "feed", "plans", sort, sort === "top" ? window : null,
			filters.range, filters.strategies.join(","), filters.spendMin, filters.spendMax, filters.sweat, filters.sticker, limit,
		] as const,
	/** Outside "feed": it holds no rows, so nothing that patches a feed may reach it. */
	planChoices: () => ["gallery", "plan-choices"] as const,
	/**
	 * One event's community guides, under the same "feed" prefix so a vote,
	 * a take-down or a new post reaches it through the same calls. "guides" in
	 * the place of an event kind keeps it apart from the team feeds.
	 */
	guideFeed: (ref: PvpEventRef, sort: GuideSort) => ["gallery", "feed", "guides", ref.kind, ref.id, sort] as const,
	post: (publicId: string) => ["gallery", "post", publicId] as const,
	comments: (publicId: string) => ["gallery", "comments", publicId] as const,
	mine: () => ["gallery", "mine"] as const,
	/** Your saved and upvoted lists, under one prefix so a patch reaches both. */
	own: () => ["gallery", "own"] as const,
	ownList: (list: "saved" | "upvoted") => ["gallery", "own", list] as const,
}

// ── Reads ────────────────────────────────────────────────────────────────

/**
 * One event's feed. While a new sort, filter or longer list loads, the rows
 * already on screen stay (marked `isPlaceholderData`) instead of the list
 * collapsing to a spinner, but only within the same event: another event's
 * teams standing in for this one's would be wrong, not just old.
 */
export function useGalleryFeed(ref: PvpEventRef, sort: GallerySort, filters: GalleryFilters, limit: number) {
	return useQuery({
		queryKey: galleryKeys.feed(ref, sort, filters, limit),
		queryFn: async () =>
			readJson<GalleryFeed>(await galleryFeedFetch(ref, { sort, filters, limit }), "The gallery didn't load."),
		placeholderData: (previous, previousQuery) =>
			previousQuery && previousQuery.queryKey[2] === ref.kind && previousQuery.queryKey[3] === ref.id
				? previous
				: undefined,
	})
}

/** One post in full. A 404 (missing, hidden or taken down) is an HttpError with status 404. */
export function useGalleryPost(publicId: string | null) {
	return useQuery({
		queryKey: galleryKeys.post(publicId ?? ""),
		queryFn: async () => readJson<GalleryPost>(await galleryPostFetch(publicId ?? ""), "The team didn't load."),
		enabled: publicId !== null,
	})
}

/**
 * Community plans' feed. While another sort, window or filter loads, the
 * rows already on screen stay (marked `isPlaceholderData`): every plan feed
 * is the same pool of posts, so the old rows are only old, never wrong.
 *
 * `returning`: the reader is coming back to this list from a plan. They get
 * the rows they left, in the order they left them, with their own votes and
 * comments already in (patchPost). Asking again would reorder the list under
 * the place they are put back at. A change that marked the feeds for a refetch
 * (their own post edited or taken down) still gets one.
 */
export function usePlanFeed(
	{ sort, window, filters, limit }: { sort: PlanSort; window: PlanWindow; filters: PlanFilters; limit: number },
	{ returning = false } = {}
) {
	return useQuery({
		queryKey: galleryKeys.planFeed(sort, window, filters, limit),
		queryFn: async () =>
			readJson<PlanFeed>(await planFeedFetch({ sort, window, filters, limit }), "The Pull Plan Library didn't load."),
		placeholderData: (previous, previousQuery) =>
			previousQuery && previousQuery.queryKey[2] === "plans" ? previous : undefined,
		refetchOnMount: returning ? (query) => query.state.isInvalidated : true,
		// An hour, against the usual five minutes: a long plan and its comments
		// take longer than that to read, and the list has to be there on the way back.
		gcTime: 60 * 60_000,
	})
}

/**
 * The filters' choices alone, for a plan's own page: its tags take their words
 * from them. The list the reader came from has them already; anyone else asks
 * for the shortest list there is.
 */
export function usePlanChoices() {
	const client = useQueryClient()
	return useQuery({
		queryKey: galleryKeys.planChoices(),
		queryFn: async () =>
			(await readJson<PlanFeed>(await planFeedFetch({ sort: "top", window: "week", filters: NO_PLAN_FILTERS, limit: 1 }), "")).filters,
		initialData: () =>
			client
				.getQueriesData<PlanFeed>({ queryKey: ["gallery", "feed", "plans"] })
				.map(([, feed]) => feed?.filters)
				.find((filters) => filters !== undefined),
		staleTime: 10 * 60_000,
	})
}

/**
 * One plan post in full, for its own page. The same cache entry as a
 * team's (galleryKeys.post), so patchPost reaches it with no second path.
 * `fresh`: ask again on mount even when a recent copy is cached.
 */
export function usePlanPost(publicId: string | null, { fresh = false } = {}) {
	return useQuery({
		queryKey: galleryKeys.post(publicId ?? ""),
		queryFn: async () => readJson<PlanPost>(await galleryPostFetch(publicId ?? ""), "The plan didn't load."),
		enabled: publicId !== null,
		refetchOnMount: fresh ? "always" : true,
	})
}

/**
 * One event's community guides. While the other sort loads, the rows on
 * screen stay, within the same event only. `enabled` is false for a reader
 * the switch is not drawn for, so nothing is asked that the API would refuse.
 */
export function useGuideFeed(ref: PvpEventRef, sort: GuideSort, enabled = true) {
	return useQuery({
		queryKey: galleryKeys.guideFeed(ref, sort),
		queryFn: async () =>
			readJson<GuideFeed>(await guideFeedFetch(ref, sort), "The community guides didn't load."),
		placeholderData: (previous, previousQuery) =>
			previousQuery && previousQuery.queryKey[3] === ref.kind && previousQuery.queryKey[4] === ref.id
				? previous
				: undefined,
		// The count on the switch: kept a minute, so moving between views doesn't refetch it.
		staleTime: 60_000,
		enabled,
	})
}

/**
 * One community guide in full, with the guide drawn for this reader. The
 * same cache entry as any post (galleryKeys.post), so patchPost reaches it.
 */
export function useGuidePost(publicId: string | null) {
	return useQuery({
		queryKey: galleryKeys.post(publicId ?? ""),
		queryFn: async () => readJson<GuidePost>(await galleryPostFetch(publicId ?? ""), "The guide didn't load."),
		enabled: publicId !== null,
	})
}

/**
 * Where a comment thread lives. A post's comments and each section of a PvP
 * guide's are the same kind of thread (the API's GalleryComment, with a post
 * OR a guide as its parent), so one component draws both and only this
 * differs: the cache key, how a page is fetched, how a comment is added, and
 * who else counts the thread's comments (a post's stats, a guide's tabs).
 * Built by postThread here and guideThread (services/guideComments.ts).
 */
export interface CommentThreadSource {
	key: readonly unknown[]
	fetchPage: (page: number) => Promise<Response>
	create: (body: string, parent?: number) => Promise<Response>
	/** A visible comment came (+1) or went (-1): patch whatever else counts them. */
	countChanged: (client: QueryClient, delta: number) => void
}

/** A gallery post's thread. */
export function postThread(publicId: string): CommentThreadSource {
	return {
		key: galleryKeys.comments(publicId),
		fetchPage: (page) => galleryCommentsFetch(publicId, page),
		create: (body, parent) => galleryCommentCreate(publicId, body, parent),
		countChanged: (client, delta) => patchPost(client, publicId, { commentsDelta: delta }),
	}
}

/** A thread's comments, a page of top-level comments at a time, oldest first. */
export function useGalleryComments(source: CommentThreadSource) {
	return useInfiniteQuery({
		queryKey: source.key,
		queryFn: async ({ pageParam }) =>
			readJson<GalleryThread>(await source.fetchPage(pageParam), "The comments didn't load."),
		initialPageParam: 1,
		getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
	})
}

/** The signed-in person's posts, teams and plans, hidden ones too. */
export function useMyGalleryPosts(enabled = true) {
	return useQuery({
		queryKey: galleryKeys.mine(),
		queryFn: async () => readJson<AnyGalleryPost[]>(await galleryMyPosts(), "Your posts didn't load."),
		enabled,
	})
}

/**
 * Your team post for one event (there is one at most), or null. Read from your
 * posts and not from a team's `post`: a post outlives the team it was made from.
 */
export function useMyTeamPost(ref: PvpEventRef, enabled: boolean): { post: GalleryPost | null; isPending: boolean } {
	const mine = useMyGalleryPosts(enabled)
	const post = mine.data?.find((each): each is GalleryPost => isTeamPost(each) && sameEvent(each.event, ref))
	return { post: post ?? null, isPending: enabled && mine.isPending }
}

/**
 * Your saved posts or the posts you upvoted (the Your posts page's two tabs), a
 * page at a time.
 *
 * Read fresh on each visit and never again during it. A list can hold 500 posts,
 * and asking for it again means every page already open, 25 requests: after each
 * Remove, that would spend the hour's reads in one sitting. So no save or vote
 * refetches it, and it is forgotten when its tab closes, which is how a post saved
 * somewhere else is on it next time.
 */
export function useOwnPostList(list: "saved" | "upvoted") {
	return useInfiniteQuery({
		queryKey: galleryKeys.ownList(list),
		queryFn: async ({ pageParam }) =>
			readJson<OwnPostList>(await galleryOwnList(list, pageParam), list === "saved" ? "Your saved posts didn't load." : "Your upvoted posts didn't load."),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.next ?? undefined,
		staleTime: Infinity,
		gcTime: 0,
	})
}

// ── Writing to every copy of a post ──────────────────────────────────────

/**
 * A change to one post. Deltas rather than totals where the client is
 * guessing (an optimistic vote, a comment added), totals where the server
 * said (a vote's answer).
 */
interface PostPatch {
	my_vote?: VoteChoice
	/** The server's answer: the score, and the split when the viewer is staff. */
	votes?: VoteAnswer
	scoreDelta?: number
	commentsDelta?: number
	my_save?: boolean
}

/** What a vote PUT or DELETE answers, on a post or a comment. */
interface VoteAnswer {
	score: number
	my_vote: VoteChoice
	split?: VoteSplit
}

const VOTE_VALUE: Record<VoteChoice, number> = { up: 1, none: 0, down: -1 }

/**
 * How far the score moves going from one vote to another: up to down is -2.
 * The shown score is floored at 0, so near 0 this is a guess that the
 * server's answer corrects a moment later.
 */
export function voteDelta(from: VoteChoice | null, to: VoteChoice): number {
	return VOTE_VALUE[to] - VOTE_VALUE[from ?? "none"]
}

function patched<T extends GalleryRowBase>(row: T, patch: PostPatch): T {
	const score = patch.votes?.score ?? row.stats.score + (patch.scoreDelta ?? 0)
	const split = patch.votes ? patch.votes.split : row.stats.split
	return {
		...row,
		my_vote: patch.votes?.my_vote ?? patch.my_vote ?? row.my_vote,
		my_save: patch.my_save ?? row.my_save,
		stats: {
			...row.stats,
			score: Math.max(score, 0),
			...(split ? { split } : {}),
			comments: Math.max(row.stats.comments + (patch.commentsDelta ?? 0), 0),
		},
	}
}

/**
 * Any cached feed: an event's teams or Community plans. Both hold their rows
 * in `results`, and a patch only touches what every row has.
 */
type AnyFeed = GalleryFeed | PlanFeed | GuideFeed

/** `feed` with each row passed through `change`, typed for either kind of feed. */
function mapRows(feed: AnyFeed, change: (row: GalleryRowBase) => GalleryRowBase | null): AnyFeed {
	const results = (feed.results as GalleryRowBase[]).map(change).filter((row) => row !== null)
	return { ...feed, results } as AnyFeed
}

/** Applies `patch` to the post wherever it is cached: every feed, the post itself, your posts. */
function patchPost(client: QueryClient, publicId: string, patch: PostPatch): void {
	client.setQueriesData<AnyFeed>({ queryKey: galleryKeys.feeds() }, (feed) =>
		feed && mapRows(feed, (row) => (row.public_id === publicId ? patched(row, patch) : row))
	)
	client.setQueryData<AnyGalleryPost>(galleryKeys.post(publicId), (post) => post && patched(post, patch))
	client.setQueryData<AnyGalleryPost[]>(galleryKeys.mine(), (posts) =>
		posts?.map((post) => (post.public_id === publicId ? patched(post, patch) : post))
	)
	mapOwnLists(client, (row) => (row.public_id === publicId ? patched(row, patch) : row))
}

/** Every page of your saved and upvoted lists with each row passed through `change`; null drops the row. */
function mapOwnLists(client: QueryClient, change: (row: OwnListRow) => OwnListRow | null): void {
	client.setQueriesData<InfiniteData<OwnPostList>>({ queryKey: galleryKeys.own() }, (list) =>
		list && {
			...list,
			pages: list.pages.map((page) => ({ ...page, results: page.results.map(change).filter((row) => row !== null) })),
		}
	)
}

// ── Writes ───────────────────────────────────────────────────────────────

/** A vote to send: the choice, and the one it replaces (to step back on a refusal). */
export interface VoteWrite {
	choice: VoteChoice
	previous: VoteChoice | null
}

/**
 * Vote up, down, or take it back. Optimistic: the arrows and the score move
 * at once everywhere, step back if the server refuses, and settle on the
 * server's score when it answers (other people may have voted meanwhile).
 *
 * One hook per button pair, so each row has its own pending state.
 */
export function useGalleryVote() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async ({ publicId, choice }: VoteWrite & { publicId: string }) =>
			readJson<VoteAnswer>(await galleryVote(publicId, choice), "Your vote didn't go through. Try again in a moment."),
		onMutate: ({ publicId, choice, previous }) =>
			patchPost(client, publicId, { my_vote: choice, scoreDelta: voteDelta(previous, choice) }),
		onError: (_error, { publicId, choice, previous }) =>
			patchPost(client, publicId, { my_vote: previous ?? "none", scoreDelta: -voteDelta(previous, choice) }),
		onSuccess: (votes, { publicId }) => {
			patchPost(client, publicId, { votes })
		},
	})
}

/**
 * Save a post or take the save back. Optimistic, like a vote: every place
 * the post is drawn flips at once and steps back on a refusal (past the cap,
 * the server's sentence shows). The Your posts page's list needs no telling: it
 * is read afresh on each visit (useOwnPostList).
 */
export function useGallerySave() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async ({ publicId, save }: { publicId: string; save: boolean }) =>
			readJson<{ my_save: boolean }>(await galleryPostSave(publicId, save), "That didn't save. Try again in a moment."),
		onMutate: ({ publicId, save }) => patchPost(client, publicId, { my_save: save }),
		onError: (_error, { publicId, save }) => patchPost(client, publicId, { my_save: !save }),
		onSuccess: ({ my_save }, { publicId }) => {
			patchPost(client, publicId, { my_save })
		},
	})
}

/**
 * Take your own post down. It leaves every cached feed at once; the feeds
 * on screen are then refetched so counts and the uma filter catch up.
 */
export function useTakeDownPost() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async (publicId: string) =>
			expectOk(await galleryPostTakeDown(publicId), "Your post couldn't be taken down. Try again in a moment."),
		onSuccess: (_nothing, publicId) => {
			client.setQueriesData<AnyFeed>({ queryKey: galleryKeys.feeds() }, (feed) => {
				if (!feed || !(feed.results as GalleryRowBase[]).some((row) => row.public_id === publicId)) return feed
				const left = mapRows(feed, (row) => (row.public_id === publicId ? null : row))
				return { ...left, count: Math.max(feed.count - 1, 0) }
			})
			client.setQueryData<AnyGalleryPost[]>(galleryKeys.mine(), (posts) =>
				posts?.filter((post) => post.public_id !== publicId)
			)
			mapOwnLists(client, (row) => (row.public_id === publicId ? null : row))
			client.removeQueries({ queryKey: galleryKeys.post(publicId) })
			client.removeQueries({ queryKey: galleryKeys.comments(publicId) })
			void client.invalidateQueries({ queryKey: galleryKeys.feeds() })
		},
	})
}

/**
 * Move your own plan post to another level. Leaving the Library takes it out
 * of every cached feed at once, as a take-down does, so no list on screen
 * shows a link-only plan while the refetch is out; then the post's cache
 * takes the answer and the feeds and your posts refetch (rememberPublished).
 */
export function useSetPostLevel() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async ({ publicId, visibility, confirm }: { publicId: string; visibility: PlanVisibility; confirm: boolean }) =>
			readJson<PlanPost>(await galleryPostSetLevel(publicId, visibility, confirm), "That didn't save. Try again in a moment."),
		onSuccess: (post) => {
			if (post.visibility !== "public") {
				client.setQueriesData<AnyFeed>({ queryKey: galleryKeys.feeds() }, (feed) => {
					if (!feed || !(feed.results as GalleryRowBase[]).some((row) => row.public_id === post.public_id)) return feed
					const left = mapRows(feed, (row) => (row.public_id === post.public_id ? null : row))
					return { ...left, count: Math.max(feed.count - 1, 0) }
				})
			}
			// Your posts show the new level at once, not after their refetch,
			// so the control never snaps back to the old one.
			client.setQueryData<AnyGalleryPost[]>(galleryKeys.mine(), (posts) =>
				posts?.map((mine) => (mine.public_id === post.public_id ? post : mine))
			)
			rememberPublished(client, post)
		},
	})
}

/**
 * The answer to a change of one field on your own plan post. The rows on
 * screen take `changed` at once (no list waits on a refetch to show it), then
 * the post's cache takes the answer and the feeds refetch, since a filter may
 * now leave the post out.
 */
function takeChangedPost(client: QueryClient, post: PlanPost, changed: Partial<PlanPostRow>): void {
	client.setQueriesData<AnyFeed>({ queryKey: galleryKeys.feeds() }, (feed) =>
		feed && mapRows(feed, (row) => (row.public_id === post.public_id ? { ...row, ...changed } as GalleryRowBase : row))
	)
	client.setQueryData<AnyGalleryPost[]>(galleryKeys.mine(), (posts) =>
		posts?.map((mine) => (mine.public_id === post.public_id ? post : mine))
	)
	rememberPublished(client, post)
}

/** Change your own plan post's sticker. It moves no date and no vote. */
export function useSetPostSticker() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: async ({ publicId, sticker }: { publicId: string; sticker: PlanSticker | null }) =>
			readJson<PlanPost>(await galleryPostSetSticker(publicId, sticker ?? ""), "That didn't save. Try again in a moment."),
		onSuccess: (post) => takeChangedPost(client, post, { sticker: post.sticker ?? null }),
	})
}

/**
 * Show or hide a Finals win or win rates on your own team post. Every cached
 * copy takes the server's answer: `win`, `win_rates` and `umas` whole, so a mark
 * that moved leaves nothing behind. It moves no date and no vote.
 *
 * One at a time (`scope`): each answer is the whole post, so two tapped together
 * and answered out of order would leave the older one on screen.
 */
export function useShowResults() {
	const client = useQueryClient()
	return useMutation({
		scope: { id: "gallery-shown-results" },
		mutationFn: async ({ publicId, shown }: { publicId: string; shown: ShownResults }) =>
			readJson<GalleryPost>(await galleryPostShowResults(publicId, shown), "That didn't save. Try again in a moment."),
		onSuccess: (post) => {
			// The save of a run just before this set the post refetching
			// (pvpRunQueries.ts); that answer may be older than this one.
			void client.cancelQueries({ queryKey: galleryKeys.post(post.public_id) }, { revert: false })
			client.setQueriesData<AnyFeed>({ queryKey: galleryKeys.feeds() }, (feed) =>
				feed && mapRows(feed, (row) => (row.public_id === post.public_id ? { ...row, win: post.win, win_rates: post.win_rates, umas: post.umas } as GalleryRow : row))
			)
			client.setQueryData<AnyGalleryPost[]>(galleryKeys.mine(), (posts) =>
				posts?.map((mine) => (mine.public_id === post.public_id ? post : mine))
			)
			rememberPublished(client, post)
		},
	})
}

/**
 * Save an edited plan post (PostPlanDialog, `edit`), answered as postPlan
 * answers, so the dialog reads one result whichever way it saved.
 */
export async function editPlanPost(publicId: string, words: PlanPostWords): Promise<PostPlanResult> {
	const failed = "Your post didn't save. Try again in a moment."
	try {
		const response = await galleryPostSetWords(publicId, words)
		if (!response.ok) return { ok: false, ...(await refusal(response, failed)) }
		return { ok: true, post: (await response.json()) as PlanPost }
	} catch {
		return { ok: false, text: failed, field: null }
	}
}

/**
 * A post was made or replaced (PublishDialog): the post's cache takes the
 * answer, and the feeds and your posts are refetched, since a new post joins
 * every sort and a re-post may leave a filter. A re-post keeps its votes.
 */
export function rememberPublished(client: QueryClient, post: AnyGalleryPost): void {
	client.setQueryData(galleryKeys.post(post.public_id), post)
	void client.invalidateQueries({ queryKey: galleryKeys.feeds() })
	void client.invalidateQueries({ queryKey: galleryKeys.mine() })
}

type Thread = InfiniteData<GalleryThread, number>

/** `comment` added to the cached thread: at the end, or under its top-level parent. */
function withComment(thread: Thread, comment: GalleryComment, parent: number | null): Thread {
	if (parent === null) {
		const pages = [...thread.pages]
		const last = pages[pages.length - 1]
		pages[pages.length - 1] = { ...last, results: [...last.results, comment] }
		return { ...thread, pages }
	}
	return {
		...thread,
		pages: thread.pages.map((page) => ({
			...page,
			results: page.results.map((top) =>
				top.id === parent || top.replies.some((reply) => reply.id === parent)
					? { ...top, replies: [...top.replies, comment] }
					: top
			),
		})),
	}
}

/** The cached thread with `updated` in place of the comment it edits; a top comment keeps its replies. */
function withEdit(thread: Thread, updated: GalleryComment): Thread {
	return withPatch(thread, updated.id, (comment) => ({ ...comment, ...updated, replies: comment.replies }))
}

/** The cached thread with one comment (top or reply) changed by `change`. */
function withPatch(thread: Thread, id: number, change: (comment: GalleryComment) => GalleryComment): Thread {
	return {
		...thread,
		pages: thread.pages.map((page) => ({
			...page,
			results: page.results.map((top) =>
				top.id === id
					? change(top)
					: { ...top, replies: top.replies.map((reply) => (reply.id === id ? change(reply) : reply)) }
			),
		})),
	}
}

/**
 * Writing in a thread. A new comment or an edit goes straight into the cached
 * thread from the server's answer. A delete refetches the pages already
 * loaded instead, because a comment with replies stays as "[deleted]" and one
 * without vanishes, and only the server knows which. A thumbs-up shows at
 * once and takes the server's count when it answers.
 */
export function useCommentWrites(source: CommentThreadSource) {
	const client = useQueryClient()
	const key = source.key
	const failed = "Your comment couldn't be posted. Try again in a moment."

	const create = useMutation({
		mutationFn: async ({ body, parent }: { body: string; parent: number | null }) =>
			readJson<GalleryComment>(await source.create(body, parent ?? undefined), failed),
		onSuccess: (comment, { parent }) => {
			client.setQueryData<Thread>(key, (thread) => thread && withComment(thread, comment, parent))
			source.countChanged(client, 1)
		},
	})

	const edit = useMutation({
		mutationFn: async ({ id, body }: { id: number; body: string }) =>
			readJson<GalleryComment>(await galleryCommentEdit(id, body), failed),
		onSuccess: (comment) => client.setQueryData<Thread>(key, (thread) => thread && withEdit(thread, comment)),
	})

	const remove = useMutation({
		mutationFn: async (id: number) =>
			expectOk(await galleryCommentDelete(id), "That comment couldn't be deleted. Try again in a moment."),
		onSuccess: () => {
			source.countChanged(client, -1)
			void client.invalidateQueries({ queryKey: key })
		},
	})

	const vote = useMutation({
		mutationFn: async ({ id, choice }: { id: number; choice: VoteChoice }) =>
			readJson<VoteAnswer>(await galleryCommentVote(id, choice), "That didn't go through. Try again in a moment."),
		onMutate: ({ id, choice }) =>
			client.setQueryData<Thread>(key, (thread) =>
				thread &&
				withPatch(thread, id, (comment) =>
					comment.my_vote === choice
						? comment
						: { ...comment, my_vote: choice, score: Math.max(comment.score + voteDelta(comment.my_vote, choice), 0) }
				)
			),
		onSuccess: (answer, { id }) =>
			client.setQueryData<Thread>(key, (thread) => thread && withPatch(thread, id, (comment) => ({ ...comment, ...answer }))),
		onError: () => void client.invalidateQueries({ queryKey: key }),
	})

	return { create, edit, remove, vote }
}
