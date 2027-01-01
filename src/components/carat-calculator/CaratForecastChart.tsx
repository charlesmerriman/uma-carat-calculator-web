import type React from "react"
import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { OguriLoading } from "../OguriLoading"
import { useXrayOn } from "../../hooks/useAdminTarget"
import { selectAdminTarget } from "../admin/adminSelection"
import { AlertTriangle, ArrowDownToLine, ArrowUpToLine, ChevronDown } from "lucide-react"
import { useCalculatorData } from "../../services/CalculatorContext"
import type { BannerResources } from "../../hooks/bannerResources"
import type { BackgroundSpend } from "../../hooks/useBannerResources"
import { createIncomeProjection, projectionWalkOrder, rememberIncome } from "../../utils/incomeProjection"
import {
	buildCaratForecast,
	buildPullBars,
	buildPullSeries,
	buildShardSeries,
	buildSkipMarkers,
	formatCarats,
} from "../../utils/caratForecast"
import type { ForecastMarker } from "../../utils/caratForecast"
import { shownCarats } from "../../utils/bannerRowFigures"
import { plannedBannerTarget, plannedBannerTimeline, plannedCountDate } from "../../utils/bannerHelpers"
import { upcomingSkippedRaces } from "../../utils/raceParticipation"
import { PULLS_PER_PITY_COPY } from "../../utils/probabilityCalculations"
import { bookSource, dayRewards, incomeSource, shardSource, type DayCut } from "../../utils/dayRewards"
import { forecastEvents } from "../../utils/forecastEvents"
import { buildHintBookSeries, heldHintBooks, hintBookPayouts } from "../../utils/hintBooks"
import { createUncapCount } from "../../utils/uncapCrystals"
import { addUtcDays, endOfUtcDay, utcDaysBetween } from "../../utils/utcDates"
import ForecastDay from "./ForecastDay"
import ForecastRange, { SHORTEST_DAYS } from "./ForecastRange"
import { loadForecastPlot } from "./loadForecastPlot"
import type { ForecastUnit } from "./ForecastPlot"
import type { ForecastPosition } from "../../hooks/useForecastPosition"
import { scrollBehavior, useNormalMotion } from "../../services/motionStore"

/**
 * THE FORECAST: free carats from today to past the last planned banner,
 * dropping at each banner by what its pulls spend. The same plan can be read as
 * pulls, as uncap crystals and what the reserved copies take of them, or as the
 * hint books held each day.
 *
 * The data is utils/caratForecast, built from the engine's own `incomeTo` and
 * the rows' own results, so every dot on the line is the number its row shows.
 * This file only draws it.
 *
 * TWO FILES, ONE CHART
 * --------------------
 * This file is the chart's frame: the data, the heading and headline, the
 * fold, the move button. The plot (ForecastPlot.tsx) is drawn with Recharts
 * and loaded lazily, in a chunk of its own, so no other page downloads the
 * library. See loadForecastPlot for the why and the early start.
 *
 * FORM, PER THE DATAVIZ RULES
 * ---------------------------
 * - A line key for each series, beside the view switch.
 * - 2px line, a 10% wash under it, hairline solid gridlines.
 * - Selective direct labels: only the line's last value. Every other figure is
 *   in the crosshair tooltip, and in the screen-reader list below the chart
 *   (the "table view"); the planner rows under it are the visible table.
 * - Below zero the line turns the over-budget status colour, the same token the
 *   pull field uses, and the headline says "Short by" with an icon, so the
 *   warning never rides on colour alone.
 */

/** localStorage: whether the viewer folded the chart away. Absent means open. */
const OPEN_STORAGE_KEY = "uma-planner-forecast-open"
/**
 * localStorage: the optional layers the viewer switched on, as JSON
 * (`{"paid": true}`). Absent or unreadable means every layer off.
 */
const LAYERS_STORAGE_KEY = "uma-planner-forecast-layers"

/**
 * THE OPTIONAL LAYERS (owner, 2026-10-19: "this and future changes to the
 * chart should be optional, checked on and off"). Every layer added to the
 * chart after its first release is listed here, starts OFF, and gets a
 * checkbox beside the view switch; the chart as first shipped is the
 * baseline everyone sees. A new layer is one entry here plus its drawing.
 */
