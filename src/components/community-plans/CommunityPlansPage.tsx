/**
 * /app/plans: Community plans, pull plans players have posted
 * (notes/pull-plan-database-plan.md, Design 6 to 8).
 *
 * Top to bottom, under the Calculator screen's bar (CalculatorTabs, the way
 * back to the calculator): the heading with "Post a plan" (the open plan,
 * through PostPlanDialog); the
 * sort bar (Top for Today / This week / This month / All
 * time, and New) with the count; then the filter sidebar beside the list.
 * Below `lg` the sidebar is a "Filters" button opening the same controls in a
 * sheet. A row is a link to its plan's own page (PlanFeedRow, PlanPostPage).
 *
 * THE ADDRESS HOLDS THE VIEW. Sort, window and the filters are query
 * parameters (`?sort=new&spend_min=100&strategy=front,pace`), so a filtered
 * list can be linked. They are also remembered per device: on a visit with none
 * in the address, the last ones are put back. That read is in an effect, never
 * at render: the page is prerendered, and render-time code here must never
 * touch `localStorage` (frontend-ui.md).
 *
 * BACK FROM A PLAN IS THE LIST AS IT WAS LEFT, in three parts:
 *   - the view is in the address, and how many rows were loaded is on the same
 *     history entry (utils/planFeedView.ts, listState);
 *   - the rows come from the query cache, in the order they were in, so they
 *     are there in the first render (usePlanFeed's `returning`);
 *   - with the list its old height at once, the site's own scroll memory
 *     (hooks/useScrollReset.ts) puts the reader back at the row they pressed.
 *
 * `?post=<id>` is how one plan was linked before it had a page (2026-12-29):
 * it goes on to that page with the comment it names, if any. The bell's rows and
 * links people have saved still use it.
 *
 * OPEN TO EVERYONE since the opening release (2026-11-30): guests read and
 * copy, any account posts. It was early access first (Design 8); the server
 * still decides (plan_gallery.can_use), so closing it again is the API's
 * change; a refusal would show as the list's error state.
 */

import { useEffect, useRef, useState } from "react"
import { Navigate, useLocation, useSearchParams } from "react-router-dom"
import { Loader2, SlidersHorizontal } from "lucide-react"
import { useCalculatorData } from "../../services/CalculatorContext"
import { usePlanFeed } from "../../services/galleryQueries"
import { GALLERY_FEED_STEP, NO_PLAN_FILTERS } from "../../types/gallery"
import type { PlanFeed, PlanSort, PlanWindow } from "../../types/gallery"
import { REMEMBER_KEY, VIEW_PARAMS, filtersSet, listState, readView, rowsIn, writeView, type PlanView } from "../../utils/planFeedView"
import { COMMENT_PARAM } from "../../utils/commentLink"
import { planPostHref } from "../../utils/galleryPost"
import { GalleryModal } from "../pvp/gallery/GalleryModal"
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../pvp/gallery/galleryStyles"
import { SavedLink, YourPostsLink } from "../pvp/gallery/GalleryBits"
import { PostPlanDialog } from "./PostPlanDialog"
import { PlanFeedHeading, PlanFeedRow } from "./PlanFeedRow"
import { PlanFilters } from "./PlanFilters"

// Wider than the other tabs' 80rem: the list beside the 17rem sidebar needs
// 64rem (PlanFeedRow's `@5xl/plans`) to draw the banner pictures, which a
// 1440 screen gives it at 96rem and an 80rem page never would.
const CONTAINER = "mx-auto my-3 flex w-[calc(100%-1rem)] max-w-[96rem] flex-col gap-4 sm:w-[calc(100%-2rem)]"

/** Top's windows, in the sort bar's order. */
const WINDOWS: Array<{ value: PlanWindow; label: string }> = [
	{ value: "day", label: "Today" },
	{ value: "week", label: "This week" },
	{ value: "month", label: "This month" },
	{ value: "all", label: "All time" },
]

/** The plan opened last, so coming back puts the keyboard on its row and not at the top of the page. */
let lastOpened: string | null = null

export const CommunityPlansPage = () => {
	const [params] = useSearchParams()
	const linked = params.get("post")
	if (linked) {
		const comment = params.get(COMMENT_PARAM)
		const search = comment === null ? "" : `?${new URLSearchParams({ [COMMENT_PARAM]: comment })}`
		return <Navigate to={{ pathname: planPostHref(linked), search }} replace />
	}
	return <Library />
}

