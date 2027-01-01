import { useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Search } from "lucide-react"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useAccount } from "../../services/AuthContext"
import { AD_PLACES_CLASS } from "../../services/adPlaces"
import { useSiteContent } from "../../services/SiteContentContext"
import { FOCUS_TAILROOM, useFocusScroll } from "../../hooks/useFocusScroll"
import { useLanding } from "../../hooks/useLanding"
import { useBackToTop } from "../../hooks/useBackToTop"
import { useBelowTablet } from "../../hooks/useNarrowScreen"
import { useNow } from "../../hooks/useNow"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useStarPieces } from "../../hooks/useStarPieces"
import { FloatingBackToTop } from "../BackToTop"
import { EmptyBox } from "../EmptyBox"
import { formatDate } from "../../utils/dateFormat"
import {
	LEGEND_RACES_RELEASE_PARAM,
	arrivalCountdown,
	legendRacesReleaseHref,
	parseReleaseFocus,
	raceBatches,
	type RaceBatch,
} from "../../utils/dailyLegendRaces"
import { nameMatches } from "../../utils/searchText"
import { nicknamesOf, outfitCharacter } from "../../utils/characterNicknames"
import { BatchRows } from "./BatchRows"
import { MarkedCards } from "./MarkedCards"
import { MarkedChart } from "./MarkedChart"
import { PageName } from "./PageName"
import { ShareLegendRaces } from "./ShareLegendRaces"
import { EstimatedKey, Face } from "./parts"
import { useMaxCode } from "../../motion/play"

const loadPiecesReady = () => import("../../motion/max/StarPiecesReady")

/** The heading while the page's admin row has not loaded. Mirrors the seed's title. */
const FALLBACK_TITLE = "Daily Legend Races"

type Show = "all" | "out" | "coming" | "marked"
const SHOWS: [Show, string][] = [["all", "All"], ["out", "Out now"], ["coming", "Coming"], ["marked", "Marked"]]

/**
 * The Legend Races tab (route: /app/legend-races): when each batch of umas
 * joins the Daily Legend Races, and when the ones the reader marked are ready.
 *
 * Top to bottom: the page's name with the admin-written text (the grind guidance)
 * behind its "?", a search, a filter and the picture to share; a line of the
 * supporter's own favorites; the marked umas on a line of time, with their Star
 * Pieces; and every batch, a row each with its stars in columns. Nothing is
 * folded: the whole schedule is the page.
 *
 * The time-limited Legend Race EVENTS are not here: they are bars on the
 * Timeline, under the banner running when each starts, with a filter of
 * their own (LegendRaceEventRow; the team, 2026-12).
 *
 * Everything an editor might change comes from the API: the batches and
 * their umas (`daily_legend_race_data`), the title and text (the
 * `daily-legend-races` site page, numbers included) and what a star costs
 * (`calculation_constants`). The rules live in utils/dailyLegendRaces.ts and
 * utils/starPieceQueue.ts.
 *
 * Inside the /app loading gate, so it is never prerendered and can read the
 * clock and the account freely. Its head tags come from AppRouteMeta.
 */
