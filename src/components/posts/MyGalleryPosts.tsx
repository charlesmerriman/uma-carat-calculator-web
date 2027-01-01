/**
 * The body of the Your posts page (PostsPage.tsx), in three tabs, the
 * address's `?tab=`, so a "Saved" link lands on the right one:
 *
 *   Posted   (no param) every team, plan and guide the person has posted,
 *   Saved    (saved)    the posts they saved, newest save first,
 *   Upvoted  (upvoted)  the posts they upvoted, newest vote first.
 *
 * Saved and Upvoted are every kind, link-only plans too, and only what the
 * person may still open: the server leaves the rest out and never says so.
 * Each card there carries its author's name (the first tab's are all theirs)
 * and a Remove that takes the save or the upvote back. Nobody else sees
 * either list (notes/saved-posts-plan.md).
 *
 * POSTED: every team and plan the person has posted, with its umas (a team)
 * or its totals (a plan), its numbers, whether it is live or waiting for a
 * moderator, and the ways to share or take it down. Pressing a card, in any
 * tab, opens its post. A plan also carries
 * its level control (PostLevelControl): the only place to move an OLDER post
 * of a plan, since the dialog updates a plan's newest.
 *
 * Read from the gallery's query cache (services/galleryQueries.ts), so a vote
 * or a take-down made on the PvP page in this tab is already reflected. Event
 * names come with each post, and the uma pictures from the small /umas list,
 * not the PvP catalogue: that is half a megabyte, for a few portraits.
 */

import { useEffect, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { ArrowBigUp, Bookmark, Copy, Eye, Link2, MessageSquare } from "lucide-react"
import { toast } from "sonner"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { UmaPortrait } from "../pvp/gallery/GalleryBits"
import { EmptyBox } from "../EmptyBox"
import { PageTabPanel, PageTabs, type PageTab } from "../PageTabs"
import { galleryShareUrl } from "../../services/galleryFetchCalls"
import { failureText, useGallerySave, useGalleryVote, useMyGalleryPosts, useOwnPostList, useTakeDownPost } from "../../services/galleryQueries"
import { posterName } from "../../utils/galleryText"
import { useCalculatorDataSafe } from "../../services/CalculatorContext"
import { useUmaPictures } from "../../hooks/useUmaPictures"
import { formatDate } from "../../utils/dateFormat"
import { formatTimeAgo } from "../../utils/relativeDate"
import { countLabel } from "../../utils/plural"
import { STYLE_LABELS } from "../../utils/pvpGuide"
import { GlidingList } from "../../motion/library/GlidingList"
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
		return { href: guidePostHref(post.event, post.public_id), label: `Community Guide, ${post.event.label}` }
	}
	return { href: planPostHref(post.public_id), label: "Pull Plan Library" }
}

type Tab = "mine" | "saved" | "upvoted"
const TABS: ReadonlyArray<PageTab<Tab>> = [
	{ id: "mine", label: "Posted" },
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

export function MyGalleryPosts() {
	const [params, setParams] = useSearchParams()
	const asked = params.get("tab")
	const tab: Tab = asked === "saved" || asked === "upvoted" ? asked : "mine"

	const pick = (next: Tab) => setParams(next === "mine" ? {} : { tab: next }, { replace: true })

	return (
		<div>
			<PageTabs idBase="gallery-posts" label="Your Posts" tabs={TABS} open={tab} onOpen={pick} />
			<PageTabPanel idBase="gallery-posts" open={tab} className="mt-4">
				{tab === "mine" ? <YourPosts /> : <OwnList key={tab} list={tab} />}
			</PageTabPanel>
		</div>
	)
}

function YourPosts() {
	const posts = useMyGalleryPosts()
	const oguri = useOguriLeaves("posts/mine", posts.data !== undefined)
	const pictures = useUmaPictures((posts.data?.length ?? 0) > 0)
	const takeDown = useTakeDownPost()
	const calculator = useCalculatorDataSafe()
	const [confirming, setConfirming] = useState<string | null>(null)
	const list = useRef<HTMLUListElement>(null)

	const remove = (publicId: string) =>
		takeDown.mutate(publicId, {
			onSuccess: () => {
				setConfirming(null)
				// A plan's: the plan menu's "Posted" mark goes with it.
				calculator?.forgetPlanPost(publicId)
				toast.success("Your post is down.")
			},
			onError: (error) => toast.error(failureText(error, "Your post couldn't be taken down. Try again in a moment.")),
		})

	return (
		<>
			{posts.isError ? (
				<div className="flex flex-col items-start gap-2 text-sm text-gray-400" role="alert">
					Your posts didn't load.
					<button type="button" onClick={() => void posts.refetch()} className="btn">
						Try again
					</button>
				</div>
			) : posts.isPending ? (
				<OguriLoading in="page" ref={oguri}>Loading your posts…</OguriLoading>
			) : posts.data.length === 0 ? (
				<EmptyBox>You haven't posted anything yet.</EmptyBox>
			) : (
				// One taken down: the ones under it close the gap.
				<GlidingList on={posts.data.map(({ public_id }) => public_id).join()} list={list}>
					<ul ref={list} className="flex flex-col gap-3">
						{posts.data.map((post) => (
							<li key={post.public_id} className={POST_CARD}>
								<div className="flex flex-wrap items-center gap-2">
									{isPlanPost(post) && post.sticker && <PlanStickerPill sticker={post.sticker} />}
									<PostTitle post={post} />
									{post.hidden ? (
										<span className="tag tag-tint text-highlight">
											Hidden while we review it
										</span>
									) : isPlanPost(post) && post.visibility && post.visibility !== "public" ? null : (
										// A plan below the Library isn't "live" anywhere; its level
										// control below says where it stands (say a state once).
										<span className="tag tag-tint text-brand">Live</span>
									)}
								</div>
								{post.caption && <p className="break-words text-sm text-gray-300">{post.caption}</p>}
								<PostSummary post={post} pictures={pictures} />
								<PostNumbers post={post} />
								<div className={`btn-row ${ABOVE_CARD}`}>
									<button type="button" onClick={() => void share(post.public_id)} className="btn">
										<Link2 aria-hidden="true" />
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
												className="btn btn-danger"
											>
												Take down
											</button>
											<button type="button" onClick={() => setConfirming(null)} className="btn">
												Keep
											</button>
										</span>
									) : (
										<button type="button" onClick={() => setConfirming(post.public_id)} className="btn">
											Take down
										</button>
									)}
								</div>
							</li>
						))}
					</ul>
				</GlidingList>
			)}
		</>
	)
}

