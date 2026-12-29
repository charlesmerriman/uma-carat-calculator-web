import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Dices } from "lucide-react"
import type { BannerResources } from "../../../hooks/bannerResources"
import type { OwnedCopies } from "../../../hooks/useOwnedCopies"
import { projectBannerResources } from "../../../hooks/useBannerResources"
import { useCalculatorData } from "../../../services/CalculatorContext"
import { plannedBannerTimeline } from "../../../utils/bannerHelpers"
import { formatDate } from "../../../utils/dateFormat"
import { percentText, planOdds, readRun, type PlanOdds } from "../../../utils/planLuck"
import { freeCaratsAtEnd, isScoutRow, planRows, plannedAsPlayed, playRow, type PlanRow } from "../../../utils/planRun"
import { GalleryModal } from "../../pvp/gallery/GalleryModal"
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../../pvp/gallery/galleryStyles"
import { RunArt } from "./RunArt"
import { ResultArt, RunCards, ScoutArt } from "./RunCards"
import { RunLine } from "./RunLine"
import { SharePlanRunButton } from "./SharePlanRunButton"
import { PLAN_RESULTS } from "./planResults"
import { extremesOf, isUmaRow, type FinishedRun } from "./planRunView"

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
 */

/** A banner's turn while the run plays, and the longest a whole plan may take. */
const TURN_MS = 450
const WHOLE_RUN_MS = 6000

const wantsLessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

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
	const [odds, setOdds] = useState<PlanOdds | null>(null)
	const [run, setRun] = useState<FinishedRun | null>(null)
	const [shown, setShown] = useState(0)
	/** The run, once its last banner has played. */
	const finished = run && shown >= rows.length ? run : null

	const topRef = useRef<HTMLDivElement>(null)

	const runAgain = (withOdds: PlanOdds) => {
		setRun(play(rows, withOdds))
		setShown(wantsLessMotion() ? rows.length : 0)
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

	useEffect(() => {
		if (!run || shown >= rows.length) return
		const turn = setTimeout(() => setShown(shown + 1), Math.min(TURN_MS, WHOLE_RUN_MS / rows.length))
		return () => clearTimeout(turn)
	}, [run, shown, rows.length])

	const title = `Simulated: ${planName ?? "Your plan"}`
	const result = finished && PLAN_RESULTS[finished.reading.result]
	const place = finished && percentText(finished.reading.place)
	const extremes = run && odds ? extremesOf(run.plays, odds) : null
	const current = rows[Math.min(shown, rows.length - 1)]

	return (
		<GalleryModal wide title={title} onClose={onClose}>
			<div ref={topRef} className="flex flex-col gap-5">
				{finished && result && place ? (
					<Header art={<ResultArt run={finished} best={extremes?.best ?? null} sizes={{ uma: "w-full", support: UPRIGHT }} className="text-base sm:text-xl" />}>
						<h3 className="font-display text-2xl leading-tight font-bold tracking-tight text-gray-50 sm:text-4xl">{result.name}</h3>
						<p className="mt-1.5 text-sm text-gray-300 sm:text-base">{result.line(finished.reading)}</p>
						<p className="mt-3 text-base font-semibold text-gray-100 sm:text-lg">
							{place.lead}{" "}
							<span className="font-display text-xl font-bold tabular-nums text-brand sm:text-2xl">{place.percent}</span>{" "}
							<span className="whitespace-nowrap">of runs</span>
						</p>
					</Header>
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
						<RunLine plays={run.plays} odds={odds} extremes={extremes} shown={shown} />
						{finished && (
							<div className="grid grid-cols-3 gap-2 sm:gap-3">
								<Fact label="Cards" value={`${finished.reading.came} of ${odds.cardCount}`} note={`${odds.averageCards.toFixed(1)} average`} />
								<Fact label="Pulls" value={finished.reading.pulls} note={planned(rows.reduce((sum, row) => sum + row.run.pulls.length, 0))} />
								{finished.caratsLeft !== null && plannedCarats !== null && (
									<Fact label="Carats left" value={finished.caratsLeft} note={planned(plannedCarats)} short={finished.caratsLeft < 0} />
								)}
							</div>
						)}
						<RunCards plays={run.plays} shown={shown} />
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
					<button type="button" className={`${SECONDARY_BUTTON} ml-auto h-11 min-w-24`} disabled={!run} onClick={() => setShown(rows.length)}>
						Skip
					</button>
				)}
			</div>
		</GalleryModal>
	)
}

const planned = (count: number) => `${count.toLocaleString()} planned`

const startDay = ({ banner }: PlanRow) => {
	const start = plannedBannerTimeline(banner)?.start_date
	return start && formatDate(start)
}

/** The top of the window, one height whoever is in it, so the line under it stays put. */
function Header({ art, children }: { art: ReactNode; children: ReactNode }) {
	return (
		<div className="flex min-h-32 items-center gap-4 pt-3 sm:min-h-42 sm:gap-6">
			<div className="w-24 shrink-0 sm:w-36">{art}</div>
			<div className="min-w-0">{children}</div>
		</div>
	)
}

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
