/**
 * The account page's "Your gallery posts", in three tabs (the address's
 * `?posts=`, so the galleries' "Saved" links land on the right one):
 *
 *   Your posts  (no param) every team, plan and guide the person has posted,
 *   Saved       (saved)    the posts they saved, newest save first,
 *   Upvoted     (upvoted)  the posts they upvoted, newest vote first.
 *
 * The two new lists are every kind, link-only plans too, and only what the
 * person may still open: the server leaves the rest out and never says so.
 * Each card there carries its author's name (the first tab's are all yours)
 * and a Remove that takes the save or the upvote back. Nobody else sees
 * either list (notes/saved-posts-plan.md).
 *
 * YOUR POSTS: every team and plan the person has
 * posted, with its umas (a team) or its totals (a plan), its numbers, whether
 * it is live or waiting for a moderator, and the ways to open, share or take
 * it down. A plan also carries its level control (PostLevelControl): the
 * only place to move an OLDER post of a plan, since the dialog updates a
 * plan's newest.
 *
 * Read from the gallery's query cache (services/galleryQueries.ts), so a vote
 * or a take-down made on the PvP page in this tab is already reflected. The
 * account page renders only for a signed-in person. Event names come with
 * each post, because the account page is outside /app and has no event list;
 * the uma pictures come from the small /umas list for the same reason.
 */

import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { ArrowBigUp, Bookmark, Copy, Eye, Link2, Loader2, MessageSquare } from "lucide-react"
import { toast } from "sonner"
import { UmaPortrait } from "../pvp/gallery/GalleryBits"
import { ACTION_BUTTON, DANGER_BUTTON, SECONDARY_BUTTON } from "../pvp/gallery/galleryStyles"
import { galleryShareUrl } from "../../services/galleryFetchCalls"
import { failureText, useGallerySave, useGalleryVote, useMyGalleryPosts, useOwnPostList, useTakeDownPost } from "../../services/galleryQueries"
import { posterName } from "../../utils/galleryText"
import { useUmaPictures } from "../../hooks/useUmaPictures"
import { formatDate } from "../../utils/dateFormat"
import { formatTimeAgo } from "../../utils/relativeDate"
import { countLabel } from "../../utils/plural"
import { STYLE_LABELS } from "../../utils/pvpGuide"
import { hoverCardProps } from "../../utils/hoverCards"
import { guidePostHref, isGuidePost, isPlanPost, isTeamPost, planPostHref } from "../../utils/galleryPost"
import { PostLevelControl } from "../community-plans/PostLevelControl"
import { PlanStickerPill } from "../community-plans/PlanSticker"
import { planTotalsLine, plural } from "../../utils/planTotals"
import type { AnyGalleryPost, OwnListRow } from "../../types/gallery"

/** Where the post opens, and what its heading line says. */
function postPlace(post: AnyGalleryPost | OwnListRow): { href: string; label: string } {
	if (isTeamPost(post)) {
		return {
			href: `/app/pvp?event=${post.event.kind}-${post.event.id}&view=gallery&post=${post.public_id}`,
			label: post.event.label,
		}
	}
	if (isGuidePost(post)) {
		return { href: guidePostHref(post.event, post.public_id), label: `Community guide, ${post.event.label}` }
	}
	return { href: planPostHref(post.public_id), label: "Pull Plan Library" }
}

type Tab = "mine" | "saved" | "upvoted"
const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
	{ id: "mine", label: "Your posts" },
	{ id: "saved", label: "Saved" },
	{ id: "upvoted", label: "Upvoted" },
]

/** Builds the click-time copy of a post's link (galleryShareUrl reads the page's address). */
async function share(publicId: string) {
	const url = galleryShareUrl(publicId)
	try {
		await navigator.clipboard.writeText(url)
		toast.success("Link copied.")
	} catch {
		toast(url)
	}
}