export const DailyLegendRaces = () => {
	const { dailyLegendRaceData, characterNicknames } = useCalculatorData()
	const page = useSiteContent().page("daily-legend-races")
	const title = page?.title ?? FALLBACK_TITLE
	const [searchParams] = useSearchParams()
	const [query, setQuery] = useState("")
	const [show, setShow] = useState<Show>("all")
	const [now, refreshNow] = useNow()
	// The tiles' rainbow frame: every outfit of each covered favorite, the set every page frames.
	const oshiIds = useOshiIds()
	const cards = useBelowTablet()

	const batches = useMemo(() => raceBatches(dailyLegendRaceData, now), [dailyLegendRaceData, now])
	const { lines, marked, toggle, actions } = useStarPieces(batches, now, refreshNow)

	// Search and filter narrow each batch, and hide one with nobody left. A batch
	// with no umas entered yet still shows without either: its date is news on its own.
	const search = query.trim().toLowerCase()
	const shown = useMemo(
		() => batches
			.filter((batch) => show === "all" || show === "marked" || (show === "out") === (batch.state === "out"))
			.map((batch) => ({
				...batch,
				umas: batch.umas.filter((uma) =>
					(show !== "marked" || marked.has(uma.id)) &&
					(search === "" || nameMatches(search, uma.name, ...nicknamesOf(outfitCharacter(uma.game_id), characterNicknames)))),
			}))
			.filter((batch) => batch.umas.length > 0 || (search === "" && show !== "marked")),
		[batches, show, search, marked, characterNicknames]
	)

	// A link to one batch (the note on a Timeline banner card, or a favorite's
	// line) names it in the URL.
	const focusId = parseReleaseFocus(searchParams.get(LEGEND_RACES_RELEASE_PARAM))
	const focusRef = useRef<HTMLElement | null>(null)
	const focusIndex = focusId === null ? -1 : shown.findIndex((batch) => batch.release.id === focusId)
	useFocusScroll(focusRef, focusIndex >= 0 ? focusId : null)
	useLanding(focusRef, focusIndex >= 0 ? focusId : null)
	// Room to scroll the last batch to the top; see FOCUS_TAILROOM.
	const focusNeedsTailroom = focusIndex >= 0 && focusIndex === shown.length - 1

	// On Max, the card for a marked uma who has all her Star Pieces. Not over the batch a link came for.
	const piecesReady = useMaxCode(loadPiecesReady)

	const { topRef, isAwayFromTop, scrollToTop } = useBackToTop()

	return (
		// Raptive finds this box by its exact class text and puts ads between its
		// children, so its look is set in App.css ("AD PLACES") and never here.
		<div className={AD_PLACES_CLASS.legendRaces} data-ad-places="legend-races">
			<header className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
				<div>
					{/* Scroll anchor for "back to top": zero height, so it costs no layout. */}
					<div ref={topRef} aria-hidden="true" />
					<PageName title={title} body={page?.body} />
				</div>
				<div className="field-search order-1 min-w-40 flex-1 max-sm:basis-[70%] sm:max-w-64">
					<Search aria-hidden="true" />
					<input
						type="search"
						aria-label="Search umas"
						placeholder="Search umas..."
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						className="field"
					/>
				</div>
				<div role="group" aria-label="Show" className="order-2 flex gap-1.5 max-sm:w-full">
					{SHOWS.filter(([key]) => key !== "marked" || toggle).map(([key, label]) => (
						<button key={key} type="button" className="chip" aria-pressed={show === key} onClick={() => setShow(key)}>{label}</button>
					))}
				</div>
				{/* One group, so where the line is full they go to the next one together. */}
				<div className="order-1 ml-auto flex items-center gap-4 sm:order-3">
					<EstimatedKey className="gap-1 text-xs max-sm:hidden" />
					{batches.length > 0 && <ShareLegendRaces title={title} batches={batches} lines={lines} oshiIds={oshiIds} actions={actions} />}
				</div>
			</header>

			<Favorites batches={batches} oshiIds={oshiIds} now={now} onFollow={() => { setQuery(""); setShow("all") }} />

			{lines.length > 0 && (cards
				? <MarkedCards lines={lines} oshiIds={oshiIds} now={now} actions={actions} />
				: <MarkedChart lines={lines} batches={batches} oshiIds={oshiIds} now={now} actions={actions} />)}

			{piecesReady && actions && focusId === null && <piecesReady.StarPiecesReady lines={lines} now={now} oshiIds={oshiIds} />}

			{shown.length > 0 ? (
				<BatchRows batches={shown} marked={marked} onMark={toggle} oshiIds={oshiIds} now={now} focusId={focusId} focusRef={focusRef} />
			) : (
				<EmptyBox>
					{search !== ""
						? "No uma by that name"
						: show === "marked"
							? "No umas marked"
							: "No batches are scheduled yet. Check back after the next one is announced."}
				</EmptyBox>
			)}

			{focusNeedsTailroom && <div aria-hidden="true" className={FOCUS_TAILROOM} />}

			<FloatingBackToTop onClick={scrollToTop} visible={isAwayFromTop} column="96rem" />
		</div>
	)
}

/**
 * The favorites a supporter's tier covers (the first `oshi_slots`, the same cut
 * the account picture uses), each with her day and a link to her batch. Draws
 * nothing for anyone else, or when none of them is in a batch.
 */
function Favorites({ batches, oshiIds, now, onFollow }: { batches: RaceBatch[]; oshiIds: ReadonlySet<number>; now: Date; onFollow: () => void }) {
	const { account } = useAccount()
	const found = (account ? account.oshis.slice(0, account.oshi_slots) : []).flatMap((oshi) =>
		batches.flatMap((batch) => batch.umas.filter((uma) => uma.id === oshi.id).map((uma) => ({ uma, batch })))
	)
	if (found.length === 0) return null
	return (
		<section aria-labelledby="legend-races-favorites" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
			<h2 id="legend-races-favorites" className="text-[0.8125rem] font-semibold text-gray-300">Your Favorites</h2>
			{found.map(({ uma, batch: { release, start, state } }) => (
				// The link is the batch's, so a search or a filter that hides it goes.
				<Link key={uma.id} to={legendRacesReleaseHref(release.id)} onClick={onFollow} className="flex items-center gap-2 text-gray-200 hover:text-brand">
					<Face uma={uma} oshiIds={oshiIds} className="mt-1 w-7 shrink-0" />
					<span>
						<b>{uma.name}</b>{" "}
						{state === "out" ? "Out now" : start ? `${formatDate(release.start_date)}, ${arrivalCountdown(start, now)}` : "No date yet"}
					</span>
				</Link>
			))}
		</section>
	)
}
