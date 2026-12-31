import { useId, useMemo, useRef, useState } from "react"
import { useDismiss, useFloating, useInteractions } from "@floating-ui/react"
import { Link, useSearchParams } from "react-router-dom"
import { ChevronDown, CircleHelp, Search, Trophy } from "lucide-react"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useAccount } from "../../services/AuthContext"
import { useSiteContent } from "../../services/SiteContentContext"
import { MarkdownContent } from "../info/MarkdownContent"
import { FOCUS_TAILROOM, useFocusScroll } from "../../hooks/useFocusScroll"
import { useBackToTop } from "../../hooks/useBackToTop"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useLegendRaceMarks } from "../../hooks/useLegendRaceMarks"
import { FloatingBackToTop } from "../BackToTop"
import { EmptyBox } from "../EmptyBox"
import { formatDate } from "../../utils/dateFormat"
import {
	LEGEND_RACES_RELEASE_PARAM,
	arrivalCountdown,
	datedReleases,
	legendRacesReleaseHref,
	parseReleaseFocus,
	releaseByUmaId,
	splitByToday,
	tentativeReleases,
} from "../../utils/dailyLegendRaces"
import type { DailyLegendRaceRelease } from "../../types"
import { LegendRaceReleaseCard } from "./LegendRaceReleaseCard"
import { MarkedUmas } from "./MarkedUmas"
import { nameMatches } from "../../utils/searchText"
import { nicknamesOf, outfitCharacter } from "../../utils/characterNicknames"
import { AD_PLACES_CLASS } from "../../services/adPlaces"

/** The heading while the page's admin row has not loaded. Mirrors the seed's title. */
const FALLBACK_TITLE = "Daily Legend Races"

/**
 * The Legend Races tab (route: /app/legend-races): when each batch of umas
 * joins the daily legend races, and how long grinding one of them takes.
 *
 * Top to bottom: the page's name with the admin-written text (the grind guidance)
 * behind its "?", a line per oshi (signed-in supporters only), the umas the reader marked, a search box, the batches still to come, the tentative
 * ones with no date yet, and the ones already out (collapsed, since the
 * reader came for what is next).
 *
 * The time-limited Legend Race EVENTS are not here: they are bars on the
 * Timeline, under the banner running when each starts, with a filter of
 * their own (LegendRaceEventRow; the team, 2026-12).
 *
 * Everything an editor might change comes from the API: the batches and
 * their umas (`daily_legend_race_data`), and the title and text (the
 * `daily-legend-races` site page, numbers included). The date rules live in
 * utils/dailyLegendRaces.ts.
 *
 * Inside the /app loading gate, so it is never prerendered and can read the
 * clock and the account freely. Its head tags come from AppRouteMeta.
 */
/**
 * The page's name, and its admin-written text behind a "?" beside it. The text
 * floats over the page, so opening it moves nothing, and it is in the document
 * while closed (`hidden`), not only after a click. The "?" again, Escape or a
 * press anywhere else closes it.
 */
const PageName = ({ title, body }: { title: string; body: string | undefined }) => {
	const [open, setOpen] = useState(false)
	const textId = useId()
	const { refs, context } = useFloating({ open, onOpenChange: setOpen })
	const { setReference, setFloating } = refs
	const { getReferenceProps, getFloatingProps } = useInteractions([useDismiss(context)])
	const label = `About ${title}`
	return (
		<div className="relative flex items-center gap-3">
			{/* The phone's size at every width: from lg the screen's own name is large right above. */}
			<h1 className="page-title min-w-0 lg:text-[1.75rem] lg:[&_svg]:size-6">
				<Trophy aria-hidden="true" />
				{title}
			</h1>
			{/* No loading state for the text: the batches below are the page, and
			    they are already here. The "?" comes with its words. */}
			{body && (
				<>
					<button
						ref={setReference}
						type="button"
						aria-label={label}
						title={label}
						aria-expanded={open}
						aria-controls={textId}
						className="btn btn-icon btn-sm"
						{...getReferenceProps({ onClick: () => setOpen((was) => !was) })}
					>
						<CircleHelp aria-hidden="true" />
					</button>
					<div
						ref={setFloating}
						id={textId}
						hidden={!open}
						role="group"
						aria-label={label}
						className="popup absolute top-full left-0 z-20 mt-2 w-full max-w-xl px-4 py-3 text-sm"
						{...getFloatingProps()}
					>
						<MarkdownContent markdown={body} paragraphClassName="mt-1 leading-relaxed text-gray-300" />
					</div>
				</>
			)}
		</div>
	)
}

