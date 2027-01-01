import { Link } from "react-router-dom"
import { timelineFocusHref } from "../../utils/timelineFocus"
import { formatDate } from "../../utils/dateFormat"
import type { RaceBatch } from "../../utils/dailyLegendRaces"
import type { MarkedLine, StarPieceActions } from "../../hooks/useStarPieces"
import { Face, Ready, UmaName } from "./parts"
import { Mover, PiecesField } from "./PiecesField"

const DAY_MS = 86_400_000
/** A row's height: the two halves of the chart are separate columns, so it is fixed. */
const ROW = 42
/** The part of the line of time a day may stand in and still have room for its words at the right. */
const ROOM_FOR_WORDS = 0.84

/**
 * The marked umas on one line of time, in the player's order: what each has and
 * needs at the left, and at the right a bar over the days whose race is hers,
 * then the day she is ready. The batches still to come are the dated columns.
 *
 * `picture` is the shared picture's: words where the page has fields and links.
 */
export function MarkedChart({ lines, batches, oshiIds, now, actions, picture = false }: {
	lines: MarkedLine[]
	/** Every batch, whatever the page is narrowed to. */
	batches: RaceBatch[]
	oshiIds: ReadonlySet<number>
	now: Date
	/** Null when the API can't keep Star Pieces: her name and when her race is out. */
	actions: StarPieceActions | null
	picture?: boolean
}) {
	const ahead = batches.flatMap((batch) => (batch.state === "coming" && batch.start ? [{ batch, start: batch.start }] : []))
	// Where each line's words stand: the day she is ready, or the day her race comes out.
	const wordsAt = ({ estimate, batch }: MarkedLine) => estimate.done ?? (batch.state === "coming" ? batch.start : null)
	const from = now.getTime()
	const to = Math.max(
		(ahead.at(-1)?.start.getTime() ?? from) + 120 * DAY_MS,
		...lines.map((line) => from + ((wordsAt(line)?.getTime() ?? from) - from) / ROOM_FOR_WORDS)
	)
	const at = (date: Date | null) => `${Math.max(0, (((date?.getTime() ?? from) - from) / (to - from)) * 100)}%`

	return (
		<section aria-labelledby={picture ? undefined : "legend-races-marked"} className={`card-panel ${picture ? "overflow-hidden" : "overflow-x-auto [scrollbar-width:thin]"}`}>
			<div className="grid min-w-[66rem] grid-cols-[25rem_minmax(0,1fr)]">
				<div className="sticky left-0 z-10 border-r border-edge bg-[var(--card-fill)]">
					<div className="flex h-12 items-center px-3">
						<h2 id={picture ? undefined : "legend-races-marked"} className="section-heading">Marked</h2>
					</div>
					<ol>
						{lines.map((line, index) => (
							<li key={line.uma.id} data-marked={picture ? undefined : line.uma.id} className="flex items-center gap-2 border-t border-edge px-2 pt-1" style={{ height: ROW }}>
								{actions && !picture && <Mover line={line} actions={actions} first={index === 0} last={index === lines.length - 1} />}
								<Face uma={line.uma} oshiIds={oshiIds} className="w-8 shrink-0" />
								<span className="min-w-0 flex-1"><UmaName uma={line.uma} oshi={oshiIds.has(line.uma.id)} look="chart" plain={picture} /></span>
								{actions && (picture ? (
									<span className="text-sm whitespace-nowrap text-gray-300 tabular-nums">
										<b className="text-gray-50">{line.estimate.now ?? "–"}</b> / {line.goal ?? "–"}
									</span>
								) : (
									<PiecesField line={line} actions={actions} />
								))}
							</li>
						))}
					</ol>
				</div>
				<div className="relative overflow-hidden">
					{ahead.map(({ batch, start }) => {
						const words = (
							<>
								<b className="block text-gray-100">{batch.release.name.replace(" Anniversary", "")}</b>
								<span className="text-[0.6875rem] text-gray-400">{formatDate(batch.release.start_date)}</span>
							</>
						)
						const box = "block pt-1.5 pl-1.5 text-xs leading-4 whitespace-nowrap"
						return (
							<div key={batch.release.id} data-batch-line="" className="absolute inset-y-0 border-l border-dashed border-gray-600" style={{ left: at(start) }}>
								{picture || batch.release.banner_timeline === null ? <span className={box}>{words}</span> : (
									<Link
										to={timelineFocusHref({ kind: "banner", id: batch.release.banner_timeline })}
										title="On the Timeline"
										className={`${box} rounded outline-none hover:text-brand focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand`}
									>
										{words}
									</Link>
								)}
							</div>
						)
					})}
					<div className="h-12" />
					<ol aria-label="When each is ready">
						{lines.map((line) => (
							<li key={line.uma.id} data-marked={picture ? undefined : line.uma.id} className="relative border-t border-edge" style={{ height: ROW }}>
								<span className="sr-only">{line.uma.name}: </span>
								{line.estimate.runs.map(([start, end]) => (
									<span
										key={start.getTime()}
										data-days=""
										className="absolute top-3 h-4.5 rounded border border-legend-race/70 bg-legend-race/20"
										style={{ left: at(start), width: `calc(${at(end)} - ${at(start)})` }}
									/>
								))}
								<span
									data-days=""
									className="absolute top-0 flex items-center bg-[var(--card-fill)] pr-1 pl-2 text-xs whitespace-nowrap"
									style={{ left: at(wordsAt(line)), height: ROW - 2 }}
								>
									<Ready line={line} now={now} />
								</span>
							</li>
						))}
					</ol>
				</div>
			</div>
		</section>
	)
}