const FORECAST_LAYERS = [
	{ key: "paid", label: "Paid carats", views: ["carats"], swatch: true },
	// Each banner's dot labelled with its carats (ForecastPlot's
	// CaratCountLabels). Text, not a series, so it has no line key to show.
	{ key: "counts", label: "Carat counts", views: ["carats"], swatch: false },
	// Two small charts under the plot (ForecastStrips), each with a key of its own.
	{ key: "tickets", label: "Tickets", views: ["carats"], swatch: false },
	// Anniversaries, PvP events and scenarios behind the line (ForecastEventMarks).
	{ key: "events", label: "Events", views: ["carats", "pulls", "shards", "books"], swatch: false },
	// A click picks a day, and what it pays is listed under the chart (ForecastDay).
	{ key: "days", label: "Day by day", views: ["carats", "pulls", "shards", "books"], swatch: false },
	// A slider that picks which part of a long plan is drawn (ForecastRange).
	{ key: "zoom", label: "Zoom", views: ["carats", "pulls", "shards", "books"], swatch: false },
] as const satisfies readonly { key: string; label: string; views: readonly ForecastUnit[]; swatch: boolean }[]

type LayerKey = (typeof FORECAST_LAYERS)[number]["key"]
type LayerState = Record<LayerKey, boolean>
const NO_LAYERS: LayerState = { paid: false, counts: false, tickets: false, events: false, days: false, zoom: false }

/** Zoom is offered only on a plan longer than this, about six months: a shorter one has a point a day already. */
const ZOOM_OVER_DAYS = 183

/** A stored layer set, read defensively: only known keys, only booleans. */
function readLayers(raw: string | null): LayerState {
	const layers = { ...NO_LAYERS }
	if (!raw) return layers
	try {
		const stored = JSON.parse(raw) as Record<string, unknown>
		for (const { key } of FORECAST_LAYERS) if (stored[key] === true) layers[key] = true
	} catch {
		// Unreadable: every layer off.
	}
	return layers
}

/** localStorage: the view, one of UNITS. Absent, or anything else, means carats. */
const UNIT_STORAGE_KEY = "uma-planner-forecast-unit"

const UNITS: { value: ForecastUnit; label: string }[] = [
	{ value: "carats", label: "Carats" },
	{ value: "pulls", label: "Pulls" },
	{ value: "shards", label: "Shards" },
	{ value: "books", label: "Hint Books" },
]

/**
 * How tall each view's charts are before they load, so nothing under them jumps:
 * the plot, and the SR chart (its key and 90px) under the shards view's. The
 * Hint Books view is four such charts, with an icon each and the dates below.
 */
const LOADING_HEIGHT: Record<ForecastUnit, string> = {
	carats: "h-[198px] sm:h-[248px]",
	pulls: "h-[198px] sm:h-[248px]",
	shards: "h-[304px] sm:h-[354px]",
	books: "h-[502px]",
}

/** The line keys of a view, in its legend. */
const LINE_KEYS: Record<ForecastUnit, { label: string; color: string }[]> = {
	carats: [{ label: "Free carats", color: "bg-brand" }],
	pulls: [
		{ label: "Uma pulls", color: "bg-(--color-series-uma)" },
		{ label: "Support pulls", color: "bg-(--color-series-support)" },
	],
	shards: [{ label: "SSR crystals", color: "bg-(--color-series-ssr)" }],
	// Each chart has its own.
	books: [],
}

/**
 * The plot itself, in its own chunk with Recharts. See loadForecastPlot for
 * why: Recharts is ~108 kB gzipped, and only this chart uses it, so no other
 * page should download it. Everything above the plot (the heading, the
 * headline, the move button) stays in the page's file and renders at once.
 */
const ForecastPlot = lazy(loadForecastPlot)

/**
 * The part of the plan zoomed to, in days from its start (`to` is the first day
 * after it), held inside the plan: an edit can shorten it. Null for all of it.
 */