/** A post's card. `relative`: PostTitle's link is stretched over it. */
const POST_CARD = "card-panel relative flex flex-col gap-2 p-3 transition-colors hover:border-gray-500"
/** Above that link, so a button keeps its own press. An uma is too, but only
 * under a mouse, where she has a hover card: a tap on her opens the post. */
const ABOVE_CARD = "relative z-[1] self-start"

/**
 * The card's heading, and the way in: a link stretched over the whole card, the
 * Pull Plan Library's idiom (PlanFeedRow), so a middle click works as on any link.
 */
function PostTitle({ post, note }: { post: AnyGalleryPost | OwnListRow; note?: string }) {
	const { href, label } = postPlace(post)
	return (
		<Link
			to={href}
			className="card-heading min-w-0 flex-1 break-words outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-brand"
		>
			{label}
			{note}
		</Link>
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
						<li key={at} className="flex w-16 flex-col items-center gap-0.5 text-center pointer-fine:relative pointer-fine:z-[1]" {...hoverCardProps("uma", member.id)}>
							<UmaPortrait uma={uma} className="w-12" />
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
 * Saved or Upvoted: someone's posts, each with its author's name, Copy link
 * and Remove. Remove takes the save back (Saved) or the upvote back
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
	const listRef = useRef<HTMLUListElement>(null)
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
	const oguri = useOguriLeaves(`posts/${list}`, posts.data !== undefined && !isEmptied)

	if (posts.isError && !posts.data) {
		return (
			<div className="flex flex-col items-start gap-2 text-sm text-gray-400" role="alert">
				{posts.error.message}
				<button type="button" onClick={() => void posts.refetch()} className="btn">
					Try again
				</button>
			</div>
		)
	}
	if (posts.isPending || isEmptied) {
		return (
			<OguriLoading in="page" ref={oguri}>Loading…</OguriLoading>
		)
	}
	if (shown.length === 0 && !hasNextPage) {
		return (
			<EmptyBox>
				{list === "saved"
					? "Nothing saved yet. Open a team, a plan or a guide and press Save to keep it here."
					: "You haven't upvoted anything yet."}
			</EmptyBox>
		)
	}
	return (
		<>
			{/* Not for a page that Load more brings. */}
			<GlidingList on={String(removed.size)} list={listRef}>
				<ul ref={listRef} className="flex flex-col gap-3">
					{shown.map((post) => (
						<li key={post.public_id} className={POST_CARD}>
							<div className="flex flex-wrap items-center gap-2">
								{isPlanPost(post) && post.sticker && <PlanStickerPill sticker={post.sticker} />}
								<PostTitle post={post} note={isPlanPost(post) && post.visibility === "link" ? " · link only" : undefined} />
							</div>
							{post.caption && <p className="break-words text-sm text-gray-300">{post.caption}</p>}
							<Byline post={post} />
							<PostSummary post={post} pictures={pictures} />
							<PostNumbers post={post} />
							<div className={`btn-row ${ABOVE_CARD}`}>
								<button type="button" onClick={() => void share(post.public_id)} className="btn">
									<Link2 aria-hidden="true" />
									Copy link
								</button>
								<button type="button" onClick={() => remove(post)} className="btn">
									{list === "saved" ? (
										<Bookmark className="fill-current" aria-hidden="true" />
									) : (
										<ArrowBigUp className="fill-current" aria-hidden="true" />
									)}
									Remove
								</button>
							</div>
						</li>
					))}
				</ul>
			</GlidingList>
			{hasNextPage && (
				<div className="mt-3 btn-row">
					<button type="button" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()} className="btn">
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
