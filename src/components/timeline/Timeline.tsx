import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	BookOpen,
	ChevronLeft,
	ChevronRight,
	History,
	Infinity as InfinityIcon,
	RotateCcw,
	Rows2,
	Rows4,
	Search,
} from "lucide-react"
import { useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { OguriSpinner } from "../OguriSpinner"
import { useCalculatorData } from "../../services/CalculatorContext"
import { allRateUps, plannedBannerKey } from "../../utils/bannerHelpers"
import { useStageBanner } from "../../hooks/useStageBanner"
import type { BannerKey } from "../../utils/bannerHelpers"
import { motion } from "framer-motion"
import { RaceEventCard } from "./RaceEventCard"
import { BannerWindowCard } from "./BannerWindowCard"
import { CompactBannerCard } from "./CompactBannerCard"
import { CompactEventsCard, CompactMarkerCard, CompactRaceCard } from "./CompactEventCards"
import { RowCollapseContext } from "./rowCollapseContext"
import { EventMarkerCard, EventMarkerPairCard } from "./EventMarkerCard"
import { TimelineMonthHeading } from "./TimelineCard"
import { formatMonthName } from "../../utils/dateFormat"
import { BackToTopButton, FloatingBackToTop } from "../BackToTop"
import { EmptyBox } from "../EmptyBox"
import {
	MARKER_ORDER,
	bannerWindowHasFreePulls,
	bannerWindowHasRecommended,
	buildMarkerRows,
	buildTimelineMarkers,
	controlButtonClass,
	groupTimelineEvents,
	markerRowMatchesKind,
	markerRowMatchesSearch,
	pageIndicatorClass,
	paginationButtonClass,
	rowMatchesFocus,
	runningPlaces,
	spliceMarkerRows,
	timelineRowKey,
	timelineRowStart,
	timelineRowStartDate,
} from "./timelineShared"
import type { BannerWindowGroup, TimelineFocusProps } from "./timelineShared"
import {
	DEFAULT_FILTER,
	eventRowsWithoutBanners,
	filterEvents,
	filterOptions,
	isFilterChanged,
	legendRaceEventMatchesSearch,
	offeredFilter,
	readStoredFilter,
	showsCategory,
	showsLegendRaces,
	showsMarker,
	showsRace,
	showsWindow,
	storeFilter,
	tickState,
	type TimelineFilter,
} from "./timelineFilter"
import { TimelineFilterMenu } from "./TimelineFilterMenu"
import { EventStripCard } from "./EventStripCard"
import { FOCUS_TAILROOM, useFocusScroll } from "../../hooks/useFocusScroll"
import { useBackToTop } from "../../hooks/useBackToTop"
import { TIMELINE_FOCUS_PARAM, parseTimelineFocus } from "../../utils/timelineFocus"
import type { TimelineRowFocus } from "../../utils/timelineFocus"
import { refForRaceEvent } from "../../utils/pvpEvent"
import { legendRacesByBanner } from "../../utils/dailyLegendRaces"
import { storyEventMatchesSearch, storyEventsByBanner } from "../../utils/storyEvents"
import { isRaceEvent } from "../../types"
import { paidKindsIn } from "../../utils/paidBanner"
import type {
	BannerCategory,
	BannerStepUpSummary,
	BannerUma,
	BannerSupport,
	LegendRaceEvent,
	RaceEvent,
	TimelineEvent,
} from "../../types"
import { nameMatches } from "../../utils/searchText"
import { useAdminTools, type AdminTool } from "../admin/adminTools"
import { useAdminTimelineEvents } from "../../services/adminTimelineEvents"
import { openAdminEditor, openAdminTool } from "../admin/adminSelection"
import { nicknamesOf, outfitCharacter, type CharacterNicknameMap } from "../../utils/characterNicknames"

/** Cards on a page of the paged view. */
const PAGE_SIZE = 10
/**
 * The same in the compact view. About as many rows as ten full cards are
 * screens: ten rows fit on one, so a page of ten would be all clicking.
 */
const COMPACT_PAGE_SIZE = 30

/**
 * The admin bar's tools on the Timeline (notes/admin-mode-plan.md, PR 5):
 * an add for every record kind the Timeline draws, and Confirm dates. Only
 * registered while Admin view is on (useAdminTools); the window hides an add
 * this account may not make. A window with its banners is ONE add: the
 * window's form takes its uma and support banners as rows, saved together.
 */
const TIMELINE_TOOLS: readonly AdminTool[] = [
	{ id: "add-window", label: "Add a banner window", adds: "bannertimeline", run: () => openAdminEditor("bannertimeline") },
	{ id: "game-files", label: "Add a banner from the game files", adds: "bannertimeline", run: () => openAdminTool("game-files") },
	{ id: "confirm-dates", label: "Confirm global dates", run: () => openAdminTool("confirm-dates") },
	{ id: "add-step-up", label: "Add a step-up", adds: "bannerstepup", run: () => openAdminEditor("bannerstepup") },
	{ id: "add-cm", label: "Add a Champions Meeting", adds: "championsmeeting", run: () => openAdminEditor("championsmeeting") },
	{ id: "add-loh", label: "Add a League of Heroes", adds: "leagueofheroes", run: () => openAdminEditor("leagueofheroes") },
	{ id: "add-free-card", label: "Add an event", adds: "storyevent", run: () => openAdminEditor("storyevent") },
	{ id: "add-campaign", label: "Add a campaign", adds: "anniversaryevent", run: () => openAdminEditor("anniversaryevent") },
	{ id: "add-scenario", label: "Add a scenario", adds: "scenario", run: () => openAdminEditor("scenario") },
	{ id: "add-legend-race", label: "Add a legend race batch", adds: "dailylegendracerelease", run: () => openAdminEditor("dailylegendracerelease") },
]

/**
 * How the list is chunked.
 *
 * The page size slices the paged view. A scroll append reveals the same number
 * of cards, so the two modes feel equivalent, and it is small because a banner
 * card carries up to five images. `INFINITE_ROOT_MARGIN` starts the next append while the sentinel is
 * still that far below the fold, so the list has usually grown before the user
 * reaches the bottom.
 */
/** Cards per entrance stagger: a full view's page. */
const TIMELINE_STAGGER_BATCH = PAGE_SIZE
const INFINITE_ROOT_MARGIN = "800px"

/*
 * EXTRA ROWS BELOW A DEEP LINK'S TARGET, past the chunk it sits in: one more
 * chunk (`pageSize`, where the reveal count is worked out).
 *
 * Without them the target lands in the LAST revealed chunk, so between 0 and 9
 * rows follow it — and at 0 the scroller has nothing left to scroll, so
 * `block: "start"` cannot lift the card to the top and it strands mid-screen.
 * It looked like an intermittent bug because it depended entirely on where the
 * target fell inside its chunk: measured against live data, Project L'Arc (row
 * 44, five rows below it) landed correctly while Grand Masters (row 19, the
 * last of its chunk) did not.
 *
 * A whole chunk of tailroom is ~6000px against a ~900px viewport (~3000px of
 * compact rows, which is why their chunk is larger), so this is not a
 * close-run margin. Targets within one chunk of the END of the list have
 * no rows left to reveal and are covered by FOCUS_TAILROOM instead.
 */

/**
 * Infinite scroll needs an IntersectionObserver to advance. Where there isn't
 * one (jsdom under test, pre-2019 browsers) the list renders unwindowed instead
 * — slower on a long list, but every event stays reachable, which is the whole
 * point of the mode.
 */
const SUPPORTS_INTERSECTION_OBSERVER = typeof IntersectionObserver !== "undefined"

/** The user's chosen list style. Infinite is the default; paged is opt-in. */
type TimelineViewMode = "infinite" | "paged"

const VIEW_MODE_STORAGE_KEY = "uma-planner-timeline-view"
const DEFAULT_VIEW_MODE: TimelineViewMode = "infinite"

// Read/write are wrapped because localStorage throws outright (not returns null)
// in some privacy modes. A blocked store should cost the user their saved
// preference, not the whole Timeline route.
function readStoredViewMode(): TimelineViewMode {
	try {
		return localStorage.getItem(VIEW_MODE_STORAGE_KEY) === "paged" ? "paged" : DEFAULT_VIEW_MODE
	} catch {
		return DEFAULT_VIEW_MODE
	}
}

function storeViewMode(mode: TimelineViewMode): void {
	try {
		localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
	} catch {
		// Preference simply won't persist across reloads.
	}
}

/**
 * The compact view: a row per card, off until asked for. Kept on the device
 * like the list style above, and read the same way: the Timeline sits behind
 * the /app loading gate, so its first render is always in a browser.
 */
const COMPACT_STORAGE_KEY = "uma-planner-timeline-compact"

function readStoredCompact(): boolean {
	try {
		return localStorage.getItem(COMPACT_STORAGE_KEY) === "on"
	} catch {
		return false
	}
}

function storeCompact(compact: boolean): void {
	try {
		localStorage.setItem(COMPACT_STORAGE_KEY, compact ? "on" : "off")
	} catch {
		// Preference simply won't persist across reloads.
	}
}

/**
 * The paged view's current page, persisted so it survives an unmount.
 *
 * This route unmounts whenever the user switches to the calculator, which
 * throws away every piece of local state — so without this, coming back always
 * landed on page 1 no matter how far they'd paged in.
 *
 * `sessionStorage`, not `localStorage`: a page index is "where I am right now",
 * not a preference like the view mode. It's meaningful for the length of a
 * visit, but restoring page 12 in a browser opened a week later would point at
 * completely different events, since the timeline is date-filtered.
 */
const PAGE_STORAGE_KEY = "uma-planner-timeline-page"

function readStoredPage(): number {
	try {
		const stored = Number(sessionStorage.getItem(PAGE_STORAGE_KEY))
		// Anything absent, non-numeric, or out of range falls back to page 1.
		// The upper bound can't be checked here — the event list hasn't loaded
		// yet at mount — so the render clamps against totalPages instead.
		return Number.isInteger(stored) && stored > 0 ? stored : 1
	} catch {
		return 1
	}
}

function storePage(page: number): void {
	try {
		sessionStorage.setItem(PAGE_STORAGE_KEY, String(page))
	} catch {
		// Position simply won't survive leaving the route.
	}
}
// The "Showing 10 of 195" count: a caption under the search below lg, the
// band's centre pill (pageIndicatorClass's look) from lg. Written out rather
// than derived from pageIndicatorClass, because every one of its utilities
// needs an `lg:` prefix here and Tailwind only finds complete class strings.
const countClass =
	"order-last text-xs text-gray-400 lg:order-none lg:inline-flex lg:min-h-9 lg:items-center lg:justify-center lg:rounded-md lg:border lg:border-gray-700 lg:bg-gray-950/50 lg:px-4 lg:py-1.5 lg:text-sm lg:font-semibold lg:text-gray-200 lg:shadow-inner"

type PaginationControlsProps = {
	currentPage: number
	totalPages: number
	onPrevious: () => void
	onNext: () => void
}

function PaginationControls({
	currentPage,
	totalPages,
	onPrevious,
	onNext,
}: PaginationControlsProps) {
	return (
		<div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
			<button
				type="button"
				className={`tl-control ${paginationButtonClass}`}
				disabled={currentPage === 1}
				onClick={onPrevious}
			>
				<ChevronLeft className="h-4 w-4" />
				Previous
			</button>
			<span className={`tl-readout ${pageIndicatorClass}`}>
				Page <span className="mx-1 text-brand">{currentPage}</span> of {totalPages}
			</span>
			<button
				type="button"
				className={`tl-control ${paginationButtonClass}`}
				disabled={currentPage === totalPages}
				onClick={onNext}
			>
				Next
				<ChevronRight className="h-4 w-4" />
			</button>
		</div>
	)
}

function eventMatchesSearch(event: TimelineEvent, query: string, nicknames?: CharacterNicknameMap): boolean {
	if (isRaceEvent(event)) return nameMatches(query, event.name, event.track)
	const bannerEvent = event
	if (nameMatches(query, bannerEvent.name)) return true
	for (const banner of bannerEvent.banner_umas) {
		for (const uma of banner.umas) {
			if (nameMatches(query, uma.name, ...nicknamesOf(outfitCharacter(uma.game_id), nicknames))) return true
		}
	}
	// Every rate-up: a search for an SR finds the banner that lists it.
	for (const banner of bannerEvent.banner_supports) {
		for (const card of allRateUps(banner)) {
			if (nameMatches(query, card.name, ...nicknamesOf(card.character_id, nicknames))) return true
		}
	}
	return false
}

/**
 * A landing leaves the end of the row before it in shot (FOCUS_SCROLL_MARGIN).
 * Less than this showing is that, and not the row the reader is on: counting it
 * would walk them a row back every time they switched the view and returned.
 */
const LANDING_PEEK_PX = 48

export const Timeline = () => {
	const {
		organizedTimelineData,
		userPlannedBannerData,
		umaBannerData,
		supportBannerData,
		stagedBanners,
		scenarioData,
		anniversaryEventData,
		dailyLegendRaceData,
		storyEventData,
		optionalStoryEventData,
		legendRaceEventData,
		characterNicknames,
	} = useCalculatorData()
	useAdminTools("timeline", TIMELINE_TOOLS)
	const { stage: stageBanner } = useStageBanner()
	const [searchParams, setSearchParams] = useSearchParams()
	/**
	 * Which half of the calendar to show, as an OVERRIDE rather than the value.
	 *
	 * A deep link routinely points at something that has already happened — the
	 * scenario band above your third planned banner launched two years ago — and
	 * the past/future split would otherwise hide the very card the link exists to
	 * reach. Storing the user's choice as `null` until they make one lets the
	 * focus target decide the default (see `showPast` below) without an effect
	 * writing state after the first paint, which would flash the wrong half of
	 * the timeline and is what `react-hooks/set-state-in-effect` warns about.
	 */
	const [showPastOverride, setShowPastOverride] = useState<boolean | null>(null)
	const [searchQuery, setSearchQuery] = useState("")
	// Kept for the tab like the paged position (see readStoredFilter). The search
	// box and the past/future toggle stay unpersisted: they're a question you're
	// asking right now. The filter is the one people come back to.
	//
	// Read through `filter` below, never directly: the stored value may name
	// something the data no longer offers.
	const [storedFilter, setStoredFilter] = useState<TimelineFilter>(readStoredFilter)
	const [currentPage, setCurrentPage] = useState(readStoredPage)
	const [viewMode, setViewMode] = useState<TimelineViewMode>(readStoredViewMode)
	const [compact, setCompact] = useState(readStoredCompact)
	/**
	 * Which compact rows the reader opened (true) or folded (false), by row key.
	 * A row not in here is folded, unless a deep link names it (`isRowOpen`).
	 */
	const [rowChoices, setRowChoices] = useState<Readonly<Record<string, boolean>>>({})
	const pageSize = compact ? COMPACT_PAGE_SIZE : PAGE_SIZE
	const [visibleCount, setVisibleCount] = useState(0)
	const sentinelRef = useRef<HTMLDivElement | null>(null)
	// One ref for whichever card the list is anchored on — see TimelineFocusProps.
	const focusCardRef = useRef<HTMLDivElement | null>(null)
	// The card list and the controls band, both measured when the reader clears
	// the search box: the first to find which row they are looking at, the second
	// because it is sticky and covers the top of the scrollport, so "the topmost
	// row" means the topmost row BELOW it. See measureAnchorRow.
	const listRef = useRef<HTMLDivElement | null>(null)
	const controlsRef = useRef<HTMLDivElement | null>(null)

	/**
	 * The row the list is held on after the search box is cleared.
	 *
	 * Clearing a search does not widen the list, it REPLACES it — eight rows
	 * become two hundred and fifty — so there is no scroll offset worth
	 * preserving: pixel 4200 of the filtered list and pixel 4200 of the full one
	 * are unrelated places. The thing that survives the change is a row identity,
	 * and everything else is derived from where that row lands in the new list.
	 *
	 * Held as a `timelineRowKey` rather than a `TimelineFocus` for two reasons.
	 * A key exists for all three row kinds, where a focus cannot name a race event
	 * at all (see rowMatchesFocus) — and a search matches race events, so one is
	 * routinely on screen when the box is cleared. And it stays out of the URL,
	 * which keeps the deep-link contract in utils/timelineFocus.ts to the one job
	 * it was written for.
	 */
	const [anchorRowKey, setAnchorRowKey] = useState<string | null>(null)
	// Counts the holds. Several boxes ticked in a row usually hold the SAME row at
	// the same place in the list while the cards above it grow, and the scroll
	// hook only runs again when its key changes.
	const [anchorRun, setAnchorRun] = useState(0)
	// Where on screen that row sat at the moment of clearing, so it can be put
	// back there rather than jumped to the top. A ref, not state: it is read once
	// during the scroll and must never itself cause a render.
	const anchorOffsetRef = useRef<number | null>(null)

	// Back to top. Measured off an anchor node rather than window.scrollY,
	// which is always 0 on the desktop shell — see hooks/useBackToTop.
	const { topRef, isAwayFromTop, scrollToTop } = useBackToTop()

	// Built once per mount rather than per render. Every event is compared
	// against it, and a fresh Date each render would invalidate the memo below
	// on every single pass — defeating the point of memoizing at all.
	const today = useMemo(() => new Date(), [])

	// The card this visit is aimed at, if the calculator sent us here. Memoized
	// on the raw string so the parsed object is referentially stable — it feeds
	// the dependency lists below, and a fresh object each render would defeat
	// every one of them.
	const focusParam = searchParams.get(TIMELINE_FOCUS_PARAM)
	const linkFocus = useMemo(() => parseTimelineFocus(focusParam), [focusParam])
	// Story events by the banner they run with (below) and this both read it.
	// In Admin view the events players don't see join the list, each marked
	// and with its switch (notes/carat-data-sheet-plan.md, PR 8). Null for a
	// player: the admin chunk fills it.
	const adminEvents = useAdminTimelineEvents()
	/**
	 * The ROW the link is aimed at. A Legend Race event has no row of its own:
	 * its bars sit beneath the banner card running when it starts, so a link to
	 * one (?focus=legend-624) becomes a focus on that banner here. Everything that finds a row (past or future,
	 * the reveal window, the page) then works as it does for a banner link, and
	 * `focusedLegendEvent` tells the card which of its bars to land on.
	 *
	 * Null for an event the Timeline doesn't draw: no banner was running at its
	 * start, or an editor hid it (Admin view still draws it, so it resolves there).
	 */
	const focus = useMemo<TimelineRowFocus | null>(() => {
		if (linkFocus === null) return null
		if (linkFocus.kind !== "legend") return { kind: linkFocus.kind, id: linkFocus.id }
		const event = (legendRaceEventData ?? []).find((candidate) => candidate.id === linkFocus.id)
		if (!event || event.banner_timeline == null) return null
		if (event.on_timeline === false && !adminEvents) return null
		return { kind: "banner", id: event.banner_timeline }
	}, [linkFocus, legendRaceEventData, adminEvents])
	const focusedLegendEvent = focus !== null && linkFocus?.kind === "legend" ? linkFocus.id : null

	/**
	 * Whether the focus target is behind us — null when there is no focus, or
	 * when the data naming it hasn't loaded yet.
	 *
	 * Answered from the RAW data rather than from `timelineRows`, because the
	 * rows are already filtered by the very value this decides. The rules match
	 * the ones the row list applies: a banner is past once it has ENDED, while a
	 * marker is past once it has STARTED (a scenario has no end — it stays
	 * playable — so its launch instant is the only thing to classify it on).
	 */
	const focusIsPast = useMemo(() => {
		if (!focus) return null
		if (focus.kind === "cm" || focus.kind === "loh") {
			// Past once it has ENDED, like a banner.
			const event = organizedTimelineData.find(
				(candidate) =>
					isRaceEvent(candidate) &&
					refForRaceEvent(candidate).kind === focus.kind &&
					candidate.id === focus.id
			)
			return event ? new Date(event.end_date) < today : null
		}
		if (focus.kind === "banner") {
			// Guarded on isRaceEvent so a Champions Meeting sharing the id can't
			// answer for a banner: ids are unique per model, not across them.
			const event = organizedTimelineData.find(
				(candidate) => !isRaceEvent(candidate) && candidate.id === focus.id
			)
			return event ? new Date(event.end_date) < today : null
		}
		if (focus.kind === "scenario") {
			const scenario = scenarioData.find((candidate) => candidate.id === focus.id)
			return scenario?.start_date ? new Date(scenario.start_date) < today : null
		}
		const event = anniversaryEventData.find((candidate) => candidate.id === focus.id)
		// main_start_date ?? start_date — where the campaign actually lands, the
		// same instant buildTimelineMarkers sorts its card on.
		const startDate = event ? event.main_start_date ?? event.start_date : null
		return startDate ? new Date(startDate) < today : null
	}, [focus, organizedTimelineData, scenarioData, anniversaryEventData, today])

	// The user's choice wins; failing that a deep link picks the half its target
	// lives in; failing that, the future.
	const showPast = showPastOverride ?? focusIsPast ?? false

	// Keys of banners already on the planner sheet — used for duplicate checks and button state.
	// Keyed by type+id, never by bare id: uma and support banners have independent
	// primary keys, so a bare id would make an uma banner block its same-date
	// support counterpart (see plannedBannerKey).
	const plannedBannerKeys = new Set(
		userPlannedBannerData
			.map(plannedBannerKey)
			.filter((key): key is BannerKey => key !== null)
	)

	// Daily legend race batches by the banner they arrive with. Each shows as a
	// note on that banner's card rather than as a card of its own.
	const legendRacesForBanner = useMemo(
		() => legendRacesByBanner(dailyLegendRaceData),
		[dailyLegendRaceData]
	)

	// The events drawn as rows beneath their banner's card. Defaulted for test
	// fixtures and older payloads. In Admin view the hidden ones join them
	// (`adminEvents`, above).
	// Admin view's list holds the optional events too, so there it stands in for
	// them and every kind starts ticked.
	const shownEvents = useMemo(() => [...(storyEventData ?? []), ...(adminEvents?.hidden ?? [])], [storyEventData, adminEvents])
	const optionalEvents = useMemo(() => (adminEvents ? [] : optionalStoryEventData ?? []), [optionalStoryEventData, adminEvents])

	// Limited-time Legend Race events, each under the banner running when it
	// starts, one row each (the API places them). An editor's Hide takes one off
	// for players; Admin view keeps it, with its switch off, as it does a story event.
	const legendRaceEventsOnTimeline = useMemo(
		() =>
			(legendRaceEventData ?? []).filter(
				(event): event is LegendRaceEvent & { banner_timeline: number } =>
					event.banner_timeline != null && (event.on_timeline !== false || adminEvents !== null)
			),
		[legendRaceEventData, adminEvents]
	)

	// Banners nested inside BannerTimelineForViewing have banner_timeline omitted by the API serializer.
	// We look up the full object from umaBannerData/supportBannerData (which always include it)
	// so the staged banner in CaratCalculator is structurally complete.
	const handleAddBanner = (banner: BannerUma | BannerSupport, type: "Uma" | "Support"): void => {
		const fullBanner = type === "Uma"
			? umaBannerData.find((b) => b.id === banner.id)
			: supportBannerData.find((b) => b.id === banner.id)

		if (!fullBanner) {
			toast.error("Could not find banner data. Try refreshing the page.")
			return
		}

		// The one staging path (hooks/useStageBanner), shared with Community
		// plans' "Add to my plan".
		stageBanner(
			type === "Uma"
				? { number_of_pulls: 0, reserved_copies: 0, banner_uma: fullBanner as BannerUma, initialBannerType: "Uma" }
				: { number_of_pulls: 0, reserved_copies: 0, banner_support: fullBanner as BannerSupport, initialBannerType: "Support" },
			fullBanner.name
		)
	}

	// What the filter offers: only kinds the data can draw something for, so no
	// box can only ever answer "No events found."
	const { options, showOnly } = useMemo(() => {
		const categories = new Set<BannerCategory>()
		const races = new Set<RaceEvent["event_type"]>()
		let hasRecommended = false
		let hasFreePulls = false
		const paid: BannerStepUpSummary[] = []
		for (const event of organizedTimelineData) {
			if (isRaceEvent(event)) {
				races.add(event.event_type)
				continue
			}
			categories.add(event.banner_category)
			hasRecommended ||= bannerWindowHasRecommended(event)
			hasFreePulls ||= bannerWindowHasFreePulls(event)
			paid.push(...(event.banner_step_ups ?? []))
		}
		// Asked of buildTimelineMarkers rather than counted off scenarioData and
		// anniversaryEventData, because it is the authority on what earns a card:
		// it drops the undated and the `event_type: "campaign"` rows.
		const markers = new Set(buildTimelineMarkers(scenarioData, anniversaryEventData).map((marker) => marker.kind))
		return {
			options: filterOptions({
				categories, races, markers, shownEvents, optionalEvents, hasLegendRaces: legendRaceEventsOnTimeline.length > 0,
			}),
			showOnly: [
				...(hasRecommended ? (["recommended"] as const) : []),
				...(hasFreePulls ? (["free_pulls"] as const) : []),
				...paidKindsIn(paid),
			],
		}
	}, [organizedTimelineData, scenarioData, anniversaryEventData, shownEvents, optionalEvents, legendRaceEventsOnTimeline])

	// The filter actually applied (offeredFilter): only a value restored from
	// sessionStorage can name something the data no longer offers.
	const filter = useMemo(() => offeredFilter(storedFilter, options, showOnly), [storedFilter, options, showOnly])

	const storyEventsForBanner = useMemo(
		() => storyEventsByBanner(filterEvents(filter, shownEvents, optionalEvents)),
		[filter, shownEvents, optionalEvents]
	)
	const legendRaceEventsForBanner = useMemo(() => {
		const byBanner = new Map<number, LegendRaceEvent[]>()
		if (!showsLegendRaces(filter)) return byBanner
		for (const event of legendRaceEventsOnTimeline) {
			byBanner.set(event.banner_timeline, [...(byBanner.get(event.banner_timeline) ?? []), event])
		}
		return byBanner
	}, [filter, legendRaceEventsOnTimeline])

	// Memoized because infinite scroll re-renders this component on every append,
	// and re-scanning ~250 events (each search walking every featured uma and
	// support card) on each one is real work for no benefit.
	//
	// Grouping runs LAST, on the already-filtered list. Doing it first would let
	// a window straddle the past/future boundary and drag an ended banner into
	// the current view, and would make a search match pull in banners that don't
	// match. Everything downstream — paging, the reveal window, the counts —
	// therefore measures ROWS (cards on screen), not raw events.
	const timelineRows = useMemo(() => {
		const query = searchQuery.toLowerCase()

		// A scenario has no end date, so it can never be "over" the way a banner
		// is. The past/future split classifies it on its start instant instead:
		// once it has launched it belongs behind you in the calendar, even though
		// it is still playable. That is a deliberate reading of an endless event,
		// not an oversight.
		//
		// Rows are built (sorted and PAIRED) before any of these filters run, and
		// the filters judge a pair by either half. Filtering the markers first
		// would strip a pair's other half, so the same launch would be one row
		// with both boxes ticked and a different row, with a different key, with
		// Scenarios alone, and the key is what holds the reader's place when a
		// filter is lifted. See rowMarkers.
		const markerRows = () =>
			buildMarkerRows(buildTimelineMarkers(scenarioData, anniversaryEventData))
				.filter((row) =>
					showPast
						? timelineRowStart(row) < today.getTime()
						: timelineRowStart(row) >= today.getTime()
				)
				.filter((row) => query === "" || markerRowMatchesSearch(row, query))
				.filter((row) => MARKER_ORDER.some((kind) => showsMarker(filter, kind) && markerRowMatchesKind(row, kind)))

		const rows = groupTimelineEvents(
			organizedTimelineData
				.filter((event) =>
					showPast
						? new Date(event.end_date) < today
						: new Date(event.end_date) >= today
				)
				.filter(
					(event) =>
						searchQuery === "" ||
						eventMatchesSearch(event, searchQuery, characterNicknames) ||
						// A banner is also found by the story event running with it
						// and its free cards ("akebono" finds Sweet Memories Teatime).
						(!isRaceEvent(event) &&
							((storyEventsForBanner.get(event.id) ?? []).some((storyEvent) =>
								storyEventMatchesSearch(storyEvent, searchQuery, characterNicknames)
							) ||
								// With its banner's type off, a Legend Race event is a row
								// of its own and has to be found by itself.
								(!showsCategory(filter, event.banner_category) &&
									(legendRaceEventsForBanner.get(event.id) ?? []).some((legendEvent) =>
										legendRaceEventMatchesSearch(legendEvent, searchQuery)
									))))
				)
		)

		// Applied AFTER grouping: filtering the events first would drop the
		// ordinary banner that shares a revival's window, leaving a card that
		// misrepresents the week. showsWindow judges the whole card.
		const kept = rows.filter((row) =>
			row.kind === "banner_window" ? showsWindow(filter, row.group) : row.kind === "race" && showsRace(filter, row.event.event_type)
		)

		// "Show only" asks for banners: race events and markers are not banners,
		// and an event whose card was cut would answer a question nobody asked.
		if (filter.only.length > 0) return kept.filter((row) => row.kind === "banner_window")

		const eventRows = eventRowsWithoutBanners(
			rows.flatMap((row) => (row.kind === "banner_window" && !showsWindow(filter, row.group) ? [row.group] : [])),
			storyEventsForBanner,
			legendRaceEventsForBanner,
			searchQuery,
			characterNicknames
		)
		// Both merge in AFTER grouping, on the final row order: running earlier
		// would let one land inside a window that later folds together.
		return spliceMarkerRows(spliceMarkerRows(kept, eventRows), markerRows())
	}, [
		organizedTimelineData,
		scenarioData,
		anniversaryEventData,
		showPast,
		searchQuery,
		filter,
		today,
		storyEventsForBanner,
		legendRaceEventsForBanner,
		characterNicknames,
	])

	/**
	 * Where the row the list is anchored on ended up, once filtering, grouping and
	 * marker merging are all done — -1 when there is nothing to anchor to.
	 *
	 * TWO SOURCES, ONE INDEX. A deep link from the calculator names a target in
	 * the URL; clearing the search box names one in `anchorRowKey`. Everything
	 * downstream — the reveal window, the page, the tailroom, the scroll — only
	 * ever wanted "which row", so they are resolved to a single index here rather
	 * than each learning about both. The URL wins where both exist, though in
	 * practice they cannot: typing in the search box drops the deep link (see
	 * clearFocus), so by the time a search is cleared there is no focus left.
	 *
	 * -1 also covers an anchor the new list doesn't hold: clear a box after
	 * ticking one and the row may simply be gone. That degrades to the
	 * ordinary reset rather than needing a case of its own.
	 */
	const anchorRowIndex = useMemo(() => {
		if (focus) return timelineRows.findIndex((row) => rowMatchesFocus(row, focus))
		if (anchorRowKey !== null) {
			return timelineRows.findIndex((row) => timelineRowKey(row) === anchorRowKey)
		}
		return -1
	}, [focus, anchorRowKey, timelineRows])

	// Resolved back to a key so the render can ask "is this the anchor row?"
	// without comparing positions. visibleRows is a SLICE in paged mode, so its
	// indices don't line up with timelineRows' and an index comparison there would
	// hand the ref to the wrong card.
	const anchoredRowKey =
		anchorRowIndex >= 0 ? timelineRowKey(timelineRows[anchorRowIndex]) : null

	const totalPages = Math.max(1, Math.ceil(timelineRows.length / pageSize))

	/**
	 * Drop the `focus` parameter from the URL.
	 *
	 * Called from every control that moves or narrows the list. Once the reader
	 * pages, filters or searches, the deep link has been answered and holding on
	 * to it would fight them — the focus target overrides the current page below,
	 * so "Next" would appear to do nothing. Dropping it also retires the arrival
	 * ring at the moment the reader moves on.
	 *
	 * `replace` so the back button returns to the calculator rather than stepping
	 * through the reader's own filtering.
	 */
	const clearFocus = useCallback((): void => {
		// The local anchor goes with it, and goes FIRST — before the early return,
		// which only knows about the URL. An anchor left standing would override the
		// page below exactly the way a stale focus parameter would, so "Next" would
		// appear to do nothing.
		setAnchorRowKey(null)
		anchorOffsetRef.current = null
		if (!searchParams.has(TIMELINE_FOCUS_PARAM)) return
		const next = new URLSearchParams(searchParams)
		next.delete(TIMELINE_FOCUS_PARAM)
		setSearchParams(next, { replace: true })
	}, [searchParams, setSearchParams])

	// The only writer of the page, so every path that moves it — the buttons, the
	// filter resets — also persists it. Nothing sets `currentPage` directly.
	const goToPage = useCallback((page: number): void => {
		setCurrentPage(page)
		storePage(page)
		clearFocus()
	}, [clearFocus])

	// A restored page can outrun the list it's indexing: the events are fetched
	// after mount (so totalPages is 1 for the first render or two), and the user
	// may return with fewer matches than they left with. Clamping here — rather
	// than correcting the state from an effect — means the list and the "Page X
	// of Y" label are never briefly inconsistent, and the stored page is left
	// intact so a slow fetch doesn't permanently knock the reader back to 1.
	// A resolved focus target takes the page over until the reader moves — every
	// control that moves or narrows the list clears the parameter first (see
	// clearFocus), so this can't strand them on one page.
	const anchorPage =
		anchorRowIndex >= 0 ? Math.floor(anchorRowIndex / pageSize) + 1 : null
	const effectivePage = Math.min(anchorPage ?? currentPage, totalPages)

	/**
	 * How much of the infinite list is on screen: the revealed prefix, widened to
	 * cover the focus target.
	 *
	 * Derived rather than pushed into `visibleCount` from an effect, for the same
	 * reason `showPast` is: setting state in response to the data arriving
	 * commits the un-widened list first and then re-renders over it. Rounded up
	 * to a whole chunk so a jump lands on the same boundaries scrolling would,
	 * then extended by another so the target has something below it to scroll
	 * against — see the note above SUPPORTS_INTERSECTION_OBSERVER for why the
	 * landing was erratic without it.
	 */
	const shownCount = Math.max(visibleCount, pageSize)
	const revealCount =
		anchorRowIndex >= 0
			? Math.max(shownCount, (Math.ceil((anchorRowIndex + 1) / pageSize) + 1) * pageSize)
			: shownCount

	/**
	 * Whether the LIST ITSELF runs out below the target, leaving it nothing to
	 * scroll against however much is revealed.
	 *
	 * Measured against every row rather than the revealed window, so it is true
	 * only at the genuine end of the timeline — the one case revealing more
	 * cannot fix.
	 */
	const anchorNeedsTailroom =
		anchorRowIndex >= 0 &&
		timelineRows.length - (anchorRowIndex + 1) < pageSize

	// Paged mode windows by page; infinite mode reveals a prefix that only grows.
	// Without an IntersectionObserver there is nothing to drive the growth, so
	// that case skips windowing entirely rather than stranding the reader ten
	// cards in with no way to reach the rest.
	const visibleRows =
		viewMode === "paged"
			? timelineRows.slice((effectivePage - 1) * pageSize, effectivePage * pageSize)
			: SUPPORTS_INTERSECTION_OBSERVER
				? timelineRows.slice(0, revealCount)
				: timelineRows

	// The compact view's "Running now" block, by position in visibleRows, so a page
	// that starts inside it opens with the heading as it would with a month's.
	// Not on the past list: a campaign still open is there because it has begun,
	// and "running now" among past events would contradict the button above it.
	const running = compact && !showPast ? runningPlaces(visibleRows, today) : []

	const hasMoreToReveal =
		viewMode === "infinite" &&
		SUPPORTS_INTERSECTION_OBSERVER &&
		revealCount < timelineRows.length

	// Restarting both windows is the right response to any change in what the
	// list contains: page 7 of a now-two-page result renders empty, and a search
	// matching three events must not still claim to be showing sixty.
	//
	// Done in the handlers rather than an effect keyed on the filters. Resetting
	// from an effect means React commits the stale window first and immediately
	// re-renders over it — a visible flash of the wrong list, and what
	// `react-hooks/set-state-in-effect` warns about.
	// goToPage clears the focus parameter, so every caller of this drops the deep
	// link too — which is the intent: the reader has taken over.
	const resetListWindow = (): void => {
		goToPage(1)
		setVisibleCount(0)
	}

	/**
	 * Which row the reader is currently looking at, and where on screen it sits.
	 *
	 * Read straight off the DOM, and only at the moment the search box is cleared
	 * — the alternative, an IntersectionObserver tracking the topmost row
	 * continuously, would run on every scroll frame of a page that can hold 250
	 * image-heavy cards to produce a value wanted once per visit, if ever.
	 *
	 * Every rendered row carries its `timelineRowKey` as `data-row-key`, so a
	 * row is found by name. (It used to be found by position, child N of the
	 * list for row N, which a stray element in the list throws off by one.)
	 *
	 * "Topmost" is measured against the BOTTOM OF THE CONTROLS BAND, not the top of
	 * the viewport. That band is sticky at the app-shell breakpoint, so the first
	 * few hundred pixels of the scrollport are covered by it and a row measured as
	 * being at the top may be one the reader cannot see at all.
	 *
	 * A row is "the one being read" if any part of it is still below that line —
	 * hence `bottom`, not `top`. Someone halfway down a tall banner card is
	 * reading that card, not the one after it, and the offset returned is
	 * negative in that case so it can be put back exactly as scrolled rather than
	 * pulled down into view.
	 */
	const measureAnchorRow = (peek = 0): { key: string; offset: number; isCut: boolean } | null => {
		const list = listRef.current
		if (!list) return null

		// Where the list starts to show: under the controls, or on a phone, where
		// they scroll away, at the page's scroll padding, which clears the navbar
		// and the tabs. Not measured off those bars: the navbar's top row comes and
		// goes with the scroll direction, and the line would move with it.
		const floor = Math.max(
			controlsRef.current?.getBoundingClientRect().bottom ?? 0,
			Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
		)

		// Each row names itself (data-row-key). Counting the list's children
		// instead, child N for row N, held only while nothing else was ever put
		// in the list, and the ad script does put a container of its own in
		// there on some loads: every row after it was then read as its
		// neighbour, and the wrong card was held (seen 2026-11-24).
		for (const row of list.querySelectorAll<HTMLElement>(":scope > [data-row-key]")) {
			const rect = row.getBoundingClientRect()
			// jsdom reports every rect as zero, so nothing here ever matches under
			// test and the anchor stays null — which is the pre-existing behaviour.
			if (rect.bottom > floor + peek) {
				// Where its CARD is, not the row. A row that opens a month starts
				// with the heading, well above the card, and whether a row opens a
				// month can differ between the searched list and the full one. The
				// card's wrapper (tl-anchor) is what gets put back, so it is what
				// gets measured.
				const card = row.querySelector(".tl-anchor") ?? row
				const offset = card.getBoundingClientRect().top
				return { key: row.dataset.rowKey ?? "", offset, isCut: offset < floor }
			}
		}
		return null
	}

	/**
	 * Restart the list window, optionally holding the reader's place.
	 *
	 * Order matters here and is not incidental. `resetListWindow` clears the
	 * anchor along with the deep link (via clearFocus), so the captured row is
	 * re-applied AFTER it — set first, it would be thrown away by the very reset
	 * it exists to survive.
	 */
	const rebuildList = (anchor: { key: string; offset: number | null } | null): void => {
		resetListWindow()
		if (anchor) {
			setAnchorRowKey(anchor.key)
			setAnchorRun((run) => run + 1)
			anchorOffsetRef.current = anchor.offset
		}
	}

	/**
	 * NARROWING RESTARTS THE LIST; WIDENING KEEPS YOUR PLACE.
	 *
	 * The two controls below share one rule. Cutting the list down is a fresh
	 * question and belongs at the top of the answer — page 7 of a now-two-page
	 * result renders empty, which is what resetListWindow has always been for.
	 * Going back to the whole list is the opposite: the reader has found what they
	 * were looking for and now wants to see what surrounds it, so the row they are
	 * on is captured first and the full list is rebuilt around it.
	 *
	 * For the search box that is the change to an empty query. For the filter it
	 * is ticking a box (`widens`): boxes go one at a time, and each one ticked
	 * only adds to the list. A place the new list doesn't hold degrades on its
	 * own: the anchor doesn't resolve and the reset stands.
	 *
	 * An EVENT TYPE going off while the banner cards stay takes strips off cards
	 * and no card off the list, so that keeps the place too.
	 *
	 * Both measure before any state is set, while the DOM still holds the list the
	 * reader is actually looking at.
	 */
	const handleSearchChange = (value: string): void => {
		const anchor = searchQuery !== "" && value === "" ? measureAnchorRow() : null
		setSearchQuery(value)
		rebuildList(anchor)
	}

	const handleFilterChange = (next: TimelineFilter, widens: boolean): void => {
		const keepsRows =
			next.only === filter.only &&
			options.every((option) => option.group === "event" || tickState(option, next) === tickState(option, filter))
		const anchor = widens || keepsRows ? measureAnchorRow() : null
		setStoredFilter(next)
		storeFilter(next)
		rebuildList(anchor)
	}

	/**
	 * "Reset filters": the search box and the filter back to the whole list in
	 * one go, like the Encyclopedia's button (the team, 2026-11-25). Shown only
	 * while either is set, read from the applied `filter` so a stored one the
	 * data no longer offers doesn't show a button that does nothing.
	 *
	 * Both controls going back to their un-narrowed values is a widening, so it
	 * keeps the reader's place exactly as clearing either one on its own does:
	 * the row being read is measured FIRST, while the DOM still holds the
	 * narrowed list, and handed to rebuildList, which re-applies it after its
	 * reset (see the note on rebuildList for why that order matters).
	 */
	const filtersActive = searchQuery !== "" || isFilterChanged(filter)
	const resetFilters = (): void => {
		const anchor = measureAnchorRow()
		setSearchQuery("")
		setStoredFilter(DEFAULT_FILTER)
		storeFilter(DEFAULT_FILTER)
		rebuildList(anchor)
	}

	const changeViewMode = (mode: TimelineViewMode): void => {
		setViewMode(mode)
		storeViewMode(mode)
		// Land at the top rather than mid-window, whose beginning the reader
		// would have no way to scroll back to.
		resetListWindow()
	}

	/**
	 * The compact view and back. Every row is still in the list, at another
	 * height, so this keeps the reader's place as widening a filter does. A card
	 * they were partway down lands as a link would: held at its old offset, a
	 * row a tenth of its height would be off the top of the screen. The rows they
	 * opened fold again: a fresh look starts from the whole calendar.
	 */
	const changeCompact = (next: boolean): void => {
		const anchor = measureAnchorRow(LANDING_PEEK_PX)
		setCompact(next)
		storeCompact(next)
		setRowChoices({})
		rebuildList(anchor && { key: anchor.key, offset: anchor.isCut ? null : anchor.offset })
	}

	/**
	 * Is this row its full card? Always in the full view. In the compact one, a
	 * row the reader opened, or the one a deep link names: the link promised that
	 * card, and a Legend Race event's bars (`focusedLegendEvent`) exist nowhere
	 * else to land on.
	 */
	const isRowOpen = (rowKey: string, isLinked: boolean): boolean => !compact || (rowChoices[rowKey] ?? isLinked)

	// The button that opened or folded a row goes with the row it was on, and the
	// focus would fall back to the top of the page. It moves to the one that took
	// its place instead.
	const toggledRowRef = useRef<string | null>(null)
	const setRowOpen = (rowKey: string, open: boolean): void => {
		toggledRowRef.current = rowKey
		setRowChoices((choices) => ({ ...choices, [rowKey]: open }))
	}
	useEffect(() => {
		const rowKey = toggledRowRef.current
		toggledRowRef.current = null
		if (rowKey === null) return
		const rows = [...(listRef.current?.querySelectorAll<HTMLElement>(":scope > [data-row-key]") ?? [])]
		rows
			.find((row) => row.dataset.rowKey === rowKey)
			?.querySelector<HTMLElement>("[data-row-toggle]")
			?.focus({ preventScroll: true })
	}, [rowChoices])

	// Measured from `revealCount`, not from the raw state: after a focus jump the
	// state still says 10 while 90 rows are on screen, and `count + 10` would
	// append nothing visible for eight scrolls running.
	const revealMore = useCallback(() => {
		setVisibleCount((count) => Math.max(count, revealCount) + pageSize)
	}, [revealCount, pageSize])

	// Reveal the next chunk as the sentinel approaches the viewport.
	//
	// `visibleCount` is in the dependency list on purpose. An IntersectionObserver
	// fires only when intersection *changes*, so an observer left attached across
	// an append would go quiet while the sentinel was still on screen and the list
	// would stall one chunk in — the usual failure on tall viewports, where one
	// chunk doesn't fill the fold. Tearing the observer down and rebuilding it
	// each append forces a fresh evaluation, so appends keep coming until the
	// sentinel is genuinely pushed out of range.
	useEffect(() => {
		if (!hasMoreToReveal) return

		const sentinel = sentinelRef.current
		if (!sentinel) return

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) revealMore()
			},
			{ rootMargin: INFINITE_ROOT_MARGIN }
		)
		observer.observe(sentinel)
		return () => observer.disconnect()
	}, [hasMoreToReveal, revealCount, revealMore])

	// Bring the focus target into view once it is rendered, and hold it there
	// while the page settles — see hooks/useFocusScroll, shared with the
	// Selectors page's campaign deep link.
	//
	// Composite key: `focusParam` alone would not re-run when the row index
	// moves from -1 to a real position as the data arrives, and that is the
	// commit which first puts the card in the DOM.
	// The key names the SOURCE as well as the position — `focusParam` alone would
	// be null for a search-clear anchor, so two consecutive clears landing on
	// different rows at the same index would not re-run.
	useFocusScroll(
		focusCardRef,
		anchorRowIndex >= 0 ? `${focusParam ?? `${anchorRowKey}~${anchorRun}`}#${anchorRowIndex}` : null,
		anchorOffsetRef
	)

	return (
		<div className="w-full pb-6">
			{/* Scroll anchor for "back to top" — zero-height, so it costs no layout.
			    First child, above the controls band, so returning to it returns to the
			    top of the PAGE rather than to the top of the list. */}
			<div ref={topRef} aria-hidden="true" />
			{/* Pinned only at app-shell: that is both where there is vertical room for
			    a three-column band and where `sticky` has a scroller to resolve
			    against. Below that breakpoint the shell is only min-h-dvh, the document
			    scrolls, and this band sits inside a div that is not a scrollport —
			    sticky there would simply never engage.

			    Opaque at that breakpoint too. The resting bg-gray-950/40 reads as a
			    darker band against the page, but 60% of a banner card would show
			    through it once cards start passing underneath. The two colors are
			    within a few percent of each other on every theme, so nothing visibly
			    changes at rest. z-30 sits above the cards, below FloatingBackToTop.

			    It pins UNDER the Timeline screen's bar (Timeline, Legend Races;
			    components/ScreenHeader.tsx), which pins at this scroller's top, so
			    its `top` is that bar's height (--screen-tabs-h, index.css). At
			    top-0 the two would stack on the same line and this one, later in
			    the page, would cover the tabs. */}
			<div
				ref={controlsRef}
				className="tl-bar border-y border-gray-700/60 bg-gray-950/40 shadow-[0_8px_24px_rgba(0,0,0,0.22)] app-shell:sticky app-shell:top-(--screen-tabs-h) app-shell:z-30 app-shell:bg-gray-950"
			>
				{/* Below lg (phones AND tablets), two compact rows and a caption:
				    the two toggles side by side, then the filter beside the search,
				    then the count under them (design polish items 21 and 21a). It was
				    five stacked full-width controls on a phone, about 290px before the
				    first card, and from md the three-column band squeezed into 820px,
				    where "Show past events" wrapped onto two lines. The band now waits
				    for lg, where its three columns have room.

				    From sm its ends stand on the cards' edges (--tl-gutter and
				    --tl-column, timeline.css). */}
				<div className="mx-auto grid w-full max-w-(--tl-column) grid-cols-1 items-stretch gap-2 px-3 py-3 sm:px-(--tl-gutter) lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-3">
					<div className="grid w-full grid-cols-2 gap-2 justify-self-start sm:flex sm:flex-wrap lg:w-auto">
						{/* Desktop only — on a phone this band scrolls away, so the floating
						    button at the foot of the component is the only arrow there. On
						    desktop the floating one shows too; this is the in-band companion.
						    Hidden through a wrapper because controlButtonClass already sets
						    inline-flex, and two display utilities on one element resolve by
						    stylesheet order rather than class order; `contents` keeps the
						    button itself a direct flex child of this row. */}
						<span className="hidden app-shell:contents">
							<BackToTopButton
								onClick={scrollToTop}
								disabled={!isAwayFromTop}
								className={`tl-control ${controlButtonClass} px-2.5`}
							/>
						</span>
						<button
							type="button"
							className={`tl-control ${controlButtonClass} min-w-0 text-center leading-tight`}
							onClick={() => { setShowPastOverride(!showPast); resetListWindow() }}
						>
							<History className="h-4 w-4 text-brand" />
							{showPast ? "Show current/future events" : "Show past events"}
						</button>
						{/* Labelled with the mode it switches *to*, matching the past/future
						    button beside it rather than reading as a state indicator. */}
						<button
							type="button"
							className={`tl-control ${controlButtonClass} min-w-0 text-center leading-tight`}
							title={
								viewMode === "infinite"
									? "Show a fixed number of events per page"
									: "Load every event continuously as you scroll"
							}
							onClick={() => changeViewMode(viewMode === "infinite" ? "paged" : "infinite")}
						>
							{viewMode === "infinite" ? (
								<BookOpen className="h-4 w-4 text-brand" />
							) : (
								<InfinityIcon className="h-4 w-4 text-brand" />
							)}
							{viewMode === "infinite" ? "Use pages" : "Use infinite scroll"}
						</button>
					</div>
					{/* Below lg these sit under the narrowing controls (order-last): the
					    pager as its own row, the count as a caption. ONE count element
					    styled two ways, not two copies, so it is read once. */}
					{viewMode === "paged" && totalPages > 1 ? (
						<div className="order-last flex justify-center lg:order-none">
							<PaginationControls
								currentPage={effectivePage}
								totalPages={totalPages}
								onPrevious={() => goToPage(Math.max(1, effectivePage - 1))}
								onNext={() => goToPage(Math.min(totalPages, effectivePage + 1))}
							/>
						</div>
					) : viewMode === "infinite" && timelineRows.length > 0 ? (
						<span className={`tl-readout ${countClass}`}>
							Showing <span className="mx-1 text-brand">{visibleRows.length}</span> of{" "}
							{timelineRows.length}
						</span>
					) : <div className="hidden lg:block" />}
					{/* Narrowing controls, grouped at the trailing edge: the filter
					    and the search box both cut the list down, so they belong
					    beside each other rather than one of them sitting among the
					    view-mode toggles on the far side of the bar. The compact
					    switch is here for the room: the far side is full, and a third
					    button there wrapped the band at 1,024px and, with pages on, at
					    every width up to 1,920px (measured 2026-12-24). The search box
					    gives up its width for it from lg to 90rem. */}
					<div className="flex w-full items-center gap-2 lg:w-auto lg:justify-self-end">
						{/* The icon alone where the row has no space for the words
						    (timeline.css, `tl-compact-label`). */}
						<button
							type="button"
							className={`tl-control ${controlButtonClass} shrink-0 text-center leading-tight`}
							title={compact ? "Full view" : "Compact view"}
							onClick={() => changeCompact(!compact)}
						>
							{compact ? <Rows2 className="h-4 w-4 text-brand" /> : <Rows4 className="h-4 w-4 text-brand" />}
							<span className="tl-compact-label">{compact ? "Full view" : "Compact view"}</span>
						</button>
						{/* Hidden only when there is nothing to choose between: a filter
						    with one box is just clutter. */}
						{options.length + showOnly.length > 1 && (
							<TimelineFilterMenu
								options={options}
								only={showOnly}
								filter={filter}
								onChange={handleFilterChange}
								onReset={filtersActive ? resetFilters : null}
							/>
						)}
						<div className="field-search min-w-0 flex-1 lg:w-53 lg:flex-none min-[90rem]:w-64">
							<Search aria-hidden="true" />
							<input
								type="text"
								// As tall as the buttons beside it, and more room at its right
								// end while "Reset filters" sits there.
								className={`field max-md:h-10 ${filtersActive ? "pr-9 sm:pr-28" : ""}`}
								placeholder="Search characters or events..."
								value={searchQuery}
								onChange={(e) => handleSearchChange(e.target.value)}
							/>
							{/* "Reset filters", the Encyclopedia's look (encyclopedia.css
							    .enc-reset: brand text, no box), INSIDE the search box's right
							    end. The band has no room for it beside the controls: from lg
							    its three columns already fill 1,024px, and a ~100px button
							    there pushed the band 29 to 38px past the screen up to about
							    1,385px wide (measured 2026-11-25). In here it takes no room at
							    all, so nothing in the band moves when it appears, and it sits
							    where the reader is already looking. Nothing at rest. On a
							    phone only its icon shows; the input's right padding (above)
							    keeps typed text clear of it either way. */}
							{filtersActive && (
								<button
									type="button"
									onClick={resetFilters}
									aria-label="Reset filters"
									title="Reset filters"
									className="absolute top-1/2 right-1 inline-flex -translate-y-1/2 items-center gap-1 rounded px-1.5 py-1 text-xs whitespace-nowrap text-brand transition hover:opacity-75"
								>
									<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
									<span className="hidden sm:inline" aria-hidden="true">
										Reset filters
									</span>
								</button>
							)}
						</div>
					</div>
				</div>
			</div>

			<div ref={listRef} className="page-container flex flex-col items-center">
				{timelineRows.length === 0 && (
					<EmptyBox className="mt-8 w-[calc(100%-1rem)] max-w-read">No events found.</EmptyBox>
				)}
				{visibleRows.map((row, rowIndex) => {
					const rowKey = timelineRowKey(row)
					// A heading before the first row of each month, and before the
					// first row on screen (a page, or a filtered list, starts by
					// saying where it is). A row with no date gets none.
					//
					// None inside the "Running now" block, which has its own heading and
					// would be cut up by them. The row after it always opens its month,
					// or it would read as part of the block.
					const runningPlace = running[rowIndex] ?? null
					const month = formatMonthName(timelineRowStartDate(row))
					const opensMonth =
						runningPlace === null &&
						month !== "" &&
						(rowIndex === 0 ||
							(running[rowIndex - 1] ?? null) !== null ||
							month !== formatMonthName(timelineRowStartDate(visibleRows[rowIndex - 1])))

					// THE REF AND THE RING ARE NO LONGER THE SAME QUESTION.
					//
					// The ref goes to whichever row the list is anchored on, from either
					// source. The ring means "this is the card you clicked through for"
					// and so stays on the deep link alone: a reader who cleared the search
					// box arrived nowhere, and lighting up a card they never chose would
					// be the only thing that visibly happened — the row itself is being
					// held exactly where it already was.
					//
					// Still spread rather than passed as props, so every card but at most
					// one stays literally empty and neither can be claimed twice.
					const focusProps: TimelineFocusProps = {
						...(rowKey === anchoredRowKey ? { focusRef: focusCardRef } : {}),
						...(focus && rowMatchesFocus(row, focus) ? { isFocused: true } : {}),
					}

					const isLinked = focusProps.isFocused === true
					const isOpen = isRowOpen(rowKey, isLinked)
					const open = () => setRowOpen(rowKey, true)
					const eventsOf = <T,>(byBanner: ReadonlyMap<number, T[]>, group: BannerWindowGroup): T[] =>
						group.banners.flatMap((banner) => byBanner.get(banner.id) ?? [])

					// The compact view's row for it, unless it is open (CompactCard).
					const compactCard = isOpen ? null : row.kind === "race" ? (
						<CompactRaceCard event={row.event} today={today} onOpen={open} {...focusProps} />
					) : row.kind === "marker" ? (
						<CompactMarkerCard markers={[row.marker]} onOpen={open} {...focusProps} />
					) : row.kind === "marker_pair" ? (
						<CompactMarkerCard markers={[row.anniversary, row.scenario]} onOpen={open} {...focusProps} />
					) : row.kind === "events" ? (
						<CompactEventsCard row={row} onOpen={open} {...focusProps} />
					) : (
						<CompactBannerCard
							group={row.group}
							today={today}
							plannedBannerKeys={plannedBannerKeys}
							stagedBanners={stagedBanners}
							onAddBanner={handleAddBanner}
							legendRaces={eventsOf(legendRacesForBanner, row.group)}
							storyEvents={eventsOf(storyEventsForBanner, row.group)}
							legendRaceEvents={eventsOf(legendRaceEventsForBanner, row.group)}
							searchQuery={searchQuery}
							onOpen={open}
							{...focusProps}
						/>
					)

					// Champions Meetings and League of Heroes events share one card — they
					// carry the same data and are meant to look the same. Everything else
					// is a banner window, which may hold more than one concurrent banner.
					//
					// A race event is a deep link target too since the PvP page's
					// "View on Timeline" link (?focus=cm-12), so it takes both props.
					const card = compactCard ?? (row.kind === "race" ? (
						<RaceEventCard event={row.event} today={today} {...focusProps} />
					) : row.kind === "marker" ? (
						<EventMarkerCard marker={row.marker} {...focusProps} />
					) : row.kind === "marker_pair" ? (
						<EventMarkerPairCard
							scenario={row.scenario}
							anniversary={row.anniversary}
							{...focusProps}
						/>
					) : row.kind === "events" ? (
						<EventStripCard row={row} {...focusProps} />
					) : (
						<BannerWindowCard
							group={row.group}
							today={today}
							plannedBannerKeys={plannedBannerKeys}
							stagedBanners={stagedBanners}
							onAddBanner={handleAddBanner}
							legendRaces={eventsOf(legendRacesForBanner, row.group)}
							storyEvents={eventsOf(storyEventsForBanner, row.group)}
							legendRaceEvents={eventsOf(legendRaceEventsForBanner, row.group)}
							focusedLegendEvent={focusedLegendEvent}
							{...focusProps}
						/>
					))

					// THE ENTRANCE. Each card rises in as it mounts, staggered within
					// its batch of ten (the page and the reveal chunk are both ten), so
					// a page or a freshly revealed chunk arrives top to bottom instead
					// of all at once. Mount-only: a card already on screen never
					// replays it when a filter or the search changes around it.
					//
					// The wrapper repeats the list's own column (flex-col,
					// items-center, full width), so every card lays out exactly as it
					// did as a direct child. Reduced motion is the app-wide
					// MotionConfig's job (App.tsx): the rise goes and the fade stays.
					//
					// The list is inside the /app loading gate, so the opacity-0
					// first frame never reaches prerendered HTML.
					return (
						<motion.div
							key={rowKey}
							// How measureAnchorRow finds this row again.
							data-row-key={rowKey}
							// Its place in the "Running now" block (timeline.css draws it).
							data-place={runningPlace ?? undefined}
							className={`flex w-full flex-col items-center${runningPlace ? " tl-running" : ""}`}
							initial={{ opacity: 0, y: 14 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{
								duration: 0.35,
								ease: "easeOut",
								delay: (rowIndex % TIMELINE_STAGGER_BATCH) * 0.04,
							}}
						>
							{runningPlace === "first" && <TimelineMonthHeading label="Running now" />}
							{opensMonth && <TimelineMonthHeading label={month} />}
							<RowCollapseContext value={compact ? () => setRowOpen(rowKey, false) : null}>
								{card}
							</RowCollapseContext>
						</motion.div>
					)
				})}

				{viewMode === "infinite" && (
					<>
						{/* Scroll tripwire. Kept mounted whenever the mode is active (not just
						    when there's more to load) so the observer effect always has a node
						    to attach to on the render where `hasMoreToReveal` flips true. */}
						<div ref={sentinelRef} aria-hidden="true" className="h-px w-full shrink-0" />
						{hasMoreToReveal ? (
							<div
								role="status"
								className="mt-4 flex items-center justify-center gap-2 text-sm text-gray-400"
							>
								<OguriSpinner size="sm" />
								Loading more events...
							</div>
						) : timelineRows.length > 0 ? (
							<div className="mt-4 text-sm text-gray-500">
								That's all {timelineRows.length} events.
							</div>
						) : null}
					</>
				)}

				{/* Room to scroll a target that the list runs out beneath. Last, so
				    the reader sees the end-of-list line before the empty space, and
				    aria-hidden because there is nothing here to read. */}
				{anchorNeedsTailroom && (
					<div aria-hidden="true" className={FOCUS_TAILROOM} />
				)}
			</div>

			{viewMode === "paged" && totalPages > 1 && (
				<div className="mx-auto mt-2 w-fit max-w-[calc(100%-1.5rem)] rounded-lg border border-gray-700/60 bg-gray-950/40 px-3 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
					<PaginationControls
						currentPage={effectivePage}
						totalPages={totalPages}
						onPrevious={() => goToPage(Math.max(1, effectivePage - 1))}
						onNext={() => goToPage(Math.min(totalPages, effectivePage + 1))}
					/>
				</div>
			)}

			{/* Every viewport. On phones and short viewports it is the only arrow: the
			    band above is not pinned there, and the toolbar arrow would be 250 cards
			    out of reach. On desktop it doubles the toolbar arrow on purpose. Readers
			    reach for the floating one far more than the one in the band, so hiding
			    it at app-shell (as this once did) made the page feel like it had no
			    "back to top" at all. */}
			<FloatingBackToTop onClick={scrollToTop} visible={isAwayFromTop} column="96rem" />
		</div>
	)
}