export const DailyLegendRaces = () => {
	const { dailyLegendRaceData, characterNicknames } = useCalculatorData()
	const { account } = useAccount()
	const page = useSiteContent().page("daily-legend-races")
	const [searchParams] = useSearchParams()
	const [query, setQuery] = useState("")
	const [showAvailable, setShowAvailable] = useState(false)

	// One clock reading per mount, so every card measures from the same "now".
	const now = useMemo(() => new Date(), [])
	const dated = useMemo(() => datedReleases(dailyLegendRaceData), [dailyLegendRaceData])
	const { upcoming, available } = useMemo(() => splitByToday(dated, now), [dated, now])
	// Batches an editor entered before the timeline had a banner for them, so
	// they have no date. Listed in a section of their own, marked tentative.
	const tentative = useMemo(() => tentativeReleases(dailyLegendRaceData), [dailyLegendRaceData])

	// The oshis this account's tier covers (the first `oshi_slots`), the same
	// cut the account picture uses. A lapsed supporter keeps their rows but
	// not the perk, so the uncovered ones are left out here too.
	const coveredOshis = useMemo(
		() => (account ? account.oshis.slice(0, account.oshi_slots) : []),
		[account]
	)
	// The tiles' rainbow frame: every outfit of each covered favorite, the
	// set every page frames. The lines above the list stay one per pick.
	const oshiIds = useOshiIds()
	const oshiReleases = useMemo(() => {
		const byUma = releaseByUmaId<DailyLegendRaceRelease>([...dated, ...tentative])
		return coveredOshis.flatMap((oshi) => {
			const release = byUma.get(oshi.id)
			return release ? [{ oshi, release }] : []
		})
	}, [coveredOshis, dated, tentative])

	const marks = useLegendRaceMarks()

	// A link to one batch (the pill on a Timeline banner card, or an oshi
	// line) names it in the URL. If that batch is already out, its list opens
	// for it. Adjusted during render, keyed on the target, so following a
	// second link opens the list again even after the reader closed it.
	const focusId = parseReleaseFocus(searchParams.get(LEGEND_RACES_RELEASE_PARAM))
	const [openedForFocus, setOpenedForFocus] = useState<number | null>(null)
	if (focusId !== openedForFocus) {
		setOpenedForFocus(focusId)
		if (focusId !== null && available.some((release) => release.id === focusId)) {
			setShowAvailable(true)
		}
	}

	// Search narrows each batch to the umas whose name matches, and hides a
	// batch with none. A batch with no umas entered yet still shows when there
	// is no query: its date is news on its own.
	const search = query.trim().toLowerCase()
	const narrow = <T extends DailyLegendRaceRelease>(releases: T[]): T[] =>
		search === ""
			? releases
			: releases
				.map((release) => ({
					...release,
					umas: release.umas.filter((uma) =>
						nameMatches(search, uma.name, ...nicknamesOf(outfitCharacter(uma.game_id), characterNicknames))
					),
				}))
				.filter((release) => release.umas.length > 0)
	const shownUpcoming = narrow(upcoming)
	const shownTentative = narrow(tentative)
	const shownAvailable = narrow(available)
	const availableOpen = showAvailable || search !== ""

	const focusRef = useRef<HTMLElement | null>(null)
	const rendered = [...shownUpcoming, ...shownTentative, ...(availableOpen ? shownAvailable : [])]
	const focusIndex = focusId === null ? -1 : rendered.findIndex((release) => release.id === focusId)
	useFocusScroll(focusRef, focusIndex >= 0 ? focusId : null)
	// Room to scroll the last card to the top; see FOCUS_TAILROOM.
	const focusNeedsTailroom = focusIndex >= 0 && focusIndex === rendered.length - 1

	const { topRef, isAwayFromTop, scrollToTop } = useBackToTop()

	// Only the next two batches start open; every other card is its heading
	// line until tapped (design polish item 22a, see LegendRaceReleaseCard). A
	// search, or the batch a link names, opens a card regardless.
	const OPEN_UPCOMING = 2
	const renderCard = (release: DailyLegendRaceRelease, isAvailable: boolean, defaultOpen = false) => (
		<LegendRaceReleaseCard
			key={release.id}
			release={release}
			now={now}
			isAvailable={isAvailable}
			oshiIds={oshiIds}
			marks={marks}
			focusRef={release.id === focusId ? focusRef : undefined}
			isFocused={release.id === focusId}
			defaultOpen={defaultOpen}
			forceOpen={search !== "" || release.id === focusId}
		/>
	)

	return (
		// No scroll anchoring: marking an uma does its own (LegendRaceReleaseCard's markInPlace).
		<div className={AD_PLACES_CLASS.legendRaces} data-ad-places="legend-races">
			<header>
				{/* Scroll anchor for "back to top" — zero-height, so it costs no layout.
				    Inside the header rather than ahead of it, because the page root is a
				    flex column with gap-4: a sibling anchor would push the title down by a
				    gap's worth. Here it marks the same spot for free. */}
				<div ref={topRef} aria-hidden="true" />
				<PageName title={page?.title ?? FALLBACK_TITLE} body={page?.body} />
			</header>

			{oshiReleases.length > 0 && (
				<section aria-labelledby="legend-races-oshis" className="card-panel px-4 py-3">
					<h2 id="legend-races-oshis" className="section-heading">
						Your favorites
					</h2>
					<ul className="mt-1 space-y-0.5 text-sm text-gray-300">
						{oshiReleases.map(({ oshi, release }) => {
							// Null for an oshi in a tentative batch: she is on the
							// list, but nobody knows when yet.
							const start = release.start_date === null ? null : new Date(release.start_date)
							return (
								<li key={oshi.id}>
									<span className="font-medium text-gray-100">{oshi.name}</span>
									{start === null
										? ": no date yet ("
										: start.getTime() <= now.getTime()
											? ": in the daily races now ("
											: `: joins ${formatDate(release.start_date)}, ${arrivalCountdown(start, now)} (`}
									<Link
										to={legendRacesReleaseHref(release.id)}
										className="text-brand transition hover:text-brand/75"
									>
										{release.name}
									</Link>
									)
								</li>
							)
						})}
					</ul>
				</section>
			)}

			<MarkedUmas releases={[...available, ...upcoming, ...tentative]} marked={marks.marked} oshiIds={oshiIds} now={now} />

			<div className="field-search w-full sm:w-72">
				<Search aria-hidden="true" />
				<input
					type="search"
					aria-label="Search umas"
					placeholder="Search umas..."
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					className="field max-md:h-10"
				/>
			</div>

			<section aria-labelledby="legend-races-upcoming" className="flex flex-col gap-3">
				<h2 id="legend-races-upcoming" className="section-heading">
					Coming to the daily races
				</h2>
				{shownUpcoming.length > 0 ? (
					shownUpcoming.map((release, index) => renderCard(release, false, index < OPEN_UPCOMING))
				) : (
					<EmptyBox>
						{search !== ""
							? "No upcoming batch has an uma by that name."
							: "No batches are scheduled yet. Check back after the next one is announced."}
					</EmptyBox>
				)}
			</section>

			{/* No empty line of its own: with nothing to list, or nothing a
			    search matches, the whole section steps aside. */}
			{shownTentative.length > 0 && (
				<section aria-labelledby="legend-races-tentative" className="flex flex-col gap-3">
					<div>
						<h2 id="legend-races-tentative" className="section-heading">
							No date yet
						</h2>
						<p className="text-sm text-gray-400">
							These batches are tentative. The date isn't known yet, and who is in them could
							change.
						</p>
					</div>
					{shownTentative.map((release) => renderCard(release, false))}
				</section>
			)}

			{available.length > 0 && (
				<section aria-labelledby="legend-races-available" className="flex flex-col gap-3">
					<h2 id="legend-races-available" className="section-heading">
						<button
							type="button"
							aria-expanded={availableOpen}
							onClick={() => setShowAvailable((open) => !open)}
							// While a search is running the list stays open, so the
							// toggle would do nothing visible; it waits until the box is clear.
							disabled={search !== ""}
							className="flex items-center gap-1.5 text-left transition hover:text-brand disabled:cursor-default disabled:hover:text-inherit"
						>
							<ChevronDown
								className={`h-4 w-4 shrink-0 transition-transform ${availableOpen ? "" : "-rotate-90"}`}
								aria-hidden="true"
							/>
							{/* The count follows the search, so it matches the cards
							    listed under it and not the total behind the filter. */}
							Already in the daily races ({shownAvailable.length})
						</button>
					</h2>
					{availableOpen &&
						(shownAvailable.length > 0 ? (
							shownAvailable.map((release) => renderCard(release, true))
						) : (
							<EmptyBox>No batch already out has an uma by that name.</EmptyBox>
						))}
				</section>
			)}

			{focusNeedsTailroom && <div aria-hidden="true" className={FOCUS_TAILROOM} />}

			<FloatingBackToTop onClick={scrollToTop} visible={isAwayFromTop} column="96rem" />
		</div>
	)
}
