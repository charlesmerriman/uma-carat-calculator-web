/**
 * The PvP tab (route: /app/pvp): one Champions Meeting or League of Heroes
 * event at a time.
 *
 * Over it, for a reader who can open Team Trials, the place's header with the
 * two pages as tabs (PvpTabs.tsx, mounted by AppShell).
 *
 * Top to bottom: the control band (past toggle, Previous / event / Next), a
 * compact event header (name, dates, countdown, course pills, key dates), then
 * the views of the event:
 *
 *   Recommendations  the guide (PvpGuideView), live now
 *   My team          the player's own team builder (TeamBuilder)
 *   CM Runs          the player's logged tickets and win rates (RunsView)
 *   Gallery          teams other players posted for this event (GalleryView)
 *   Edit guide       the guide editor, editors only (loadGuideEditor)
 *
 * A Rankings view (the event's gallery posts, counted) was here until
 * 2026-11-24. The Rankings page's PvP tab covers it (every saved team, with
 * each pick's share of the gallery), so an old `?view=rankings` link now
 * reads as Recommendations.
 *
 * The event, the view and the guide's running style are all URL parameters
 * (`?event=cm-12&view=team`, `?event=cm-12&style=pace`), so every screen is a
 * link someone can paste, and "Copy link" in the header copies one. With no
 * event the page opens on the one running now, else the next one
 * (`defaultPvpEvent`).
 *
 * The tab remembers where it left the page (services/pvpPageMemory.ts): a bare
 * /app/pvp (the navbar link) goes back to that address, and an address with no
 * style opens on the last style shown, on any event: players keep to one style
 * (owner, 2026-10-27). With none remembered, the guide's first style.
 *
 * The header reads the calculator payload, so it renders even for an event
 * with no guide; only the guide is fetched (hooks/usePvpGuide.ts).
 *
 * Early access (hooks/usePvpAccess.ts) holds back ONE thing: a site guide
 * set to Supporters (the team and the owner, 2026-12-03,
 * notes/guide-visibility-plan-2.md). For a reader without it, that guide's
 * place on the Guide tab draws the early-access card under the Site guide /
 * Community guides switch. Every event is listed and every other view is
 * open, the same as for a supporter, and a bare /app/pvp lands the same way.
 *
 * Inside the /app loading gate, so it is never prerendered and may read the
 * clock freely. Its head tags come from AppRouteMeta.
 */