function daysOfZoom(zoom: { from: number; to: number } | null, planStart: number, planDays: number): { from: number; to: number } | null {
	if (!zoom) return null
	const at = (t: number) => utcDaysBetween(new Date(planStart), new Date(t))
	const to = Math.min(planDays, Math.max(SHORTEST_DAYS, at(zoom.to)))
	const from = Math.max(0, Math.min(at(zoom.from), to - SHORTEST_DAYS))
	return to - from >= planDays ? null : { from, to }
}

interface Shortfall {
	carats: string
	/** The banner it is short after. */
	banner: string
}

/**
 * "Short by 12,340 carats after ...", while the plan is. It leaves once
 * the line has bent clear of zero (motion/forecast/bend.css), and from then on
 * keeps its place, so the chart under it never jumps. On None it is there or it isn't.
 */
const ShortfallLine: React.FC<{ warning: Shortfall | null }> = ({ warning }) => {
	const moves = useNormalMotion()
	// What it said last, for the line to say as it leaves; and whether it ever has.
	const [said, setSaid] = useState(warning)
	const [left, setLeft] = useState(false)
	if (warning && (warning.carats !== said?.carats || warning.banner !== said.banner)) setSaid(warning)
	if (!warning && said && !left) setLeft(true)
	const shown = warning ?? (moves ? said : null)
	if (!shown) return null
	return (
		<p
			className={`forecast-shortfall mt-0.5 flex items-center gap-1.5 text-xs text-gray-400 ${warning ? "" : "opacity-0"}`}
			data-covered={left ? (warning ? "no" : "yes") : undefined}
			aria-hidden={warning ? undefined : true}
		>
			<AlertTriangle
				className="h-3.5 w-3.5 shrink-0 text-(--color-pull-over)"
				aria-hidden="true"
			/>
			<span className="truncate">
				Short by <span className="font-semibold text-gray-200">{shown.carats}</span>{" "}
				carats after {shown.banner}
			</span>
		</p>
	)
}

interface CaratForecastChartProps {
	resources: BannerResources[]
	/** The daily pulls on banners outside the plan, from the same engine call. */
	backgroundSpends: BackgroundSpend[]
	/** The instant they were both worked out from: where the line starts. */
	now: Date
	/** Which slot the page put it in; names the move button's direction. */
	position: ForecastPosition
	onMove: () => void
	/** Scroll into view on mount: true when it just moved here. */
	scrollIntoViewOnMount: boolean
	/** Scroll to the banner at this index of userPlannedBannerData and flash it. */
	onSelectBanner: (index: number) => void
	className?: string
}

