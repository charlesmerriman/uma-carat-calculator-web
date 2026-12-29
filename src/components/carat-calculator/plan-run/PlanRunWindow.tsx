import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Dices } from "lucide-react"
import type { BannerResources } from "../../../hooks/bannerResources"
import type { OwnedCopies } from "../../../hooks/useOwnedCopies"
import { projectBannerResources } from "../../../hooks/useBannerResources"
import { useCalculatorData } from "../../../services/CalculatorContext"
import { plannedBannerTimeline } from "../../../utils/bannerHelpers"
import { formatDate } from "../../../utils/dateFormat"
import { cardsOf, percentText, planOdds, readRun, type PlanOdds } from "../../../utils/planLuck"
import { copiesCame, freeCaratsAtEnd, isScoutRow, planRows, plannedAsPlayed, playRow, type PlanRow } from "../../../utils/planRun"
import { GalleryModal } from "../../pvp/gallery/GalleryModal"
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../../pvp/gallery/galleryStyles"
import { Ceremony } from "../sim-show/Ceremony"
import { CountUp } from "../sim-show/CountUp"
import { Rosette } from "../sim-show/Rosette"
import { ShowCanvas } from "../sim-show/ShowCanvas"
import { SimpleSwitch } from "../sim-show/SimpleSwitch"
import { CEREMONY_MS } from "../sim-show/revealTimes"
import { useSimple, wantsLessMotion } from "../sim-show/simulatorView"
import { FINISH_MS, turnTimes } from "../sim-show/turnTimes"
import { useShow } from "../sim-show/useShow"
import "../sim-show/simShow.css"
import { RunArt } from "./RunArt"
import { ResultArt, RunCards, ScoutArt } from "./RunCards"
import { RunLine } from "./RunLine"
import { RunParade } from "./RunParade"
import { SharePlanRunButton } from "./SharePlanRunButton"
import { PLAN_RESULTS } from "./planResults"
import { extremesOf, faceOf, isUmaRow, type FinishedRun } from "./planRunView"
import { RESULT_WEATHER } from "./resultWeather"

/**
 * "Simulate" on the planner: the whole plan run once, and how lucky that was
 * (notes/simulate-plan-plan.md). The run is utils/planRun.ts's, the luck
 * utils/planLuck.ts's; this draws them.
 *
 * THE RUN LIVES HERE AND NOWHERE ELSE. Never in the plan, the balances or the
 * pull history, and nothing is sent. "Carats left" is a second projection of a
 * copy of the rows, never a write to them, so auto-save has nothing to save.
 *
 * The plan is read once, at the press, and so are its odds, which every "Run
 * again" shares. Loaded on demand through loadPlanRun.
 *
 * TWO WAYS TO WATCH IT (sim-show/): the whole run is made at the press, and the
 * show only walks through it. `shown` is how many banners have had their turn.
 * Simple, less motion, Skip and a click anywhere all just set it to all of them.
 */

