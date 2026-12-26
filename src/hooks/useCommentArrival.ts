/**
 * Arriving at one comment: the address names it (`?comment=`,
 * utils/commentLink.ts; the bell's rows do), and the page opens with the
 * thread up, that comment in view and marked for a moment.
 *
 * TWO HALVES, because a thread can start out folded.
 *   useLinkedComment    read where the thread is drawn. A guide has several
 *                       (GuideComments), so it decides which one is meant
 *                       and unfolds it.
 *   useCommentArrival   inside the thread: finds the comment, loading more of
 *                       the thread if it has to, and brings it into view.
 *
 * FINDING IT. The thread's pages are loaded from the first on, up to
 * MAX_PAGES. The API could have said which page a comment is on, but the
 * answer would save little: the cached thread is a run of pages from the
 * first (adding, editing and deleting all count on that), so the ones before
 * it would load anyway, a page holds 50 threads, and nearly every thread is
 * one page. A thread that was already on screen is asked for again before the
 * comment is called missing, because the news is usually about a comment
 * written after it loaded.
 *
 * NOT THERE (deleted, hidden, or past the limit): the thread itself comes
 * into view and nothing is said. The row it came from is gone from the bell
 * by the next time it opens.
 */

import { useEffect, useEffectEvent, useLayoutEffect, useState, type RefObject } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { useTeamDrawer } from "../services/TeamDrawerContext"
import type { useGalleryComments } from "../services/galleryQueries"
import { dockRankings } from "../services/rankingsPinStore"
import { parseCommentParam, withoutComment } from "../utils/commentLink"
import { holdInView } from "../utils/holdInView"

export interface LinkedComment {
	id: number
	/** The history entry that asked, so the same comment asked for twice is two arrivals. */
	key: string
}

/** The comment this address asks for, or null. Null again once a thread has answered it. */
export function useLinkedComment(): LinkedComment | null {
	const { search, key } = useLocation()
	const id = parseCommentParam(new URLSearchParams(search))
	return id === null ? null : { id, key }
}

/** Most pages of a thread loaded to look for a comment: 1,000 top-level comments. */
const MAX_PAGES = 20

/** How long the comment stays marked. */
const MARK_MS = 5000

/** The attribute each comment of a thread carries, for finding its element. */
export const COMMENT_ID_ATTRIBUTE = "data-comment-id"

interface Arrival extends LinkedComment {
	/** When the thread on screen had loaded as this arrived. Anything newer is an answer to it. */
	threadFrom: number
}

/** `found` is null when the thread doesn't have it. */
interface Outcome {
	key: string
	found: number | null
}

/** Whether the reader is writing something: a scroll or a moved focus would take it from under them. */
function isWriting(): boolean {
	return document.activeElement?.matches("input, textarea, select, [contenteditable='true']") ?? false
}

/**
 * Answer `linked` in this thread. `thread` is its query and `sectionRef` its
 * element. Returns the id of the comment to mark, or null.
 */
export function useCommentArrival(
	linked: LinkedComment | null,
	thread: ReturnType<typeof useGalleryComments>,
	sectionRef: RefObject<HTMLElement | null>
): number | null {
	const { data, dataUpdatedAt, isFetching, isError, hasNextPage, refetch, fetchNextPage } = thread
	const location = useLocation()
	const navigate = useNavigate()
	const drawer = useTeamDrawer()

	// Kept here from the first render that sees it, since the address drops it
	// as soon as it is answered and the marking outlives that. Set while
	// rendering, React's way of taking a value over from a changed input: an
	// effect would draw the thread once without it.
	const [arrival, setArrival] = useState<Arrival | null>(null)
	const [outcome, setOutcome] = useState<Outcome | null>(null)
	const [faded, setFaded] = useState<string | null>(null)
	if (linked && linked.key !== arrival?.key) setArrival({ ...linked, threadFrom: dataUpdatedAt })

	const waiting = arrival !== null && outcome?.key !== arrival.key
	const loaded = data?.pages ?? []
	const isHere =
		waiting &&
		loaded.some((page) => page.results.some((top) => top.id === arrival.id || top.replies.some((reply) => reply.id === arrival.id)))
	const isFresh = waiting && dataUpdatedAt > arrival.threadFrom
	const isSpent = waiting && !isFetching && (isError || (isFresh && (!hasNextPage || loaded.length >= MAX_PAGES)))
	if (isHere) setOutcome({ key: arrival.key, found: arrival.id })
	else if (isSpent) setOutcome({ key: arrival.key, found: null })

	// Not on what is loaded: the thread again if it is older than the click, then its next page.
	const needsMore = waiting && !isHere && !isSpent && !isFetching
	useEffect(() => {
		if (!needsMore) return
		void (isFresh ? fetchNextPage() : refetch())
		// The page count too: the next page can arrive and still leave more to load.
	}, [needsMore, isFresh, loaded.length, fetchNextPage, refetch])

	// The team window and the pinned Rankings window float over the page and stay
	// open from page to page. One that landed on top of the comment is put away
	// (Rankings to its edge tab); beside it, it stays.
	const clearOfWindows = useEffectEvent((node: HTMLElement) => {
		const at = node.getBoundingClientRect()
		const covers = (id: string) => {
			const box = document.getElementById(id)?.getBoundingClientRect()
			return !!box && box.left < at.right && box.right > at.left && box.top < at.bottom && box.bottom > at.top
		}
		if (drawer?.open && covers("team-drawer")) drawer.setOpen(false)
		if (covers("rankings-window")) dockRankings(false)
	})

	// In a layout effect, so the reader never sees the page before the scroll.
	useLayoutEffect(() => {
		const section = sectionRef.current
		if (!outcome || !section) return
		const comment = outcome.found === null ? null : section.querySelector<HTMLElement>(`[${COMMENT_ID_ATTRIBUTE}="${outcome.found}"]`)
		const target = comment ?? section
		if (isWriting()) return
		return holdInView(target, () => {
			// Focus is what tells a screen reader, which then reads the comment out,
			// and where Tab goes on from. On the next frame: a post that opens in
			// this same moment puts focus on its own title first.
			target.focus({ preventScroll: true })
			clearOfWindows(target)
		})
	}, [outcome, sectionRef])

	useEffect(() => {
		if (!outcome) return
		const timer = window.setTimeout(() => setFaded(outcome.key), MARK_MS)
		return () => window.clearTimeout(timer)
	}, [outcome])

	// Answered: the address goes back to naming the post or the guide alone.
	const isAnswered = linked !== null && outcome?.key === linked.key
	const forget = useEffectEvent(() => {
		void navigate(
			{ pathname: location.pathname, search: withoutComment(location.search), hash: location.hash },
			{ replace: true, state: location.state, preventScrollReset: true }
		)
	})
	useEffect(() => {
		if (isAnswered) forget()
	}, [isAnswered])

	return outcome && outcome.key !== faded ? outcome.found : null
}