export function MyGalleryPosts({ className, titleClassName }: { className: string; titleClassName: string }) {
	const [params, setParams] = useSearchParams()
	const asked = params.get("posts")
	const tab: Tab = asked === "saved" || asked === "upvoted" ? asked : "mine"

	const pick = (next: Tab) =>
		setParams(
			(current) => {
				const copy = new URLSearchParams(current)
				if (next === "mine") copy.delete("posts")
				else copy.set("posts", next)
				return copy
			},
			{ replace: true }
		)

	return (
		<section className={className} aria-labelledby="gallery-posts">
			<h2 id="gallery-posts" className={titleClassName}>
				Your gallery posts
			</h2>
			<div role="tablist" aria-label="Gallery posts" className="mt-2 flex flex-wrap gap-1">
				{TABS.map((entry) => (
					<button
						key={entry.id}
						type="button"
						role="tab"
						id={`gallery-posts-tab-${entry.id}`}
						aria-selected={tab === entry.id}
						aria-controls="gallery-posts-panel"
						onClick={() => pick(entry.id)}
						className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
							tab === entry.id ? "bg-brand/15 text-brand" : "text-gray-300 hover:text-gray-100"
						}`}
					>
						{entry.label}
					</button>
				))}
			</div>
			<div role="tabpanel" id="gallery-posts-panel" aria-labelledby={`gallery-posts-tab-${tab}`}>
				{tab === "mine" ? <YourPosts /> : <OwnList key={tab} list={tab} />}
			</div>
		</section>
	)
}

function YourPosts() {
	const posts = useMyGalleryPosts()
	const pictures = useUmaPictures((posts.data?.length ?? 0) > 0)
	const takeDown = useTakeDownPost()
	const [confirming, setConfirming] = useState<string | null>(null)

	const remove = (publicId: string) =>
		takeDown.mutate(publicId, {
			onSuccess: () => {
				setConfirming(null)
				toast.success("Your post is down.")
			},
			onError: (error) => toast.error(failureText(error, "Your post couldn't be taken down. Try again in a moment.")),
		})

	return (
		<>
			{posts.isError ? (
				<div className="mt-2 flex flex-col items-start gap-2 text-sm text-gray-400" role="alert">
					Your posts didn't load.
					<button type="button" onClick={() => void posts.refetch()} className={SECONDARY_BUTTON}>
						Try again
					</button>
				</div>
			) : posts.isPending ? (
				<p className="mt-2 flex items-center gap-2 text-sm text-gray-400" role="status">
					<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
					Loading your posts…
				</p>
			) : posts.data.length === 0 ? (
				<p className="mt-2 text-sm leading-relaxed text-gray-300">
					You haven't posted a team yet. Build one on the{" "}
					<Link to="/app/pvp?view=team" className="text-brand hover:text-brand/75">
						PvP page
					</Link>{" "}
					and post it from there.
				</p>
			) : (
				<ul className="mt-3 flex flex-col gap-3">
					{posts.data.map((post) => (
						<li key={post.public_id} className="flex flex-col gap-2 rounded-lg border border-gray-700 bg-gray-900/40 p-3">
							<div className="flex flex-wrap items-center gap-2">
								{isPlanPost(post) && post.sticker && <PlanStickerPill sticker={post.sticker} />}
								<span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-100">{postPlace(post).label}</span>
								{post.hidden ? (
									<span className="rounded-full bg-highlight/15 px-2 py-0.5 text-xs font-medium text-highlight">
										Hidden while we review it
									</span>
								) : isPlanPost(post) && post.visibility && post.visibility !== "public" ? null : (
									// A plan below the Library isn't "live" anywhere; its level
									// control below says where it stands (say a state once).
									<span className="rounded-full bg-brand/15 px-2 py-0.5 text-xs font-medium text-brand">Live</span>
								)}
							</div>
							{post.caption && <p className="break-words text-sm text-gray-300">{post.caption}</p>}
							<PostSummary post={post} pictures={pictures} />
							<PostNumbers post={post} />
							<div className="flex flex-wrap items-center gap-2">
								<Link to={postPlace(post).href} className={ACTION_BUTTON}>
									Open
								</Link>
								<button type="button" onClick={() => void share(post.public_id)} className={ACTION_BUTTON}>
									<Link2 className="h-4 w-4" aria-hidden="true" />
									Copy link
								</button>
								{/* A plan's level, the same control as on the open post. */}
								{isPlanPost(post) && post.visibility && <PostLevelControl publicId={post.public_id} level={post.visibility} />}
								{confirming === post.public_id ? (
									<span className="flex items-center gap-1.5 text-sm text-gray-300">
										Take it down?
										<button
											type="button"
											disabled={takeDown.isPending}
											onClick={() => remove(post.public_id)}
											className={DANGER_BUTTON}
										>
											Take down
										</button>
										<button type="button" onClick={() => setConfirming(null)} className={SECONDARY_BUTTON}>
											Keep
										</button>
									</span>
								) : (
									<button type="button" onClick={() => setConfirming(post.public_id)} className={ACTION_BUTTON}>
										Take down
									</button>
								)}
							</div>
						</li>
					))}
				</ul>
			)}
		</>
	)
}

type Pictures = ReturnType<typeof useUmaPictures>

/** A team's or guide's umas, or a plan's banners and totals. */
function PostSummary({ post, pictures }: { post: AnyGalleryPost | OwnListRow; pictures: Pictures }) {
	// A team's umas carry their running style; a guide's don't.
	const umas = isTeamPost(post)
		? post.umas.map((member) => ({ id: member.uma, style: STYLE_LABELS[member.style] }))
		: isGuidePost(post)
			? post.umas.map((member) => ({ id: member.uma, style: null }))
			: null
	if (umas) {
		return (
			<ul className="flex gap-3" aria-label="Umas">
				{umas.map((member, at) => {
					const uma = pictures.get(member.id)
					return (
						<li key={at} className="flex w-16 flex-col items-center gap-0.5 text-center" {...hoverCardProps("uma", member.id)}>
							{/* The account page is an owner-named exception to the frame rule. */}
							<UmaPortrait uma={uma} className="w-12" frame={false} />
							<span className="w-full truncate text-[11px] text-gray-300">{uma?.name ?? ""}</span>
							{member.style && <span className="text-[11px] text-gray-500">{member.style}</span>}
						</li>
					)
				})}
			</ul>
		)
	}
	if (!isPlanPost(post)) return null
	return (
		<p className="text-sm text-gray-300">
			{plural(post.plan.row_count, "banner", "banners")} · {planTotalsLine(post.plan.pull_count, post.plan.step_count, post.plan.scout_count)}
		</p>
	)
}

/** Score, comments, views, copies and when it was posted. */
function PostNumbers({ post }: { post: AnyGalleryPost | OwnListRow }) {
	return (
		<p className="flex flex-wrap items-center gap-3 text-xs text-gray-400">
			<span className="flex items-center gap-1">
				<ArrowBigUp className="h-3.5 w-3.5" aria-hidden="true" />
				{`Score ${post.stats.score}`}
			</span>
			<span className="flex items-center gap-1">
				<MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
				{countLabel(post.stats.comments, "comment")}
			</span>
			<span className="flex items-center gap-1">
				<Eye className="h-3.5 w-3.5" aria-hidden="true" />
				{countLabel(post.stats.views, "view")}
			</span>
			<span className="flex items-center gap-1">
				<Copy className="h-3.5 w-3.5" aria-hidden="true" />
				{countLabel(post.stats.copies, "copy", "copies")}
			</span>
			<time dateTime={post.published_at} title={formatDate(post.published_at)}>
				Posted {formatTimeAgo(post.published_at)}
			</time>
		</p>
	)
}

/**
 * Saved or Upvoted: someone's posts, each with its author's name, Open, Copy
 * link and Remove. Remove takes the save back (Saved) or the upvote back
 * (Upvoted, the owner's call, 2026-12-15), and the post leaves the list.
 */
function OwnList({ list }: { list: "saved" | "upvoted" }) {
	const posts = useOwnPostList(list)
	const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = posts
	const rows = posts.data?.pages.flatMap((page) => page.results) ?? []
	const pictures = useUmaPictures(rows.length > 0)
	const save = useGallerySave()
	const vote = useGalleryVote()
	// Taken off here, and not read from the cached rows: a page that was already
	// on its way when Remove was pressed brings the older rows back with it.
	const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())
	const shown = rows.filter((post) => !removed.has(post.public_id))

	const remove = (post: OwnListRow) => {
		setRemoved((was) => new Set(was).add(post.public_id))
		const onError = (error: Error) => {
			setRemoved((was) => new Set([...was].filter((id) => id !== post.public_id)))
			toast.error(failureText(error, "That didn't go through. Try again in a moment."))
		}
		if (list === "saved") save.mutate({ publicId: post.public_id, save: false }, { onError })
		else vote.mutate({ publicId: post.public_id, choice: "none", previous: post.my_vote }, { onError })
	}

	// Everything on the pages so far was removed: the next one comes by itself.
	const isEmptied = shown.length === 0 && hasNextPage && !isFetchNextPageError
	useEffect(() => {
		if (isEmptied && !isFetchingNextPage) void fetchNextPage()
	}, [isEmptied, isFetchingNextPage, fetchNextPage])

	if (posts.isError && !posts.data) {
		return (
			<div className="mt-3 flex flex-col items-start gap-2 text-sm text-gray-400" role="alert">
				{posts.error.message}
				<button type="button" onClick={() => void posts.refetch()} className={SECONDARY_BUTTON}>
					Try again
				</button>
			</div>
		)
	}
	if (posts.isPending || isEmptied) {
		return (
			<p className="mt-3 flex items-center gap-2 text-sm text-gray-400" role="status">
				<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
				Loading…
			</p>
		)
	}
	if (shown.length === 0 && !hasNextPage) {
		return (
			<p className="mt-3 text-sm leading-relaxed text-gray-300">
				{list === "saved"
					? "Nothing saved yet. Open a team, a plan or a guide and press Save to keep it here."
					: "You haven't upvoted anything yet."}
			</p>
		)
	}
	return (
		<>
			<ul className="mt-3 flex flex-col gap-3">
				{shown.map((post) => (
					<li key={post.public_id} className="flex flex-col gap-2 rounded-lg border border-gray-700 bg-gray-900/40 p-3">
						<div className="flex flex-wrap items-center gap-2">
							{isPlanPost(post) && post.sticker && <PlanStickerPill sticker={post.sticker} />}
							<span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-100">
								{postPlace(post).label}
								{isPlanPost(post) && post.visibility === "link" && " · link only"}
							</span>
						</div>
						{post.caption && <p className="break-words text-sm text-gray-300">{post.caption}</p>}
						<Byline post={post} />
						<PostSummary post={post} pictures={pictures} />
						<PostNumbers post={post} />
						<div className="flex flex-wrap items-center gap-2">
							<Link to={postPlace(post).href} className={ACTION_BUTTON}>
								Open
							</Link>
							<button type="button" onClick={() => void share(post.public_id)} className={ACTION_BUTTON}>
								<Link2 className="h-4 w-4" aria-hidden="true" />
								Copy link
							</button>
							<button type="button" onClick={() => remove(post)} className={ACTION_BUTTON}>
								{list === "saved" ? (
									<Bookmark className="h-4 w-4 fill-current" aria-hidden="true" />
								) : (
									<ArrowBigUp className="h-4 w-4 fill-current" aria-hidden="true" />
								)}
								Remove
							</button>
						</div>
					</li>
				))}
			</ul>
			{hasNextPage && (
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<button type="button" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()} className={SECONDARY_BUTTON}>
						{isFetchingNextPage ? "Loading…" : "Load more"}
					</button>
					{isFetchNextPageError && <span className="text-xs text-highlight">Those didn't load. Try again.</span>}
				</div>
			)}
		</>
	)
}

/** Whose post it is: the one line the first tab doesn't need. */
function Byline({ post }: { post: OwnListRow }) {
	return <p className="text-sm text-gray-400">by {posterName(post.poster)}</p>
}