export function PlanRunWindow({ resources, now, ownedCopies, planName, onClose }: {
	/** The projection's rows, in the plan's order, and the instant they are from. */
	resources: BannerResources[]
	now: Date
	ownedCopies: OwnedCopies
	/** A guest's plan has none. */
	planName: string | null
	onClose: () => void
}) {
	const data = useCalculatorData()
	// Read once: a save coming back while the window is open must not start the run over.
	const [plan] = useState(() => ({
		rows: planRows({ ...data, constants: data.calculationConstants, resources, now, ownedCopies }),
		plannedCarats: freeCaratsAtEnd(data.userPlannedBannerData, resources, now),
		play: (rows: PlanRow[], odds: PlanOdds): FinishedRun => {
			const plays = rows.map((row) => playRow(row, Math.random))
			const played = plannedAsPlayed(data.userPlannedBannerData, plays)
			const after = projectBannerResources({ ...data, constants: data.calculationConstants, userPlannedBannerData: played })
			return { plays, reading: readRun(odds, plays), caratsLeft: freeCaratsAtEnd(played, after.rows, now) }
		},
	}))
	const { rows, plannedCarats, play } = plan
	const simple = useSimple()
	const [odds, setOdds] = useState<PlanOdds | null>(null)
	const [run, setRun] = useState<FinishedRun | null>(null)
	const [turnsShown, setShown] = useState(0)
	/** Which run this is, so a new one's line and cards start clean and never run backwards. */
	const [turn, setTurn] = useState(0)
	/** The finish's own moment, after the last banner. Cut short, or never begun, it is null. */
	const [finale, setFinale] = useState<"playing" | "over" | null>(null)
	const shown = simple ? rows.length : turnsShown
	/** The run, once its last banner has played. */
	const finished = run && shown >= rows.length ? run : null
	const extremes = run && odds ? extremesOf(run.plays, odds) : null
	const times = run && extremes
		? turnTimes(run.plays.map(({ finish }, index) => (index === extremes.best ? "best" : cardsOf(finish).some((card) => copiesCame(card) > 0) ? "came" : "none")))
		: []

	const toEnd = () => {
		setShown(rows.length)
		setFinale(null)
	}
	// Seen in Simple is seen: turning back never plays the run again.
	if (simple && run && (turnsShown < rows.length || finale !== null)) toEnd()
	useShow(run && !finished ? times[shown] : null, shown, (skipped) => {
		if (skipped) return toEnd()
		setShown(shown + 1)
		if (shown + 1 === rows.length) setFinale("playing")
	})
	const isLegend = finished?.reading.result === "protagonist"
	useShow(finished && finale === "playing" && !simple ? (isLegend ? CEREMONY_MS : FINISH_MS) : null, turn, (skipped) => setFinale(skipped ? null : "over"))

	const topRef = useRef<HTMLDivElement>(null)

	const runAgain = (withOdds: PlanOdds) => {
		setRun(play(rows, withOdds))
		setShown(simple || wantsLessMotion() ? rows.length : 0)
		setFinale(null)
		setTurn(turn + 1)
		// The button stays in reach at the end of a long plan, where the new run can't be seen.
		// Only the window's own scroller: scrollIntoView moves the dialog too, and its title out of sight.
		const scroller = topRef.current?.parentElement
		if (scroller) scroller.scrollTop = 0
	}

	useEffect(() => {
		const closed = new AbortController()
		planOdds(rows, closed.signal).then((worked) => {
			if (!worked || closed.signal.aborted) return
			setOdds(worked)
			setRun(play(rows, worked))
			setShown(wantsLessMotion() ? rows.length : 0)
		})
		return () => closed.abort()
	}, [rows, play])

	const title = `Simulated: ${planName ?? "Your plan"}`
	const result = finished && PLAN_RESULTS[finished.reading.result]
	const place = finished && percentText(finished.reading.place)
	const current = rows[Math.min(shown, rows.length - 1)]
	/** The finish drew itself in: the name, the figure and the weather. */
	const isLively = finale !== null && !simple
	const best = finished && extremes?.best != null ? finished.plays[extremes.best] : null
	const bestCard = best && faceOf(best)
	const overlay = isLively && finished && result && place && (
		<>
			{isLegend && finale === "playing" && best && bestCard && (
				<Ceremony
					at={0}
					uma={isUmaRow(best.row)}
					face={<RunArt row={best.row} id={bestCard.id} />}
					name={result.name}
					note={`${place.lead} ${place.percent} of runs`}
				/>
			)}
			<ShowCanvas key={turn} bursts={RESULT_WEATHER[finished.reading.result]} className="z-[11]" />
		</>
	)

	return (
		<GalleryModal wide title={title} onClose={onClose} action={<SimpleSwitch />} overlay={overlay}>
			<div ref={topRef} className="flex flex-col gap-5">
				{finished && result && place ? (
					<Header
						lively={isLively}
						art={
							<span className="sim-prize">
								<ResultArt run={finished} best={extremes?.best ?? null} sizes={{ uma: "w-24 sm:w-36", support: UPRIGHT }} className="text-base sm:text-xl" />
								{PRIZED.has(finished.reading.result) && <Rosette tails={false} className="sim-mark" />}
							</span>
						}
					>
						<h3 className="font-display text-2xl leading-tight font-bold tracking-tight text-gray-50 sm:text-4xl">{result.name}</h3>
						<p className="mt-1.5 text-sm text-gray-300 sm:text-base">{result.line(finished.reading)}</p>
						<p className="mt-3 text-base font-semibold text-gray-100 sm:text-lg">
							{place.lead}{" "}
							{isLively
								? <CountUp key={turn} text={place.percent} ms={FINISH_MS} className={PERCENT} />
								: <span className={PERCENT}>{place.percent}</span>}{" "}
							<span className="whitespace-nowrap">of runs</span>
						</p>
					</Header>
				) : run && current ? (
					<RunParade key={turn} plays={run.plays} shown={shown} turnMs={times[shown]}>
						<h3 className="font-display truncate text-xl leading-tight font-bold tracking-tight text-gray-50 sm:text-2xl">
							{current.run.first?.name ?? current.banner.banner_step_up?.name}
						</h3>
						<p className="mt-0.5 flex justify-center gap-3 text-sm tabular-nums text-gray-300">
							<span>{startDay(current)}</span>
							<span className="font-semibold text-gray-100">{shown + 1} of {rows.length}</span>
						</p>
					</RunParade>
				) : current && (
					<Header art={isScoutRow(current) ? <ScoutArt row={current} className="w-full text-3xl sm:text-5xl" /> : <CardArt row={current} id={current.run.first?.id} />}>
						<h3 className="font-display line-clamp-3 text-2xl leading-tight font-bold tracking-tight text-gray-50 sm:text-4xl">
							{current.run.first?.name ?? current.banner.banner_step_up?.name}
						</h3>
						<p className="mt-1.5 text-sm tabular-nums text-gray-300 sm:text-base">{startDay(current)}</p>
						<p className="mt-3 text-base font-semibold tabular-nums text-gray-100 sm:text-lg">{shown + 1} of {rows.length}</p>
					</Header>
				)}
				{run && odds && extremes ? (
					<>
						<RunLine key={turn} plays={run.plays} odds={odds} extremes={extremes} shown={shown} glide={finished ? 250 : times[shown]} />
						{/* Counting along with the run, so the boxes are there from the start and nothing under them moves at the end. */}
						<div className="grid grid-cols-3 gap-2 sm:gap-3">
							<Fact label="Cards" value={`${cameBy(run, shown)} of ${odds.cardCount}`} note={`${odds.averageCards.toFixed(1)} average`} />
							<Fact label="Pulls" value={pullsBy(run, shown)} note={planned(rows.reduce((sum, row) => sum + row.run.pulls.length, 0))} />
							{run.caratsLeft !== null && plannedCarats !== null && (
								<Fact label="Carats left" value={finished ? run.caratsLeft : "–"} note={planned(plannedCarats)} short={finished !== null && run.caratsLeft < 0} />
							)}
						</div>
						<RunCards key={`cards-${turn}`} plays={run.plays} shown={shown} faceDown={!simple} />
					</>
				) : (
					// The line's own height, for the moment the odds take.
					<div className="h-46" />
				)}
			</div>
			{/* The result, said once it is there. The turns before it are not. */}
			<p role="status" className="sr-only">
				{result && place && `${result.name}. ${place.lead} ${place.percent} of runs.`}
			</p>
			<div className="sticky -bottom-4 -mx-4 mt-5 -mb-4 flex min-h-17 gap-2 border-t border-gray-700 bg-gray-800 px-4 py-3">
				{finished && odds && extremes ? (
					<>
						<button type="button" className={`${PRIMARY_BUTTON} h-11`} onClick={() => runAgain(odds)}>
							<Dices className="h-4 w-4" aria-hidden="true" />
							Run again
						</button>
						<SharePlanRunButton run={finished} odds={odds} extremes={extremes} planName={planName} />
					</>
				) : (
					<button type="button" className={`${SECONDARY_BUTTON} ml-auto h-11 min-w-24`} disabled={!run} onClick={toEnd}>
						Skip
					</button>
				)}
			</div>
		</GalleryModal>
	)
}