function Library() {
	const [params, setParams] = useSearchParams()
	const { key, state } = useLocation()
	const view = readView(params)
	const rows = rowsIn(state)
	const limit = rows ?? GALLERY_FEED_STEP
	// Read once: whether this is a history entry the list has been on before.
	const [returning] = useState(rows !== null)
	const [sheetOpen, setSheetOpen] = useState(false)
	const [posting, setPosting] = useState(false)
	const { plans, activePlanId } = useCalculatorData()
	// A guest has no plan list (activePlanId null): nothing to post from here.
	const activePlan = plans.find((plan) => plan.id === activePlanId)
	const feed = usePlanFeed({ ...view, limit }, { returning })

	// Settle on a history entry the list hasn't been on: put back the last view
	// when the address names none, and leave the row count there. An entry that
	// has one is somewhere the reader is coming back to, so its address stands.
	// Both in effects: see the header.
	const settled = useRef<string | null>(null)
	useEffect(() => {
		if (settled.current === key) return
		const arriving = settled.current === null
		settled.current = key
		if (rows !== null) return
		let next = params
		if (arriving && !VIEW_PARAMS.some((name) => params.has(name))) {
			try {
				const saved = window.localStorage.getItem(REMEMBER_KEY)
				if (saved) next = writeView(params, readView(new URLSearchParams(saved)))
			} catch {
				// Storage blocked: the page just starts on the defaults.
			}
		}
		setParams(next, { replace: true, state: listState(GALLERY_FEED_STEP) })
	}, [key, rows, params, setParams])
	const viewKey = writeView(new URLSearchParams(), view).toString()
	useEffect(() => {
		try {
			window.localStorage.setItem(REMEMBER_KEY, viewKey)
		} catch {
			// Not remembered; nothing else depends on it.
		}
	}, [viewKey])

	const changeView = (next: Partial<PlanView>) =>
		setParams(writeView(params, { ...view, ...next }), { replace: true, state: listState(GALLERY_FEED_STEP) })
	const loadMore = () => setParams(params, { replace: true, state: listState(limit + GALLERY_FEED_STEP) })

	// Never scrolls: the place is hooks/useScrollReset.ts's to put back.
	useEffect(() => {
		const opened = lastOpened
		lastOpened = null
		if (!returning || opened === null) return
		const row = Array.from(document.querySelectorAll<HTMLElement>("[data-plan-row]")).find((each) => each.dataset.planRow === opened)
		row?.querySelector<HTMLElement>("h3 a")?.focus({ preventScroll: true })
	}, [returning])

	const setCount = filtersSet(view.filters)

	return (
		<div className={CONTAINER}>
			<header className="flex flex-wrap items-start gap-x-4 gap-y-2">
				<div className="mr-auto min-w-0">
					<h1 className="font-display text-xl font-bold text-gray-100 sm:text-2xl">Pull Plan Library</h1>
					<p className="mt-1 text-sm text-gray-400">
						Pull plans other players have posted. Open one to see every banner and what your own resources would cover, then
						copy it or take single banners.
					</p>
				</div>
				{/* No "My plans" link: the Calculator screen's bar above is the
				    way back (owner, 2026-11-24). Always "Post a plan": a posted
				    plan may be posted again, and the dialog asks which. */}
				<YourPostsLink className={SECONDARY_BUTTON} />
				<SavedLink className={SECONDARY_BUTTON} />
				{activePlan && activePlan.post_public_id !== undefined && (
					<button type="button" onClick={() => setPosting(true)} className={PRIMARY_BUTTON}>
						Post a plan
					</button>
				)}
			</header>
			{posting && activePlan && <PostPlanDialog plan={activePlan} onClose={() => setPosting(false)} />}

			<SortBar view={view} count={feed.data?.count} onChange={changeView} />

			<div className="flex flex-col gap-4 lg:flex-row lg:items-start">
				{/* 17rem: a range option names its scenario ("Up to ..."), which has
				    to fit the closed select beside its arrow. */}
				<aside className="card-panel hidden w-68 shrink-0 p-3 lg:block" aria-label="Filters">
					<h2 className="mb-3 text-sm font-semibold text-gray-100">Filters</h2>
					{feed.data && <PlanFilters choices={feed.data.filters} value={view.filters} onChange={(filters) => changeView({ filters })} />}
				</aside>
				<button type="button" onClick={() => setSheetOpen(true)} className={`${SECONDARY_BUTTON} self-start lg:hidden`}>
					<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
					{setCount > 0 ? `Filters (${setCount})` : "Filters"}
				</button>
				{sheetOpen && feed.data && (
					<GalleryModal title="Filters" onClose={() => setSheetOpen(false)}>
						<PlanFilters choices={feed.data.filters} value={view.filters} onChange={(filters) => changeView({ filters })} />
					</GalleryModal>
				)}

				<div className="@container/plans flex min-w-0 flex-1 flex-col gap-2">
					<FeedList
						feed={feed.data}
						isPending={feed.isPending}
						isError={feed.isError}
						onRetry={() => void feed.refetch()}
						onClearFilters={setCount > 0 ? () => changeView({ filters: NO_PLAN_FILTERS }) : null}
					/>
					{feed.data?.has_more && (
						<button
							type="button"
							disabled={feed.isFetching}
							onClick={loadMore}
							className={`${SECONDARY_BUTTON} self-center`}
						>
							{feed.isFetching && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
							Load more
						</button>
					)}
				</div>
			</div>
		</div>
	)
}

function SortBar({ view, count, onChange }: {
	view: PlanView
	count: number | undefined
	onChange: (next: { sort: PlanSort; window?: PlanWindow }) => void
}) {
	const tab = (selected: boolean) =>
		`rounded-md px-3 py-1.5 text-sm transition ${selected ? "bg-brand/15 font-semibold text-brand" : "text-gray-300 hover:bg-gray-700 hover:text-gray-100"}`
	return (
		<nav className="flex flex-wrap items-center gap-x-1 gap-y-2" aria-label="Sort">
			{/* On a phone "Top" takes its own line, so the four windows fit on one
			    (canvas r4-10); from `sm` it sits beside them. */}
			<span className="w-full text-sm text-gray-400 sm:mr-1 sm:w-auto">Top</span>
			<span className="flex items-center gap-1">
				{WINDOWS.map((choice) => {
					const selected = view.sort === "top" && view.window === choice.value
					return (
						<button key={choice.value} type="button" aria-pressed={selected} onClick={() => onChange({ sort: "top", window: choice.value })} className={`${tab(selected)} whitespace-nowrap`}>
							{choice.label}
						</button>
					)
				})}
			</span>
			<span className="mx-2 hidden h-5 w-px bg-gray-700 sm:block" aria-hidden="true" />
			<button type="button" aria-pressed={view.sort === "new"} onClick={() => onChange({ sort: "new" })} className={tab(view.sort === "new")}>
				New
			</button>
			{count !== undefined && (
				<span className="ml-auto text-sm text-gray-400">{count === 1 ? "1 plan" : `${count.toLocaleString()} plans`}</span>
			)}
		</nav>
	)
}

function FeedList({ feed, isPending, isError, onRetry, onClearFilters }: {
	feed: PlanFeed | undefined
	isPending: boolean
	isError: boolean
	onRetry: () => void
	/** Set when filters are on: the empty state offers to clear them. */
	onClearFilters: (() => void) | null
}) {
	if (isError && !feed) {
		return (
			<div className="card-panel flex flex-col items-start gap-3 p-4 text-sm text-gray-300" role="alert">
				The Pull Plan Library didn't load.
				<button type="button" onClick={onRetry} className={SECONDARY_BUTTON}>
					Try again
				</button>
			</div>
		)
	}
	if (isPending || !feed) {
		return (
			<p className="card-panel flex items-center justify-center gap-2 p-8 text-sm text-gray-400" role="status">
				<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
				Loading plans…
			</p>
		)
	}
	if (feed.results.length === 0) {
		return (
			<div className="card-panel flex flex-col items-center gap-2 p-6 text-center text-sm text-gray-300">
				{onClearFilters ? (
					<>
						No plans match these filters.
						<button type="button" onClick={onClearFilters} className="font-medium text-brand transition hover:text-brand/75">
							Clear filters
						</button>
					</>
				) : (
					"Nobody has posted a plan yet."
				)}
			</div>
		)
	}
	return (
		<>
			<PlanFeedHeading />
			<ul className="flex flex-col gap-2" aria-label="Plans">
				{feed.results.map((row) => (
					<PlanFeedRow
						key={row.public_id}
						row={row}
						choices={feed.filters}
						onOpen={() => {
							lastOpened = row.public_id
						}}
					/>
				))}
			</ul>
		</>
	)
}