export const CaratForecastChart: React.FC<CaratForecastChartProps> = ({
	resources,
	backgroundSpends,
	now,
	position,
	onMove,
	scrollIntoViewOnMount,
	onSelectBanner,
	className = "",
}) => {
	const calculatorData = useCalculatorData()

	// THE CHART RUNS A BEAT BEHIND THE PLANNER. Everything it reads goes
	// through useDeferredValue as ONE bundle: on an edit, React first renders
	// the page with the previous bundle (every memo below hits its cache and
	// the memoised plot is skipped), so the rows update at once; then it
	// renders the chart with the new bundle at low priority, and throws that
	// render away if another edit arrives first. One bundle rather than one
	// deferred value per input, because `resources` is positional against
	// `userPlannedBannerData`: deferred separately, the two could be a render
	// apart and pair a row with another row's numbers.
	const liveInputs = useMemo(
		() => ({
			userStatsData: calculatorData.userStatsData,
			clubRankData: calculatorData.clubRankData,
			teamTrialsRankData: calculatorData.teamTrialsRankData,
			championsMeetingRankData: calculatorData.championsMeetingRankData,
			leagueOfHeroesRankData: calculatorData.leagueOfHeroesRankData,
			userPlannedBannerData: calculatorData.userPlannedBannerData,
			anniversaryEventData: calculatorData.anniversaryEventData,
			userPlannedPurchaseData: calculatorData.userPlannedPurchaseData,
			incomeLedger: calculatorData.incomeLedger,
			fullIncomeLedger: calculatorData.fullIncomeLedger,
			hintBookStock: calculatorData.hintBookStock,
			careerPeriods: calculatorData.careerPeriods,
			calculationConstants: calculatorData.calculationConstants,
			resources,
			backgroundSpends,
			now,
		}),
		[
			calculatorData.userStatsData,
			calculatorData.clubRankData,
			calculatorData.teamTrialsRankData,
			calculatorData.championsMeetingRankData,
			calculatorData.leagueOfHeroesRankData,
			calculatorData.userPlannedBannerData,
			calculatorData.anniversaryEventData,
			calculatorData.userPlannedPurchaseData,
			calculatorData.incomeLedger,
			calculatorData.fullIncomeLedger,
			calculatorData.hintBookStock,
			calculatorData.careerPeriods,
			calculatorData.calculationConstants,
			resources,
			backgroundSpends,
			now,
		]
	)
	const {
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		userPlannedBannerData,
		anniversaryEventData,
		userPlannedPurchaseData,
		incomeLedger,
		fullIncomeLedger,
		hintBookStock,
		careerPeriods,
		calculationConstants,
		resources: chartResources,
		backgroundSpends: chartBackgroundSpends,
		now: chartNow,
	} = useDeferredValue(liveInputs)

	// The page hands down a new click handler on every render. The plot is
	// memoised, so it gets one stable function that calls the latest handler.
	const onSelectBannerRef = useRef(onSelectBanner)
	useEffect(() => {
		onSelectBannerRef.current = onSelectBanner
	}, [onSelectBanner])
	const selectMarker = useCallback(
		(marker: ForecastMarker) => onSelectBannerRef.current(marker.index),
		[]
	)

	const projection = useMemo(() => {
		if (!userStatsData) return null
		// Remembered: the whole plan, the part zoomed to and the day view ask for
		// the same dates, and dragging the slider asks for them again each step.
		return rememberIncome(createIncomeProjection({
			userStatsData,
			clubRankData,
			teamTrialsRankData,
			championsMeetingRankData,
			leagueOfHeroesRankData,
			anniversaryEventData,
			userPlannedPurchaseData,
			incomeLedger,
			careerPeriods,
			constants: calculationConstants,
			now: chartNow,
		}))
	}, [
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		anniversaryEventData,
		userPlannedPurchaseData,
		incomeLedger,
		careerPeriods,
		calculationConstants,
		chartNow,
	])

	// The view, remembered per device, read in an effect like the rest.
	const [unit, setUnit] = useState<ForecastUnit>("carats")
	useEffect(() => {
		try {
			const stored = localStorage.getItem(UNIT_STORAGE_KEY)
			const known = UNITS.find(({ value }) => value === stored)
			// eslint-disable-next-line react-hooks/set-state-in-effect -- storage only exists after mount, as in TeamDrawerProvider
			if (known) setUnit(known.value)
		} catch {
			// Storage blocked: the carats view.
		}
	}, [])

	// THE LAYERS AND THE ZOOM. The slider moves at once and the chart follows it
	// (useDeferredValue), like the planner's edits above. Not remembered between
	// visits: the chart opens on the whole plan.
	const [layers, setLayers] = useState<LayerState>(NO_LAYERS)
	const [zoom, setZoom] = useState<{ from: number; to: number } | null>(null)
	const drawnZoom = useDeferredValue(layers.zoom ? zoom : null)

	const buildInputs = useMemo(() => {
		if (!userStatsData || !projection) return null
		return {
			projection,
			walkOrder: projectionWalkOrder(userPlannedBannerData, projection.now),
			resources: chartResources,
			backgroundSpends: chartBackgroundSpends,
			currentFreeCarats: userStatsData.current_carat || 0,
			currentPaidCarats: userStatsData.current_paid_carat || 0,
			currentUmaTickets: userStatsData.uma_ticket || 0,
			currentSupportTickets: userStatsData.support_ticket || 0,
			uncap: {
				crystals: userStatsData.ssr_crystals || 0,
				shards: userStatsData.ssr_shards || 0,
				shardsPerCrystal: calculationConstants.shards_per_crystal,
			},
		}
	}, [userStatsData, projection, userPlannedBannerData, chartResources, chartBackgroundSpends, calculationConstants])

	// The whole plan always: the heading speaks for all of it, whatever is drawn.
	const wholePlan = useMemo(() => (buildInputs ? buildCaratForecast(buildInputs) : null), [buildInputs])
	const planStart = wholePlan?.start ?? 0
	const planDays = wholePlan ? utcDaysBetween(new Date(wholePlan.start), new Date(wholePlan.end)) : 0
	const canZoom = planDays > ZOOM_OVER_DAYS
	const forecast = useMemo(() => {
		const range = canZoom ? daysOfZoom(drawnZoom, planStart, planDays) : null
		if (!buildInputs || !range) return wholePlan
		const day = (days: number) => addUtcDays(new Date(planStart), days)
		return buildCaratForecast({ ...buildInputs, view: { from: day(range.from), to: day(range.to - 1) } })
	}, [buildInputs, wholePlan, canZoom, drawnZoom, planStart, planDays])

	// Stable while the rows are, like endDateLookup below, so the memoised
	// plot is not redrawn for a render that changed nothing it shows.
	const bannerName = useCallback(
		(marker: Pick<ForecastMarker, "index">) => {
			const banner = userPlannedBannerData[marker.index]
			const target = banner ? plannedBannerTarget(banner) : null
			return target?.banner?.name ?? "a banner"
		},
		[userPlannedBannerData]
	)

	const endDateLookup = useCallback(
		(marker: ForecastMarker) => {
			const banner = userPlannedBannerData[marker.index]
			return banner ? plannedBannerTimeline(banner)?.end_date ?? null : null
		},
		[userPlannedBannerData]
	)

	const isCounted = useCallback(
		(marker: Pick<ForecastMarker, "index">) => {
			const banner = userPlannedBannerData[marker.index]
			return Boolean(banner && plannedCountDate(banner))
		},
		[userPlannedBannerData]
	)

	// Each banner's Max Pulls without free pulls, read off its row: the pulls
	// lines' dots (buildPullSeries puts each on its own kind's line).
	const pullBars = useMemo(
		() => (forecast ? buildPullBars(forecast.markers, chartResources, userPlannedBannerData) : []),
		[forecast, chartResources, userPlannedBannerData]
	)

	// The pulls view's two lines, day by day, counted the way the player's
	// settings say (owner, 2026-10-19). A missing switch (an older API) means
	// the default the engine also assumes: spend tickets, full-price paid off.
	const pullSeries = useMemo(
		() =>
			forecast && userStatsData
				? buildPullSeries(forecast, pullBars, userPlannedBannerData, {
						pullCost: calculationConstants.pull_cost_carats,
						fullPricePaidPulls: userStatsData.full_price_paid_pulls === true,
						spendTickets: userStatsData.spend_tickets_on_banners !== false,
				  })
				: [],
		[forecast, pullBars, userPlannedBannerData, userStatsData, calculationConstants]
	)

	// The shards view's SSR line and SR chart, worked out only while it is up. SR
	// is the Uncap Crystals panel's own count, from the instant the rows start at.
	const uncapCount = useMemo(
		() =>
			unit === "shards" && userStatsData
				? createUncapCount({
						userStatsData, incomeLedger, championsMeetingRankData, leagueOfHeroesRankData,
						constants: calculationConstants, now: chartNow,
				  })
				: null,
		[unit, userStatsData, incomeLedger, championsMeetingRankData, leagueOfHeroesRankData, calculationConstants, chartNow]
	)
	const shardSeries = useMemo(
		() =>
			forecast && uncapCount
				? buildShardSeries(forecast, uncapCount.uncapTo, calculationConstants.shards_per_crystal)
				: null,
		[forecast, uncapCount, calculationConstants]
	)

	// The Hint Books view, the same way: the list of payouts the Hint Books panel
	// adds up, to the plan's last day, and what is held on each day drawn.
	const bookPayouts = useMemo(
		() =>
			unit === "books" && userStatsData && projection && wholePlan
				? hintBookPayouts(
						projection.now, new Date(wholePlan.points[wholePlan.points.length - 1].t),
						incomeLedger, hintBookStock, userStatsData, calculationConstants
				  )
				: null,
		[unit, userStatsData, projection, wholePlan, incomeLedger, hintBookStock, calculationConstants]
	)
	const bookSeries = useMemo(
		() => (forecast && userStatsData && bookPayouts ? buildHintBookSeries(forecast.points, heldHintBooks(userStatsData), bookPayouts) : null),
		[forecast, userStatsData, bookPayouts]
	)

	// A red dot for each skipped Champions Meeting or League of Heroes still
	// ahead. From the FULL ledger: the one the engine reads has skipped races
	// removed, which is how a skip works (utils/raceParticipation).
	const skipMarkers = useMemo(
		() =>
			forecast && projection
				? buildSkipMarkers(
						forecast,
						upcomingSkippedRaces(fullIncomeLedger, userStatsData?.skipped_race_events, projection.racesFrom)
				  )
				: [],
		[forecast, projection, fullIncomeLedger, userStatsData]
	)

	// What the Events layer marks, inside what is drawn, so it follows the zoom. The
	// site's own calendar and not the plan's, so a skipped event is still there.
	const { championsMeetingData, leagueOfHeroesData, scenarioData } = calculatorData
	const events = useMemo(
		() =>
			layers.events && forecast
				? forecastEvents({ anniversaryEventData, championsMeetingData, leagueOfHeroesData, scenarioData }, forecast.start, forecast.end)
				: null,
		[layers.events, forecast, anniversaryEventData, championsMeetingData, leagueOfHeroesData, scenarioData]
	)

	// Admin view's X-ray: a click on the plot opens what income reached that day
	// (TraceBridge, `trace:day-<instant>`). It goes through the admin's one
	// selection store, and for a player there is no handler at all.
	const xrayOn = useXrayOn()
	const traceDay = useCallback((t: number, at: { x: number; y: number }) => {
		selectAdminTarget({ resource: "trace", id: `day-${t}`, rect: { top: at.y, left: at.x, width: 0, height: 0 } })
	}, [])

	// THE PICKED DAY (the "Day by day" layer), as the day's last instant. Null
	// until one is picked, which reads as the first: tomorrow, since today is
	// part paid and part not. Not remembered between visits.
	const [picked, setPicked] = useState<number | null>(null)
	const pickDay = useCallback((t: number) => setPicked(endOfUtcDay(new Date(t)).getTime()), [])

	useEffect(() => {
		try {
			// eslint-disable-next-line react-hooks/set-state-in-effect -- storage only exists after mount, as in TeamDrawerProvider
			setLayers(readLayers(localStorage.getItem(LAYERS_STORAGE_KEY)))
		} catch {
			// Storage blocked: every layer off.
		}
	}, [])
	const toggleLayer = (key: LayerKey) => {
		if (key === "zoom") setZoom(null)
		setLayers((was) => {
			const next = { ...was, [key]: !was[key] }
			try {
				localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(next))
			} catch {
				// Not remembered this time.
			}
			return next
		})
	}

	const chooseUnit = (next: ForecastUnit) => {
		setUnit(next)
		try {
			localStorage.setItem(UNIT_STORAGE_KEY, next)
		} catch {
			// Not remembered this time.
		}
	}

	// Folded or open, remembered per device. Read in an effect, never in the
	// initialiser: the calculator route is prerendered (frontend-ui.md).
	const [open, setOpen] = useState(true)
	useEffect(() => {
		try {
			// eslint-disable-next-line react-hooks/set-state-in-effect -- storage only exists after mount, as in TeamDrawerProvider
			if (localStorage.getItem(OPEN_STORAGE_KEY) === "false") setOpen(false)
		} catch {
			// Storage blocked: stay open, which is the default anyway.
		}
	}, [])
	const toggleOpen = () => {
		setOpen((was) => {
			try {
				localStorage.setItem(OPEN_STORAGE_KEY, String(!was))
			} catch {
				// Not remembered this time; the toggle itself still works.
			}
			return !was
		})
	}

	// From the balances' own day, never the clock: with a date set in "Balances
	// as of", the first day ahead of them may be weeks ago. A day picked before an
	// edit moved the ends is held inside them.
	// Zoomed in, only the days on the chart: the line that marks the day is on it.
	// A zoomed chart starts on the end of the day before its first, so that is one day in.
	const tomorrow = projection ? endOfUtcDay(addUtcDays(projection.today, 1)).getTime() : 0
	const firstDay = forecast && forecast !== wholePlan ? Math.max(tomorrow, endOfUtcDay(new Date(forecast.start + 1)).getTime()) : tomorrow
	const lastDay = forecast ? forecast.points[forecast.points.length - 1].t : 0
	const shownDay = Math.min(Math.max(picked ?? firstDay, firstDay), lastDay)
	// The chart's own projection, so the day and the line can't disagree.
	// The banners counted on that day, so what pays after a row was counted is listed as such.
	const day = useMemo(() => {
		if (!projection || !open || !layers.days) return null
		const cuts = (wholePlan?.markers ?? []).map(
			(marker): DayCut => ({ at: new Date(marker.t), banner: bannerName(marker), counted: isCounted(marker) })
		)
		const source = bookPayouts ? bookSource(bookPayouts) : uncapCount ? shardSource(projection, uncapCount) : incomeSource(projection)
		return dayRewards(source, new Date(shownDay), cuts)
	}, [projection, uncapCount, bookPayouts, open, layers.days, shownDay, wholePlan, bannerName, isCounted])
	const stepDay = (days: number) => setPicked(addUtcDays(new Date(shownDay), days).getTime())

	const sectionRef = useRef<HTMLElement>(null)
	useEffect(() => {
		if (!scrollIntoViewOnMount) return
		sectionRef.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() })
	}, [scrollIntoViewOnMount])

	if (!forecast || !wholePlan) return null

	// The headline: the plan's tightest moment, after the banner that causes it.
	const charged = wholePlan.markers.filter((m) => !m.excluded)
	const lowest = charged.reduce<ForecastMarker | null>(
		(low, m) => (!low || m.after < low.after ? m : low),
		null
	)
	// The paid band is drawn when it is switched on AND the plan ever holds
	// paid carats; switched on over a plan with none, there is nothing to draw.
	const showPaid = layers.paid && wholePlan.points.some((p) => p.paid > 0)
	const moveLabel = position === "top" ? "Move below banners" : "Move above banners"
	// The optional layers this view has, as checkboxes at the end of its legend.
	const layerTicks = FORECAST_LAYERS.filter(
		(layer) => (layer.views as readonly ForecastUnit[]).includes(unit) && (layer.key !== "zoom" || canZoom)
	).map((layer) => (
		<label key={layer.key} className="inline-flex cursor-pointer items-center gap-1.5 hover:text-gray-200">
			<input
				type="checkbox"
				id={`forecast-layer-${layer.key}`}
				checked={layers[layer.key]}
				onChange={() => toggleLayer(layer.key)}
				className="h-3.5 w-3.5 accent-(--color-brand)"
			/>
			{layer.swatch && <span className="h-0.5 w-3 rounded-full bg-gray-400" aria-hidden="true" />}
			{layer.label}
		</label>
	))
	const range = daysOfZoom(zoom, planStart, planDays) ?? { from: 0, to: planDays }
	// Kept as dates, not as days from today, so the part stays put when the day changes.
	const changeRange = (from: number, to: number) => {
		const at = (days: number) => addUtcDays(new Date(planStart), days).getTime()
		setZoom(to - from >= planDays ? null : { from: at(from), to: at(to) })
	}
	// Stable across renders, so memos keyed on it keep their cache.
	const endDateOf = endDateLookup

	return (
		<section
			ref={sectionRef}
			className={`card-panel overflow-hidden ${className}`}
			aria-labelledby="carat-forecast-heading"
		>
			{/* Two buttons side by side, never one inside the other: the heading
			    folds the chart, the button on the right moves it. */}
			<div className="flex items-start gap-2 pr-3">
				<button
					type="button"
					onClick={toggleOpen}
					aria-expanded={open}
					className="flex min-w-0 flex-1 items-start gap-2 py-3 pl-4 text-left"
				>
					<ChevronDown
						className={`mt-1 h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? "" : "-rotate-90"}`}
						aria-hidden="true"
					/>
					<div className="min-w-0 flex-1">
						<h2 id="carat-forecast-heading" className="section-heading">
							Forecast
						</h2>
						{/* Only a shortfall earns a line under the heading; a plan that
						    stays funded says nothing (owner, 2026-10-29: the old
						    "Lowest point" line read as clutter). */}
						<ShortfallLine
							warning={lowest && lowest.after < 0 ? { carats: formatCarats(-shownCarats(lowest.after)), banner: bannerName(lowest) } : null}
						/>
					</div>
				</button>
				<button
					type="button"
					onClick={onMove}
					title={moveLabel}
					aria-label={moveLabel}
					className="btn btn-sm mt-2.5"
				>
					{position === "top" ? (
						<ArrowDownToLine aria-hidden="true" />
					) : (
						<ArrowUpToLine aria-hidden="true" />
					)}
					{/* The icon alone on a phone, where the headline needs the room. */}
					<span className="hidden sm:inline" aria-hidden="true">
						{moveLabel}
					</span>
				</button>
			</div>
			{open && (
				<>
					{/* The view switch. Its own row under the heading, so on a phone
					    it never fights the headline for room. The legend drops below
					    it there, where the ticks need the whole width. */}
					<div className="flex flex-col items-start gap-x-3 gap-y-1.5 px-4 pb-1 sm:flex-row sm:items-center">
						<div role="group" aria-label="Chart shows" className="switch-tray shrink-0">
							{UNITS.map((option) => (
								<button
									key={option.value}
									type="button"
									aria-pressed={unit === option.value}
									onClick={() => chooseUnit(option.value)}
								>
									{option.label}
								</button>
							))}
						</div>
						{/* The legend, and the optional layers as checkboxes in it: a
						    layer's key doubles as its switch, so what is drawn and what
						    can be drawn read as one row. Line keys and no boxes, like the
						    marks. Wraps on a phone, never cut short. */}
						<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
							{LINE_KEYS[unit].map(({ label, color }) => (
								<span key={label} className="inline-flex items-center gap-1.5">
									<span className={`h-0.5 w-3 rounded-full ${color}`} aria-hidden="true" />
									{label}
								</span>
							))}
							{unit === "pulls" && <span className="text-gray-500">Free pulls not counted</span>}
							{layerTicks}
						</div>
					</div>
					{/* While the plot's chunk is still on its way, a box of the charts'
					    own height holds their place, so nothing below the chart jumps
					    when it lands. Usually it is already loaded (see loadForecastPlot). */}
					<Suspense
						fallback={<OguriLoading in="panel" className={LOADING_HEIGHT[unit]}>Loading the chart</OguriLoading>}
					>
						<ForecastPlot
							forecast={forecast}
							unit={unit}
							pullSeries={pullSeries}
							shardSeries={shardSeries}
							bookSeries={bookSeries}
							shardsPerCrystal={calculationConstants.shards_per_crystal}
							showPaid={showPaid}
							showCounts={layers.counts}
							showTickets={layers.tickets}
							skipMarkers={skipMarkers}
							events={events}
							pityPulls={PULLS_PER_PITY_COPY}
							pullCost={calculationConstants.pull_cost_carats}
							bannerName={bannerName}
							endDateOf={endDateOf}
							isCounted={isCounted}
							onSelectMarker={selectMarker}
							onPickDay={xrayOn ? traceDay : layers.days ? pickDay : undefined}
							pickedDay={day ? shownDay : null}
							zoomed={forecast !== wholePlan}
						/>
					</Suspense>
					{canZoom && layers.zoom && (
						<ForecastRange start={new Date(planStart)} days={planDays} from={range.from} to={range.to} onChange={changeRange} />
					)}
					{day && (
						<ForecastDay
							day={day}
							onPrevious={shownDay > firstDay ? () => stepDay(-1) : undefined}
							onNext={shownDay < lastDay ? () => stepDay(1) : undefined}
						/>
					)}
				</>
			)}
		</section>
	)
}