/** The results that come with a prize. */
const PRIZED = new Set(["protagonist", "favorite"])

/** The chased cards that had come, and the pulls made, once this many banners have had their turn. At the end they are the reading's own. */
const cameBy = (run: FinishedRun, shown: number) =>
	run.plays.slice(0, shown).flatMap(({ finish }) => cardsOf(finish)).filter((card) => copiesCame(card) > 0).length
const pullsBy = (run: FinishedRun, shown: number) => run.plays.slice(0, shown).reduce((sum, { pulls }) => sum + pulls.length, 0)

const planned = (count: number) => `${count.toLocaleString()} planned`

const startDay = ({ banner }: PlanRow) => {
	const start = plannedBannerTimeline(banner)?.start_date
	return start && formatDate(start)
}

/** The top of the window, one height whoever is in it, so the line under it stays put. */
function Header({ art, lively = false, children }: { art: ReactNode; lively?: boolean; children: ReactNode }) {
	return (
		<div data-lively={lively ? "" : undefined} className="sim-result flex min-h-46 items-center gap-4 sm:gap-6">
			<div className="w-24 shrink-0 sm:w-36">{art}</div>
			<div className="min-w-0">{children}</div>
		</div>
	)
}

const PERCENT = "font-display text-xl font-bold tabular-nums text-brand sm:text-2xl"
const UPRIGHT = "w-20 sm:w-28"

function CardArt({ row, id }: { row: PlanRow; id: number | undefined }) {
	return id === undefined ? null : <RunArt row={row} id={id} className={isUmaRow(row) ? "w-full" : UPRIGHT} />
}

function Fact({ label, value, note, short = false }: { label: string; value: number | string; note: string; short?: boolean }) {
	return (
		<div className="min-w-0 rounded-lg border border-edge bg-(--card-fill) px-2.5 py-2 tabular-nums sm:px-3">
			<p className="text-xs font-semibold text-gray-300">{label}</p>
			<p className={`font-display mt-0.5 text-lg font-bold sm:text-xl ${short ? "text-pull-over" : "text-gray-50"}`}>{value.toLocaleString()}</p>
			<p className="text-xs text-gray-300">{note}</p>
		</div>
	)
}
