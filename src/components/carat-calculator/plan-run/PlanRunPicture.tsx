import { percentText, type PlanOdds } from "../../../utils/planLuck"
import { PictureFooter, PictureHeadline, PictureMark } from "../../share/PictureParts"
import { PLAN_RESULTS } from "./planResults"
import type { FinishedRun, RunExtremes } from "./planRunView"
import { ResultArt, RunCards } from "./RunCards"
import { RunLine } from "./RunLine"

/**
 * A simulated run as a picture, made to be posted. "Simulated" is part of the
 * headline, as large as the rest of it, so a posted run is never taken for real
 * pulls, and for the same reason there are NO CARATS AND NO TICKETS in it
 * (notes/simulate-plan-plan.md, section 8).
 *
 * Every figure is the run's own: a row a run leaves out (a Stamp Banner) is in
 * neither Banners nor Pulls. Sizes are fixed, never a breakpoint's, so a phone
 * makes the desktop's picture.
 */
export function PlanRunPicture({ run, odds, extremes, planName, now }: {
	run: FinishedRun
	odds: PlanOdds
	extremes: RunExtremes
	/** Null leaves it out. */
	planName: string | null
	now: Date
}) {
	const result = PLAN_RESULTS[run.reading.result]
	const place = percentText(run.reading.place)
	const figures = [
		["Cards", `${run.reading.came} of ${odds.cardCount}`],
		["Pulls", run.reading.pulls.toLocaleString()],
		["Banners", run.plays.length.toLocaleString()],
	]
	return (
		<div className="share-picture relative w-[960px] overflow-hidden text-gray-100">
			<div className="share-picture-track" />
			<header className="relative flex items-start justify-between gap-8 px-10 pt-9">
				<div className="min-w-0">
					<PictureHeadline>Simulated: {result.name}</PictureHeadline>
					<p className="mt-2 text-[19px] text-gray-300">{result.line(run.reading)}</p>
				</div>
				<PictureMark />
			</header>
			<div className="relative mt-10 flex items-center gap-9 px-10">
				<div className="shrink-0">
					<ResultArt run={run} best={extremes.best} sizes={{ uma: "w-[230px]", support: "w-[180px]" }} className="text-[26px]" />
				</div>
				<div className="min-w-0 flex-1">
					<p className="text-[24px] font-semibold">
						{place.lead}{" "}
						<span className="font-display text-[56px] leading-none font-bold tabular-nums text-brand">{place.percent}</span>{" "}
						<span className="whitespace-nowrap">of runs</span>
					</p>
					<div className="mt-4"><RunLine plays={run.plays} odds={odds} extremes={extremes} big /></div>
				</div>
			</div>
			<div className="relative mt-7 flex gap-3 px-10">
				{figures.map(([label, value]) => (
					<div key={label} className="flex-1 rounded-xl border border-edge bg-(--card-fill) px-4 py-3">
						<p className="text-[13.5px] font-semibold tracking-wider text-gray-300 uppercase">{label}</p>
						<p className="font-display mt-1.5 text-[1.75rem] leading-none font-bold tabular-nums text-gray-50">{value}</p>
					</div>
				))}
			</div>
			<div className="relative mt-10 px-10"><RunCards plays={run.plays} big /></div>
			<PictureFooter lead={planName ? `${sentence(planName)} Try yours at` : "Try yours at"} now={now} />
		</div>
	)
}

/** "Main plan" becomes "Main plan."; "Let's go!" already ends. */
const sentence = (name: string) => (/[.!?]$/.test(name.trim()) ? name.trim() : `${name.trim()}.`)