import { Suspense, lazy, useEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from "react"
import { Link, Navigate, useLocation, useNavigate, useSearchParams, type NavigateOptions } from "react-router-dom"
import { toast } from "sonner"
import {
	BookOpen,
	CalendarDays,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Clock3,
	History,
	LayoutGrid,
	Link2,
	Loader2,
	PenLine,
	Plus,
	Trophy,
	Users,
	type LucideIcon,
} from "lucide-react"
import { useAccount } from "../../services/AuthContext"
import { useCalculatorData } from "../../services/CalculatorContext"
import {
	markPvpIntroSeen,
	pvpIntroSeen,
	recalledPvpPage,
	recalledPvpStyle,
	rememberPvpPage,
	rememberPvpStyle,
} from "../../services/pvpPageMemory"
import { useSiteContent } from "../../services/SiteContentContext"
import { MarkdownContent } from "../info/MarkdownContent"
import PredictedBadge from "../PredictedBadge"
import {
	categorySelectClass,
	controlButtonClass,
	getCountdownLabel,
	paginationButtonClass,
} from "../timeline/timelineShared"
import { usePvpGuide } from "../../hooks/usePvpGuide"
import { usePvpStickyOffsets } from "../../hooks/usePvpStickyOffsets"
import { announcedCoursePairs } from "../../utils/courseDetails"
import CourseFold from "../course/CourseFold"
import { formatDate, formatTime, localZoneName } from "../../utils/dateFormat"
import { timelineFocusHref } from "../../utils/timelineFocus"
import { guideLinkPath } from "../../utils/appRoutes"
import {
	PVP_EVENT_PARAM,
	formatPvpEvent,
	parsePvpEvent,
	pvpEventHref,
	refForRaceEvent,
	splitEventName,
} from "../../utils/pvpEvent"
import { COMMENT_PARAM, withoutComment } from "../../utils/commentLink"
import {
	PVP_STYLE_PARAM,
	defaultPvpEvent,
	findEvent,
	hasEnded,
	milestones,
	newCardsBetween,
	parsePvpStyle,
	pickStyle,
	previousPvpEvent,
	raceEventsInOrder,
	stylesWithContent,
} from "../../utils/pvpGuide"
import { PvpGuideView } from "./PvpGuideView"
import { PvpEarlyAccess } from "./PvpEarlyAccess"
import { PVP_BAND, PVP_BAND_ROW, PVP_TABS_SLOT, setPvpTabsSlot, useTeamTrialsOpen } from "./pvpTabs"
import { earlyAccessText, guideForSupporters, nearestFreeGuideEvent, usePvpAccess } from "../../hooks/usePvpAccess"
import { SupportTile, UmaTile } from "./PvpTiles"
import { TeamBuilder } from "./TeamBuilder"
import { loadRunsView } from "./loadRunsView"
import { loadGalleryView } from "./gallery/loadGallery"
import { loadGuideEditor } from "./editor/loadGuideEditor"
import { loadCommunityGuides } from "./community/loadCommunityGuides"
import { loadCommunityWriter } from "./editor/loadCommunityWriter"
import { useGuideFeed } from "../../services/galleryQueries"
import { galleryShareUrl } from "../../services/galleryFetchCalls"
import { COMMUNITY_GUIDES, GUIDES_PARAM, GUIDE_PARAM } from "../../utils/galleryPost"
import { groupByScenario } from "../../utils/eventScenarios"
import type { GuideSort } from "../../types/gallery"
import type { BannerSupport, BannerUma, RaceEvent, Scenario } from "../../types"
import type { PvpGuide, PvpStyleTab } from "../../types/pvpGuide"
import type { UseDeckRequest } from "../../utils/pvpTeams"
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { useAdminView } from "../../services/adminModeStore"
import { openAdminEditor } from "../admin/adminSelection"
import { useAdminTools, type AdminTool } from "../admin/adminTools"

/** The heading while the page's admin row has not loaded. Mirrors the seed's title. */
const FALLBACK_TITLE = "PvP Guides"

/** The page's views, in tab order. The id is the `?view=` value. */
type PvpView = "recommendations" | "team" | "runs" | "gallery" | "editor"
const VIEW_PARAM = "view"
/**
 * `short`, when set, is the label a phone shows; the full one stays the
 * tab's name. `editors` marks the view only a guide editor gets
 * (`account.guide_editor`). For anyone else the tab is not drawn and its
 * `?view=` reads as Recommendations; the API checks every write anyway.
 */
const VIEWS: Array<{
	id: PvpView
	label: string
	short?: string
	icon: LucideIcon
	soon: boolean
	editors?: boolean
}> = [
	{ id: "recommendations", label: "Recommendations", short: "Guide", icon: BookOpen, soon: false },
	{ id: "team", label: "My team", short: "Team", icon: Users, soon: false },
	{ id: "runs", label: "CM Runs", short: "Runs", icon: Trophy, soon: false },
	{ id: "gallery", label: "Gallery", icon: LayoutGrid, soon: false },
	{ id: "editor", label: "Edit guide", short: "Edit", icon: PenLine, soon: false, editors: true },
]

/** A tab's name. The runs tab says which kind of event it logs. */
function viewLabel(entry: { id: PvpView; label: string }, league: boolean): string {
	return entry.id === "runs" && league ? "LoH Runs" : entry.label
}

/** Who is reading, for which tabs are drawn. */
interface Reader {
	isEditor: boolean
}

/** The tabs this reader gets, in order. */
function viewsFor({ isEditor }: Reader) {
	return VIEWS.filter((entry) => !entry.editors || isEditor)
}

function parseView(value: string | null, reader: Reader): PvpView {
	return viewsFor(reader).find((candidate) => candidate.id === value)?.id ?? "recommendations"
}

// The editor and dnd-kit are a chunk of their own, fetched the first time
// an editor opens the tab (components/pvp/editor/loadGuideEditor.ts).
const GuideEditor = lazy(loadGuideEditor)
// The gallery is a chunk of its own too (gallery/loadGallery.ts).
const GalleryView = lazy(() => loadGalleryView().then((module) => ({ default: module.GalleryView })))
// And the runs (loadRunsView.ts).
const RunsView = lazy(() => loadRunsView().then((module) => ({ default: module.RunsView })))
// And community guides (community/loadCommunityGuides.ts).
const CommunityGuides = lazy(() => loadCommunityGuides().then((module) => ({ default: module.CommunityGuides })))
// And the writer of one's own (editor/loadCommunityWriter.ts), with the editor's pieces.
const CommunityGuideWriter = lazy(loadCommunityWriter)
/** One of the reader's own community guides, open in the writer: `&draft=<id>`. */
const DRAFT_PARAM = "draft"
/** Community guides' sort on the list: Top (the default, left out of the address) or New. */
const GUIDE_SORT_PARAM = "sort"

/** The page's own parameters, in the order an address names them. "Copy link" builds the same order. */
const PARAM_ORDER = [PVP_EVENT_PARAM, VIEW_PARAM, PVP_STYLE_PARAM]

/**
 * The params with the page's own first, in PARAM_ORDER, so the address bar
 * reads the same whichever control was clicked last. Anything else (the
 * gallery's `sort`, `uma`, `post`) follows in the order it already had.
 */
function inPageOrder(params: URLSearchParams): URLSearchParams {
	const ordered = new URLSearchParams()
	for (const name of PARAM_ORDER) {
		const value = params.get(name)
		if (value !== null) ordered.set(name, value)
	}
	params.forEach((value, name) => {
		// A linked comment not reached yet (utils/commentLink.ts) stays behind: the
		// reader has gone to another event or tab, and it isn't there.
		if (!PARAM_ORDER.includes(name) && name !== COMMENT_PARAM) ordered.append(name, value)
	})
	return ordered
}

/**
 * The route's component: a "checking your account" line while the account
 * loads (so a supporter never sees the early-access card flash up), then the
 * page, told whether it is `locked` (hooks/usePvpAccess.ts).
 */
export const PvpGuidePage = () => {
	const access = usePvpAccess()
	const { search } = useLocation()
	if (access === "pending") return <PvpEarlyAccess pending />
	const locked = access === "locked"
	// A bare /app/pvp (the navbar link) goes back to where this tab left the
	// page. Read at render: the route renders only behind the /app loading
	// gate, never during the build. `replace`, so Back skips the bare address.
	const recalled = search === "" ? recalledPvpPage() : ""
	if (recalled) return <Navigate to={{ search: recalled }} replace />
	return <PvpGuide locked={locked} />
}

const PvpGuide = ({ locked }: { locked: boolean }) => {
	const {
		championsMeetingData,
		leagueOfHeroesData,
		scenarioData,
		umaBannerData,
		supportBannerData,
		calculationConstants,
	} = useCalculatorData()
	const page = useSiteContent().page("pvp-guides", { optional: true })
	const [searchParams, setSearchParams] = useSearchParams()
	const { search } = useLocation()
	// Whether the Edit guide tab is drawn. The server checks every write
	// again, so this only decides what is on screen.
	const { account } = useAccount()
	const isEditor = Boolean(account?.guide_editor)

	// One clock reading per mount, so every label measures from the same "now".
	const now = useMemo(() => new Date(), [])
	const events = useMemo(
		() => raceEventsInOrder(championsMeetingData, leagueOfHeroesData),
		[championsMeetingData, leagueOfHeroesData]
	)

	// Where a bare address opens: the event running now, else the next, for
	// every reader (the owner, 2026-12-03: its My team and map are what a
	// player came for; the card links the nearest Public guide).
	const landing = defaultPvpEvent(events, now)
	const requested = findEvent(events, parsePvpEvent(searchParams.get(PVP_EVENT_PARAM)))
	const event = requested ?? landing
	const reader = { isEditor }
	const view = parseView(searchParams.get(VIEW_PARAM), reader)
	// Whether the site's guide is closed to this reader: a Supporters guide,
	// without early access. Nothing else on the page is ever closed. The
	// server refuses it too; this only spares the request.
	const guideLocked = locked && event !== null && guideForSupporters(event)

	// Past events stay out of the dropdown unless asked for, or unless the
	// event on screen is itself past (a link to an old guide).
	const [showPastChoice, setShowPastChoice] = useState(false)
	const showPast = showPastChoice || (event !== null && hasEnded(event, now))
	const choices = events.filter((candidate) => candidate === event || showPast || !hasEnded(candidate, now))
	// No past event to offer: no toggle.
	const hasPast = events.some((candidate) => hasEnded(candidate, now))
	const index = event ? choices.indexOf(event) : -1

	// The running style asked for: the URL's, else the last one this tab was
	// on, since a Timeline card's link names only the event. Neither: null, and
	// the guide opens on its first style (pickStyle). Read at render (behind
	// the loading gate, like the clock above); the store changes only in the
	// effect below, after the URL already has.
	const urlStyle = parsePvpStyle(searchParams.get(PVP_STYLE_PARAM))
	const wantedStyle = urlStyle ?? recalledPvpStyle()

	// Where the tab left the page, for the next visit (services/pvpPageMemory.ts).
	// Never a linked comment: coming back is to the page, not to an old comment.
	useEffect(() => rememberPvpPage(withoutComment(search)), [search])
	useEffect(() => {
		if (urlStyle) rememberPvpStyle(urlStyle)
	}, [urlStyle])

	/**
	 * Every address the page writes names its event, the one on screen when the
	 * address lacks it. Without that, Recommendations (which DELETES `?view=`)
	 * turned a page opened bare from the navbar back into the bare `/app/pvp`,
	 * and the wrapper above read that as a fresh arrival and sent it back to the
	 * remembered `?view=team`: the tab could not be reached until the event was
	 * changed. Pinned, the bare address only ever comes from outside the page,
	 * and the memory only ever gets an address this page wrote with its event.
	 */
	const setParam = (key: string, value: string | null, options?: NavigateOptions) =>
		setSearchParams((params) => {
			if (value === null) params.delete(key)
			else params.set(key, value)
			if (event && !params.has(PVP_EVENT_PARAM)) params.set(PVP_EVENT_PARAM, formatPvpEvent(refForRaceEvent(event)))
			return inPageOrder(params)
		}, options)
	// Changing the event keeps `?style=`, so Next stays on the reader's style
	// (owner, 2026-10-27).
	const select = (next: RaceEvent | undefined) => {
		if (next) setParam(PVP_EVENT_PARAM, formatPvpEvent(refForRaceEvent(next)))
	}

	// Admin mode on this page (the owner's rule, named: "CMs/LoHs should be able
	// to be added/adjusted from the pvp screen"). An add opens with its number
	// prefilled as the last one plus one. The tools exist only while Admin view
	// is on (useAdminTools), and the "+" at the end of the picker likewise.
	const adminView = useAdminView()
	const navigate = useNavigate()
	const adminTools = useMemo<readonly AdminTool[]>(() => {
		const nextCm = Math.max(0, ...events.flatMap((race) => (race.event_type === "champions_meeting" ? [race.cm_number] : []))) + 1
		const nextLoh = Math.max(0, ...events.flatMap((race) => (race.event_type === "league_of_heroes" ? [race.loh_number] : []))) + 1
		const tools: AdminTool[] = [
			{ id: "add-cm", label: "Add a Champions Meeting", adds: "championsmeeting", run: () => openAdminEditor("championsmeeting", null, { cm_number: String(nextCm) }) },
			{ id: "add-loh", label: "Add a League of Heroes", adds: "leagueofheroes", run: () => openAdminEditor("leagueofheroes", null, { loh_number: String(nextLoh) }) },
		]
		if (event?.course) {
			const courseId = event.course.id
			tools.push({ id: "course", label: "Edit this course", run: () => openAdminEditor("racecourse", String(courseId)) })
		}
		if (event) {
			const ranks = event.event_type === "champions_meeting" ? "championsmeetingrank" : "leagueofheroesrank"
			tools.push({ id: "rank-rewards", label: "Rank rewards", run: () => navigate(`/app/admin/content/${ranks}`) })
		}
		// The guide is the guide editor's (it exists): this hands off to it,
		// where "Who can read it" lives too.
		if (event && isEditor) {
			tools.push({ id: "edit-guide", label: "Edit this guide", run: () => setParam(VIEW_PARAM, "editor") })
		}
		return tools
		// setParam is rebuilt each render; the event and the editor flag decide it.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [events, event, navigate, isEditor])
	useAdminTools("pvp", adminTools)
	const addEvent = adminView ? adminTools[0].run : undefined
	// A style is a tab inside the guide: `replace`, so Back leaves the page
	// (or the event) instead of stepping back through every tab clicked.
	const selectStyle = (next: PvpStyleTab) => setParam(PVP_STYLE_PARAM, next, { replace: true })

	// Community guides: `?guides=community` swaps the site's guide for the
	// event's list, `&guide=<id>` opens one (notes/community-guides-plan.md).
	// A link to them for a reader without access shows the early-access card.
	const community = view === "recommendations" && searchParams.get(GUIDES_PARAM) === COMMUNITY_GUIDES
	const openGuide = community ? searchParams.get(GUIDE_PARAM) : null
	// The writer: the server answers a guide that isn't yours as no guide at all.
	const draftParam = community ? Number(searchParams.get(DRAFT_PARAM)) : NaN
	const draft = Number.isInteger(draftParam) && draftParam > 0 ? draftParam : null
	const guideSort: GuideSort = searchParams.get(GUIDE_SORT_PARAM) === "new" ? "new" : "top"
	/** Several parameters at once; null deletes one. The event stays named, as setParam keeps it. */
	const setParams = (changes: Record<string, string | null>, options?: NavigateOptions) =>
		setSearchParams((params) => {
			for (const [key, value] of Object.entries(changes)) {
				if (value === null) params.delete(key)
				else params.set(key, value)
			}
			if (event && !params.has(PVP_EVENT_PARAM)) params.set(PVP_EVENT_PARAM, formatPvpEvent(refForRaceEvent(event)))
			return inPageOrder(params)
		}, options)
	const guideHref = (publicId: string) => {
		const params = new URLSearchParams(searchParams)
		params.set(GUIDE_PARAM, publicId)
		return `?${inPageOrder(params)}`
	}

	// Fetched only on the view that shows it (usePvpGuide caches it).
	const guideState = usePvpGuide(event && view === "recommendations" && !guideLocked && !community ? refForRaceEvent(event) : null)

	// The intro shows in full until a guide has been on screen once on this
	// device, then folds behind a link (services/pvpPageMemory.ts). Read once
	// per mount, at render, which is safe here: this page renders only behind
	// the /app loading gate. Marking it does not fold the intro on this visit;
	// the next one opens folded.
	const [introSeen] = useState(pvpIntroSeen)
	useEffect(() => {
		if (guideState.status === "ready") markPvpIntroSeen()
	}, [guideState.status])
	// The tab the guide shows, the same pick PvpGuideView makes, for the link.
	const shownStyle =
		guideState.status === "ready"
			? pickStyle(stylesWithContent(guideState.guide), wantedStyle)
			: null

	// The pinned rows' offsets, as CSS variables on the page root.
	const rootRef = useRef<HTMLDivElement>(null)
	const bandRef = useRef<HTMLDivElement>(null)
	const tabsRef = useRef<HTMLDivElement>(null)
	usePvpStickyOffsets(rootRef, bandRef, tabsRef, event !== null)

	/**
	 * A link to what is on screen, for someone else: the event, always (a bare
	 * /app/pvp moves with the calendar). The guide's is /guide/cm-21 with the
	 * style on screen (guideLinkPath), which Discord and X unfurl with the
	 * guide's picture (backend views/guide_share.py). The Gallery view keeps
	 * its /app/pvp address. Never My team: that view is the reader's own, so
	 * the link opens the guide. Never an open post: a post has its own link,
	 * /post/<id>. Built at click time from the page the reader is on, so a link
	 * copied on a dev server points at that server; never during a build.
	 */
	const copyLink = async (shown: RaceEvent) => {
		const eventKey = formatPvpEvent(refForRaceEvent(shown))
		const gallery = new URLSearchParams({ [PVP_EVENT_PARAM]: eventKey, [VIEW_PARAM]: "gallery" })
		const guides = new URLSearchParams({ [PVP_EVENT_PARAM]: eventKey, [GUIDES_PARAM]: COMMUNITY_GUIDES })
		// A community guide's own link is its post's, /post/<id> (unfurled
		// with the site and the event only); the list's is the page's address.
		const url =
			openGuide !== null
				? galleryShareUrl(openGuide)
				: community
					? `${window.location.origin}/app/pvp?${guides}`
					: view === "gallery"
						? `${window.location.origin}/app/pvp?${gallery}`
						: `${window.location.origin}${guideLinkPath(eventKey, view === "recommendations" ? shownStyle : null)}`
		try {
			await navigator.clipboard.writeText(url)
			toast.success("Link copied.")
		} catch {
			// No clipboard (an insecure origin, or a refused permission): show
			// the link so it can be copied by hand, as the gallery does.
			toast(url)
		}
	}

	return (
		<div ref={rootRef} className="w-full pb-8">
			<ControlBand
				ref={bandRef}
				events={choices}
				scenarios={scenarioData}
				event={event}
				index={index}
				showPast={showPast}
				hasPast={hasPast}
				onTogglePast={() => setShowPastChoice(!showPast)}
				onSelect={select}
				onAdd={addEvent}
			/>

			<div className="mx-auto mt-3 flex w-[calc(100%-1rem)] max-w-[96rem] flex-col gap-3 sm:w-[calc(100%-2rem)]">
				{/* No title line over the event (the 2026-12-15 restyle): the event's
				    name is the page's h1. A first visit still gets the admin's intro
				    once, until a guide has been on screen. */}
				{page && !introSeen && (
					<div className="text-sm">
						<MarkdownContent markdown={page.body} paragraphClassName="mt-1 leading-relaxed text-gray-400" />
					</div>
				)}

				{event === null ? (
					<div>
						<h1 className="font-display text-lg font-bold text-brand">{page?.title ?? FALLBACK_TITLE}</h1>
						<p className="mt-1 text-sm text-gray-400">
							No Champions Meeting or League of Heroes events are listed yet.
						</p>
					</div>
				) : (
					<>
						<EventHeader
							event={event}
							now={now}
							keyDates={milestones(event, calculationConstants)}
							onCopyLink={() => copyLink(event)}
							guide={guideState.status === "ready" ? guideState.guide : null}
							mapPlace={view === "recommendations" ? "guide" : "tools"}
						/>

						{/* Pinned under the event band (from md) or the navbar (phone) while the page scrolls, so the views stay one tap away
						    (the team, 2026-10-22). Opaque, or the page shows through. */}
						<div ref={tabsRef} className="sticky top-(--pvp-tabs-top,0px) z-20 bg-gray-900">
							<ViewTabs view={view} reader={reader} league={event.event_type !== "champions_meeting"} onChange={(next) => setParam(VIEW_PARAM, next === "recommendations" ? null : next)} />
						</div>

						<div role="tabpanel" aria-label={viewLabel(VIEWS.find((entry) => entry.id === view) ?? VIEWS[0], event.event_type !== "champions_meeting")}>
							{/* Community guides are open to everyone, on every event,
							    a Supporters site guide's included (2026-12-03). */}
							{community && (
								<Suspense
									fallback={
										<div className="flex items-center gap-2 text-sm text-gray-400" role="status">
											<Loader2 className="h-4 w-4 animate-spin" />
											Loading the community guides…
										</div>
									}
								>
									{draft !== null ? (
										<CommunityGuideWriter
											key={draft}
											event={event}
											guideId={draft}
											onClose={() => setParams({ [DRAFT_PARAM]: null })}
										/>
									) : (
									<CommunityGuides
										event={event}
										sort={guideSort}
										onSort={(next) => setParams({ [GUIDE_SORT_PARAM]: next === "top" ? null : next }, { replace: true })}
										openGuide={openGuide}
										guideHref={guideHref}
										onBack={() => setParams({ [GUIDE_PARAM]: null })}
										style={wantedStyle}
										onStyleChange={selectStyle}
										// The deck itself goes along: a community guide's deck ids are its own.
										onUseDeck={(deck) => setParam(VIEW_PARAM, "team", { state: { useDeck: { deckId: deck.id, deck } } satisfies UseDeckRequest })}
										top={<GuideSwitch event={event} community onChange={(next) => setParams({ [GUIDES_PARAM]: next ? COMMUNITY_GUIDES : null, [GUIDE_PARAM]: null, [GUIDE_SORT_PARAM]: null })} />}
										onOpenDraft={(guideId) => setParams({ [DRAFT_PARAM]: String(guideId), [GUIDE_PARAM]: null })}
									/>
									)}
								</Suspense>
							)}
							{view === "recommendations" && !community && (
								<div className="flex flex-col gap-4">
									<div className="flex flex-wrap items-center gap-2">
										<GuideSwitch event={event} community={false} onChange={(next) => setParams({ [GUIDES_PARAM]: next ? COMMUNITY_GUIDES : null, [GUIDE_PARAM]: null })} />
									</div>
									{/* A Supporters guide fetches nothing for a reader without
									    early access (guideState stays idle), so only the card and
									    the event's new cards show under the switch. `locked` from
									    the API covers a payload older than the setting. */}
									{(guideLocked || guideState.status === "locked") && (
										<PvpEarlyAccess
											pending={false}
											freeEvent={locked ? nearestFreeGuideEvent(events, now) : null}
											text={earlyAccessText(event)}
										/>
									)}
									{guideState.status === "loading" && (
										<div className="flex items-center gap-2 text-sm text-gray-400" role="status">
											<Loader2 className="h-4 w-4 animate-spin" />
											Loading the guide…
										</div>
									)}
									{guideState.status === "none" && (
										<p className="rounded-xl border border-edge bg-gray-800/60 p-4 text-sm text-gray-300">
											No guide for this event yet.
										</p>
									)}
									{guideState.status === "error" && (
										<p className="rounded-xl border border-edge bg-gray-800/60 p-4 text-sm text-gray-300">
											The guide didn't load. Try another event, or reload the page.
										</p>
									)}
									{guideState.status === "ready" && (
										<PvpGuideView
											guide={guideState.guide}
											style={wantedStyle}
											onStyleChange={selectStyle}
											event={event}
											// To My team with the deck in the router state (never the
											// URL), where TeamBuilder offers the spots.
											onUseDeck={(deck) => setParam(VIEW_PARAM, "team", { state: { useDeck: { deckId: deck.id } } satisfies UseDeckRequest })}
										/>
									)}

									<NewCardsSection
										key={formatPvpEvent(refForRaceEvent(event))}
										event={event}
										previous={previousPvpEvent(events, event)}
										umaBanners={umaBannerData}
										supportBanners={supportBannerData}
									/>
								</div>
							)}
							{view === "team" && <TeamBuilder event={event} />}
							{view === "runs" && (
								<Suspense
									fallback={
										// RunsView's own line while its runs load, so the two read as one wait.
										<div className="flex items-center gap-2 text-sm text-gray-400" role="status">
											<Loader2 className="h-4 w-4 animate-spin" />
											Loading your runs…
										</div>
									}
								>
									<RunsView event={event} onOpenMyTeam={() => setParam(VIEW_PARAM, "team")} />
								</Suspense>
							)}
							{view === "gallery" && (
								<Suspense
									fallback={
										<div className="flex items-center gap-2 text-sm text-gray-400" role="status">
											<Loader2 className="h-4 w-4 animate-spin" />
											Loading the gallery…
										</div>
									}
								>
									<GalleryView event={event} onOpenMyTeam={() => setParam(VIEW_PARAM, "team")} />
								</Suspense>
							)}
							{view === "editor" && (
								<Suspense
									fallback={
										<div className="flex items-center gap-2 text-sm text-gray-400" role="status">
											<Loader2 className="h-4 w-4 animate-spin" />
											Loading the editor…
										</div>
									}
								>
									{/* Keyed by event, so switching events starts a fresh editor on that guide. */}
									<GuideEditor key={formatPvpEvent(refForRaceEvent(event))} event={event} onViewAsVisitor={() => setParam(VIEW_PARAM, null)} />
								</Suspense>
							)}
						</div>
					</>
				)}
			</div>
		</div>
	)
}

function prefetchGallery() {
	void loadGalleryView().catch(() => {})
}

function prefetchRuns() {
	void loadRunsView().catch(() => {})
}

/** What a tab fetches on the way to a click on it. */
const PREFETCH: Partial<Record<PvpView, () => void>> = { gallery: prefetchGallery, runs: prefetchRuns }

function prefetchCommunityGuides() {
	void loadCommunityGuides().catch(() => {})
}

/**
 * "Site guide / Community guides": the first row of the Recommendations view
 * (the owner's pick, 2026-11-27: under the tabs, where the Gallery keeps its
 * sort pills and the editor its strip). The site's guide stays the default.
 * The count is the event's community guides, from the list's own route
 * (kept a minute), drawn once it arrives.
 */
function GuideSwitch({ event, community, onChange }: { event: RaceEvent; community: boolean; onChange: (community: boolean) => void }) {
	const feed = useGuideFeed(refForRaceEvent(event), "top")
	const count = feed.data?.count
	const pill = (active: boolean) =>
		`rounded-md px-3 py-1.5 text-sm font-medium transition ${active ? "bg-gray-700 text-brand shadow-sm" : "text-gray-400 hover:bg-gray-800 hover:text-gray-100"}`
	return (
		<div className="flex gap-1 rounded-lg bg-gray-900/70 p-1" role="group" aria-label="Whose guide">
			<button type="button" aria-pressed={!community} onClick={() => onChange(false)} className={pill(!community)}>
				Site guide
			</button>
			<button
				type="button"
				aria-pressed={community}
				onClick={() => onChange(true)}
				onPointerEnter={prefetchCommunityGuides}
				onFocus={prefetchCommunityGuides}
				className={pill(community)}
			>
				Community guides
				{count !== undefined && (
					<>
						{" "}
						<span className="ml-1 font-normal tabular-nums text-gray-400">{count}</span>
					</>
				)}
			</button>
		</div>
	)
}

const GRID_COLUMNS: Record<number, string> = { 4: "grid-cols-4", 5: "grid-cols-5" }

function ViewTabs({ view, reader, league, onChange }: { view: PvpView; reader: Reader; league: boolean; onChange: (view: PvpView) => void }) {
	const shown = viewsFor(reader)
	return (
		// No overflow-x-auto here: overflow on one axis makes the other "auto"
		// too, and each tab's -mb-px underline (which sits on the row's border)
		// overflowed by 1px and drew a vertical scrollbar. A grid with a column
		// per tab, so the tabs share the width and never wrap: at 390px a flex
		// row dropped "Gallery" alone onto a second line. On a phone a tab with
		// a `short` label shows that, while its full label stays its name for a
		// screen reader (and for tests querying by name). Four tabs for
		// everyone, a fifth (Edit guide) for an editor; the class strings are
		// literal so Tailwind sees them. Five fit a 390px phone with their
		// icons. A sixth tab would not ("Gallery" alone is ~75px of a ~62px
		// column): it would need the icons hidden below `sm`, as the Rankings
		// tab once did.
		<div role="tablist" aria-label="View" className={`grid gap-1 border-b border-gray-700 ${GRID_COLUMNS[shown.length] ?? "grid-cols-5"}`}>
			{shown.map((entry) => {
				const Icon = entry.icon
				const active = entry.id === view
				const label = viewLabel(entry, league)
				return (
					<button
						key={entry.id}
						type="button"
						role="tab"
						aria-selected={active}
						onClick={() => onChange(entry.id)}
						// Start the chunk of the gallery or the runs on the way to a click, so the
						// tab rarely shows its loading line. A failed start just
						// means the lazy() fetches it on render instead.
						onPointerEnter={PREFETCH[entry.id]}
						onFocus={PREFETCH[entry.id]}
						className={`-mb-px flex min-w-0 items-center justify-center gap-1.5 border-b-2 px-2 py-2 text-sm font-semibold transition sm:px-3 ${
							active
								? "border-brand text-brand"
								: "border-transparent text-gray-400 hover:border-gray-500 hover:text-gray-100"
						}`}
					>
						<Icon className="h-4 w-4 shrink-0" />
						{entry.short ? (
							<>
								<span className="sm:hidden" aria-hidden="true">{entry.short}</span>
								<span className="sr-only sm:not-sr-only">{label}</span>
							</>
						) : (
							label
						)}
						{entry.soon && (
							<span className="rounded-full border border-gray-600 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-gray-400">
								Soon
							</span>
						)}
					</button>
				)
			})}
		</div>
	)
}

/**
 * "Champions Meeting 20 Sagittarius Cup (2026/10/10)". No mark for "has a
 * guide" any more: the star sat in front of CM and LoH alike and read as the
 * event's kind (team board "PvP by Scenario", 2026-12-08).
 */
function optionLabel(event: RaceEvent): string {
	return `${event.name} (${formatDate(event.start_date)})`
}

/**
 * Previous, the event, Next, and the past-events toggle. From `md` up it is
 * pinned to the top of the scroller (desktop shell) or under the navbar while
 * the page scrolls, opaque so the page doesn't show through (the team asked,
 * the owner chose desktop only, 2026-11-25). On a phone it scrolls away
 * (hooks/usePvpStickyOffsets.ts).
 *
 * TWO LAYOUTS. A reader who can open Team Trials has the place's header over
 * the band, and while the band is pinned and the header gone the page tabs
 * show at its right end (owner, 2026-12-22; pvpTabs.ts). Their room is kept
 * free at rest too, so from `md` this layout is tighter: under `lg` the toggle
 * says "Past" (tinted while past events are listed), and under `xl` Previous
 * and Next are arrows. The picker needs 23.5rem there to show the longest
 * event's name and date, so where the row is short (the admin "+" at 768px)
 * the arrows give way first. On a phone it is one row. Every control keeps its
 * full words as its name. Anyone else gets no header and no tabs, and the
 * band as it was before them.
 */
function ControlBand({ ref, events, scenarios, event, index, showPast, hasPast, onTogglePast, onSelect, onAdd }: {
	ref: Ref<HTMLDivElement>
	events: RaceEvent[]
	/** For the picker's headings (utils/eventScenarios.ts). */
	scenarios: Scenario[]
	event: RaceEvent | null
	index: number
	showPast: boolean
	hasPast: boolean
	onTogglePast: () => void
	onSelect: (event: RaceEvent | undefined) => void
	/** Admin view: add a CM after the last one. Absent for everyone else. */
	onAdd?: () => void
}) {
	const withTabs = useTeamTrialsOpen()
	// A step button in the tighter layout: a square arrow under `xl`.
	const step = withTabs ? "max-xl:w-10.5 max-xl:min-w-[1.875rem] max-xl:shrink-[99] max-xl:px-0" : "md:max-lg:min-w-0"
	const stepWord = withTabs ? "max-xl:sr-only" : "md:max-lg:sr-only"
	const option = (candidate: RaceEvent) => {
		const value = formatPvpEvent(refForRaceEvent(candidate))
		return (
			<option key={value} value={value}>
				{optionLabel(candidate)}
			</option>
		)
	}
	return (
		// data-popup-top-bar: hover cards keep below this band while it is pinned,
		// and it joins the navbar to the stuck course map under it (hoverPopup.tsx).
		<div ref={ref} data-popup-top-bar="" className={`md:top-(--pvp-band-top,0px) ${withTabs ? PVP_BAND : "border-y border-gray-700/60 bg-gray-950/40 md:sticky md:z-30 md:bg-gray-950 md:shadow-[0_8px_24px_rgba(0,0,0,0.22)]"}`}>
			{/* From `md:`, three columns: the past toggle at the far left, under the
			    site's logo, and Previous / the event / Next centred, the right column
			    empty to balance them. The toggle sat right beside Previous for a
			    while, and a reader stepping back through events kept clicking it
			    instead (a tester, 2026-11-04). Stacked on a phone, toggle first.
			    The picker is 24rem, wide enough for the longest event's name and
			    date. On a tablet (md to lg) that leaves no room for the buttons'
			    words, so Previous and Next show their arrows alone and the toggle
			    says "Show past"; each keeps its full words as its name. With the
			    page tabs (above) the right column is theirs, and the row is
			    PVP_BAND_ROW. */}
			<div className={withTabs ? PVP_BAND_ROW : "mx-auto flex w-full max-w-[96rem] flex-col items-stretch gap-2 px-3 py-2 md:grid md:grid-cols-[1fr_auto_1fr] md:items-center md:px-2"}>
				{hasPast && (
					<button
						type="button"
						aria-label={showPast ? "Hide past events" : "Show past events"}
						className={`${controlButtonClass} md:col-start-1 md:justify-self-start ${
							withTabs
								? `shrink-0 max-lg:px-2 ${showPast ? "max-lg:border-brand/55 max-lg:bg-brand/16" : ""}`
								: "w-full md:w-auto"
						}`}
						onClick={onTogglePast}
					>
						<History className={`h-4 w-4 text-brand ${withTabs ? "max-lg:hidden" : ""}`} />
						{withTabs && <span className="lg:hidden">Past</span>}
						<span className={withTabs ? "max-lg:hidden" : undefined}>
							{showPast ? "Hide past" : "Show past"}
							<span className="md:max-lg:hidden"> events</span>
						</span>
					</button>
				)}
				<div className={`flex items-center justify-center gap-2 md:col-start-2 ${withTabs ? "min-w-0 max-md:flex-1 md:max-lg:gap-1" : ""}`}>
					<button
						type="button"
						className={`${paginationButtonClass} ${step}`}
						disabled={index <= 0}
						onClick={() => onSelect(events[index - 1])}
					>
						<ChevronLeft className="h-4 w-4" />
						<span className={stepWord}>Previous</span>
					</button>
					<select
						aria-label="Event"
						className={`${categorySelectClass} flex-1 md:w-[24rem] ${
							withTabs ? "min-w-0 max-lg:px-2 md:flex-initial" : "min-w-0 max-w-[24rem] md:flex-none"
						}`}
						value={event ? formatPvpEvent(refForRaceEvent(event)) : ""}
						onChange={(change) =>
							onSelect(events.find((candidate) => formatPvpEvent(refForRaceEvent(candidate)) === change.target.value))
						}
					>
						{/* One list, oldest first, the order Previous and Next step through.
						    Past events were a group of their own at the end (a tester,
						    2026-12-22). The headings are the scenario running when each
						    event starts, and never change that order. */}
						{groupByScenario(events, scenarios).map(({ scenario, events: held }) =>
							scenario ? (
								<optgroup key={scenario.id} label={scenario.name}>
									{held.map(option)}
								</optgroup>
							) : (
								held.map(option)
							)
						)}
					</select>
					<button
						type="button"
						className={`${paginationButtonClass} ${step}`}
						disabled={index < 0 || index >= events.length - 1}
						onClick={() => onSelect(events[index + 1])}
					>
						<span className={stepWord}>Next</span>
						<ChevronRight className="h-4 w-4" />
					</button>
					{onAdd && (
						<button
							type="button"
							data-admin-chrome=""
							aria-label="Add a Champions Meeting"
							title="Add a Champions Meeting (the League of Heroes add is under Add in the admin bar)"
							className={`${paginationButtonClass} ${withTabs ? step : ""} border-admin/60 text-admin`}
							onClick={onAdd}
						>
							<Plus className="h-4 w-4" />
						</button>
					)}
				</div>
				{withTabs && <div ref={setPvpTabsSlot} data-screen-tabs-slot="" className={PVP_TABS_SLOT} />}
			</div>
		</div>
	)
}

/**
 * The event: art, name and countdown, then the course and the schedule side
 * by side. Kept light on purpose (the owner, 2026-10-13: boxed grids, then
 * pills, both read as congested): labels above values, no boxes, and the key
 * dates as a step line that shows how far the event has got.
 */
function EventHeader({ event, now, keyDates, onCopyLink, guide, mapPlace }: {
	event: RaceEvent
	/** The tab on screen, for whether the course map starts open (CourseFold). */
	mapPlace: "guide" | "tools"
	now: Date
	keyDates: ReturnType<typeof milestones>
	onCopyLink: () => void
	/** The guide once loaded: the course map lights its skills (CourseSection). */
	guide: PvpGuide | null
}) {
	const { kicker, title } = splitEventName(event)
	// The first milestone still ahead is "next"; everything before it is done.
	const nextIndex = keyDates.findIndex((milestone) => new Date(milestone.date).getTime() > now.getTime())
	// The zone, named once for the whole strip (owner, 2026-10-28). Generic
	// ("PT"), so it holds when the event crosses a clock change; see localZoneName.
	const zone = keyDates.length > 0 ? localZoneName(keyDates[0].date) : ""
	const adminTarget = useAdminTarget(event.event_type === "champions_meeting" ? "championsmeeting" : "leagueofheroes", event.id)

	const pairs = announcedCoursePairs(event)
	const countdown = (
		<span className="pvp-hero__count">
			{getCountdownLabel(event.start_date, event.end_date, now)}
			<Clock3 aria-hidden="true" />
		</span>
	)
	// The scenario is the guide's, not the event's: it follows the guide on
	// screen, and is left out until one has loaded (the team, 2026-12-15:
	// "scenario near the top name").
	const scenario = guide?.scenario ?? null

	return (
		<section {...adminTarget} className="card-panel pvp-event overflow-hidden rounded-xl" aria-labelledby="pvp-event-name">
			<div className="pvp-hero" data-art={event.image ? "" : undefined}>
				<div className="pvp-hero__body">
				<div className="pvp-hero__id">
					{kicker && <p className="pvp-hero__kicker">{kicker}</p>}
					<div className="pvp-hero__namerow">
						{/* The page's one h1: the event is what the page is about. */}
						<h1 id="pvp-event-name" className="pvp-hero__name">{title}</h1>
						{scenario && (
							<p className="pvp-hero__scenario">
								{/* The logo and the name say it on screen; a screen reader still gets the word. */}
								<span className="sr-only">Scenario: </span>
								{scenario.image && <img src={scenario.image} alt="" loading="lazy" decoding="async" />}
								<span className="min-w-0">{scenario.name}</span>
							</p>
						)}
					</div>
					<p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-400">
						{formatDate(event.start_date)} through {formatDate(event.end_date)}
						{event.is_predicted && <PredictedBadge />}
						{/* The way back to the event's Timeline card. A PvpEventRef is
						    a TimelineFocus, so the ref passes straight through. */}
						<Link
							to={timelineFocusHref(refForRaceEvent(event))}
							className="inline-flex items-center gap-1 text-brand transition hover:text-brand/75"
						>
							<CalendarDays className="h-3.5 w-3.5" />
							View on Timeline
						</Link>
						<button
							type="button"
							onClick={onCopyLink}
							className="inline-flex items-center gap-1 text-brand transition hover:text-brand/75"
						>
							<Link2 className="h-3.5 w-3.5" aria-hidden="true" />
							Copy link
						</button>
					</p>
				</div>
				{pairs.length > 0 ? (
					<dl className="pvp-hero__facts" aria-label="Course">
						{pairs.map((pair) => (
							<div key={pair.label} className="pvp-hero__fact min-w-0">
								<dt>{pair.label}</dt>
								<dd className="v" title={pair.value ?? undefined}>{pair.value ?? "TBD"}</dd>
								{pair.detail && <dd className="s">{pair.detail}</dd>}
							</div>
						))}
					</dl>
				) : (
					<p className="text-sm text-gray-400">Course not announced yet.</p>
				)}
				</div>
				{event.image ? (
					<div className="pvp-hero__art">
						<span className="pvp-hero__stripes" aria-hidden="true"><i /><i /></span>
						<img src={event.image} alt="" decoding="async" />
						{countdown}
					</div>
				) : (
					countdown
				)}
			</div>

			{keyDates.length > 0 && (
				<div className="pvp-rail">
					<h3 className="pvp-rail__label">
						Schedule{event.is_predicted && <span> (estimated)</span>}
						{zone && <span className="pvp-rail__zone">times in {zone}</span>}
					</h3>
					<ol style={{ "--n": keyDates.length } as CSSProperties} aria-label="Key dates">
						{keyDates.map((milestone, position) => {
							const done = nextIndex === -1 || position < nextIndex
							const isNext = position === nextIndex
							return (
								<li
									key={milestone.label}
									className="pvp-stop"
									data-state={isNext ? "next" : done ? "done" : "later"}
									aria-current={isNext ? "step" : undefined}
								>
									<span className="pvp-stop__dot" aria-hidden="true" />
									<div className="pvp-stop__what">{milestone.label}</div>
									{/* In the viewer's own zone and clock (the team, 2026-10-14). */}
									<div className="pvp-stop__when">
										<span className="pvp-stop__date">{formatDate(milestone.date)}</span>
										<span className="pvp-stop__time">{formatTime(milestone.date)}</span>
									</div>
								</li>
							)
						})}
					</ol>
				</div>
			)}

			{/* The course map (notes/course-map-plan.md): only for an event the
			    admin's "Link courses" has given a course. */}
			{event.course && <CourseFold course={event.course} event={event} guide={guide} place={mapPlace} />}
		</section>
	)
}

/**
 * Cards whose first global banner fell between the previous PvP event and this
 * one. Collapsed by default: it is background, and open it read as the guide's
 * umas listed a second time.
 */
function NewCardsSection({ event, previous, umaBanners, supportBanners }: {
	event: RaceEvent
	previous: RaceEvent | null
	umaBanners: BannerUma[]
	supportBanners: BannerSupport[]
}) {
	const [open, setOpen] = useState(false)
	const cards = useMemo(
		() => (previous ? newCardsBetween(previous.start_date, event.start_date, umaBanners, supportBanners) : null),
		[previous, event, umaBanners, supportBanners]
	)
	if (!previous || !cards) return null
	const count = cards.umas.length + cards.supports.length
	if (count === 0) return null
	return (
		<section className="rounded-xl border border-edge bg-gray-800/60 p-3" aria-labelledby="pvp-new-cards">
			<h3 id="pvp-new-cards" className="text-sm font-semibold text-gray-100">
				<button
					type="button"
					aria-expanded={open}
					onClick={() => setOpen(!open)}
					className="flex items-center gap-1.5 transition hover:text-brand"
				>
					<ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
					New since {previous.name} ({count})
				</button>
			</h3>
			{open && (
				<div className="mt-3 flex flex-col gap-3">
					<Link to={pvpEventHref(refForRaceEvent(previous))} className="w-fit text-xs text-brand transition hover:text-brand/75">
						Open {previous.name}
					</Link>
					{cards.umas.length > 0 && (
						<div className="flex flex-wrap gap-2">
							{cards.umas.map((uma) => (
								<UmaTile key={uma.id} uma={uma} stars={0} role="" note={uma.purpose ?? ""} />
							))}
						</div>
					)}
					{cards.supports.length > 0 && (
						<div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
							{cards.supports.map((card) => (
								<SupportTile key={card.id} card={{ ...card, card_type: null, rarity: card.rarity ?? null }} note="" />
							))}
						</div>
					)}
				</div>
			)}
		</section>
	)
}
