/**
 * /app/plans/<public_id>: one Pull Plan Library plan on its own page
 * (notes/library-pages-plan.md): the way back to the Library, the plan's
 * heading (title, author, tags, votes), then PlanPostBody with its comments.
 *
 * THE WAY BACK. Pressed in from the list, it is the browser's own Back: the
 * same sort, filters, rows and place (CommunityPlansPage has how). Arrived at
 * by a link, there is no list behind this page, so it goes to the plain
 * Library. A real link in both cases, so it can be opened in a new tab.
 *
 * NEVER PRERENDERED, and noindex like a shared plan's link (AppRouteMeta): the
 * id is per post, and a link-only plan opens here too.
 */

import type { MouseEvent, ReactNode } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, Loader2 } from "lucide-react"
import { usePlanChoices, usePlanPost } from "../../services/galleryQueries"
import { HttpError } from "../../services/queryClient"
import type { PlanPost } from "../../types/gallery"
import { formatDate } from "../../utils/dateFormat"
import { LIBRARY_PATH } from "../../utils/galleryPost"
import { fromLibrary } from "../../utils/planFeedView"
import { plural } from "../../utils/planTotals"
import { GalleryVote, PosterLine, YouChip } from "../pvp/gallery/GalleryBits"
import { SECONDARY_BUTTON, postPanel } from "../pvp/gallery/galleryStyles"
import { PlanTags } from "./PlanFeedRow"
import { PlanPostBody } from "./PlanPostBody"
import { PlanStickerPill } from "./PlanSticker"

export const PlanPostPage = () => {
	const { publicId = "" } = useParams()
	// Keyed: another plan (a row of the bell's, say) is a fresh page, not this one's open forms.
	return <PlanPostView key={publicId} publicId={publicId} />
}

function PlanPostView({ publicId }: { publicId: string }) {
	const post = usePlanPost(publicId)
	const { state } = useLocation()
	const navigate = useNavigate()
	const list = fromLibrary(state)

	const leave = () => {
		if (list !== null) void navigate(-1)
		else void navigate(LIBRARY_PATH, { replace: true })
	}
	const back = (event: MouseEvent) => {
		// Only a plain press from the list is Back; a new tab or window is the link's own business.
		if (list === null || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		event.preventDefault()
		void navigate(-1)
	}

	// Taken down since it was read counts as gone; any other failed refresh keeps the plan on screen.
	const gone = post.error instanceof HttpError && post.error.status === 404
	let page: ReactNode
	if (gone) {
		page = <Note>This plan isn't up any more.</Note>
	} else if (post.data) {
		page = <PlanArticle post={post.data} onTakenDown={leave} />
	} else if (post.isError) {
		page = (
			<Note>
				The plan didn't load.
				<button type="button" onClick={() => void post.refetch()} className={SECONDARY_BUTTON}>
					Try again
				</button>
			</Note>
		)
	} else {
		page = (
			<p className="card-panel flex items-center justify-center gap-2 p-8 text-sm text-gray-400" role="status">
				<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
				Loading the plan…
			</p>
		)
	}

	return (
		<div className="mx-auto my-3 flex w-[calc(100%-1rem)] max-w-[72rem] flex-col gap-3 sm:w-[calc(100%-2rem)]">
			<Link
				to={{ pathname: LIBRARY_PATH, search: list ?? "" }}
				onClick={back}
				className="flex items-center gap-1.5 self-start rounded py-1 text-sm font-medium text-brand outline-none transition hover:text-brand/75 focus-visible:ring-2 focus-visible:ring-brand"
			>
				<ArrowLeft className="h-4 w-4" aria-hidden="true" />
				Back to the Library
			</Link>
			{page}
		</div>
	)
}

function Note({ children }: { children: ReactNode }) {
	return (
		<div className="card-panel flex flex-col items-start gap-3 p-4 text-sm text-gray-300" role="alert">
			{children}
		</div>
	)
}

/** The heading and the plan, in one panel with the author's look. */
function PlanArticle({ post, onTakenDown }: { post: PlanPost; onTakenDown: () => void }) {
	const choices = usePlanChoices()
	const look = post.poster.gallery_style
	return (
		<article data-gallery-style={look ?? undefined} className={postPanel(look)}>
			<header className="flex items-start gap-3 p-3 sm:p-4">
				<GalleryVote post={post} layout="column" />
				<div className="flex min-w-0 flex-1 flex-col gap-1.5">
					{post.sticker && <PlanStickerPill sticker={post.sticker} />}
					<h1 className="break-words font-display text-xl font-bold text-gray-100 sm:text-2xl">{post.caption}</h1>
					<PosterLine
						poster={post.poster}
						mine={post.is_mine}
						card={{ kind: "post", id: post.public_id }}
						extra={
							<>
								{post.is_mine && <YouChip />}
								<span className="text-xs text-gray-400">
									<time dateTime={post.published_at}>{formatDate(post.published_at)}</time>
									{" · "}
									{plural(post.stats.views, "view", "views")}
									{" · "}
									{plural(post.stats.copies, "copy", "copies")}
								</span>
							</>
						}
					/>
					<PlanTags row={post} choices={choices.data} />
				</div>
			</header>
			<div className="border-t border-gray-700 p-3 sm:p-4">
				<PlanPostBody post={post} onTakenDown={onTakenDown} />
			</div>
		</article>
	)
}
