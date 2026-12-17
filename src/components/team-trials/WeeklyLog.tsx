/**
 * The Weekly log tab: one row a week, the BEST match of that week, since only
 * a week's best counts toward the class. Rows are added a match at a time
 * ("Add a match", by hand; a match file fills the same row), and a finished
 * week can be marked with how it left the class.
 *
 * The rules (which week a moment is in, what one more match does to a row)
 * are utils/teamTrialsWeeks.ts; this file only draws and sends.
 */

import { useState, type ReactNode } from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { failureText } from "../../services/galleryQueries"
import { useRemoveTrialsWeek, useSaveTrialsWeek } from "../../services/teamTrialsQueries"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { TrialsWeek, TrialsWeekEnd, TrialsWeeksPayload } from "../../types/teamTrials"
import { formatDate } from "../../utils/dateFormat"
import { formatPoints } from "../../utils/teamTrialsRating"
import { RACES_PER_MATCH, addMatch, weekEndChoices, weekEndText, weekInput, type LoggedMatch } from "../../utils/teamTrialsWeeks"
import { Chip, GameButton, Gauge } from "./gamePieces"
import { MatchWindow, type MatchRunner } from "./MatchWindow"
import { RoundPortrait } from "./RoundPortrait"

/** An empty cell, per the site's copy rule: an en dash. */
const BLANK = "–"

const END_TONE: Record<TrialsWeekEnd, string> = { "": "", up: "good", stayed: "", down: "warn" }

export function WeeklyLog({ log, status, onRetry, umasById, runners, classNames, className, tools }: {
	/** The log as loaded; null until it is. */
	log: TrialsWeeksPayload | null
	status: "loading" | "error" | "ready"
	onRetry: () => void
	umasById: Map<number, CatalogueUma>
	/** The Current lineup's umas: who "Top runner" offers. */
	runners: MatchRunner[]
	/** The game's classes by name, lowest first ("Class 1" ... "Class 6"). */
	classNames: string[]
	/** The account's own class, the default for a new week. */
	className: string | null
	/** More buttons for the card's head (the match file reader). */
	tools?: ReactNode
}) {
	const [adding, setAdding] = useState(false)
	const save = useSaveTrialsWeek()
	const remove = useRemoveTrialsWeek()

	const weeks = log?.weeks ?? []
	const best = Math.max(1, ...weeks.map((week) => week.best_score))
	const refused = (error: unknown) => toast.error(failureText(error, "That didn't save. Try again in a moment."))

	const add = (week: string, match: LoggedMatch) => {
		const existing = weeks.find((entry) => entry.week_start === week) ?? null
		save.mutate({ week, row: addMatch(existing, match) }, { onSuccess: () => setAdding(false), onError: refused })
	}
	const setEnded = (week: TrialsWeek, ended: TrialsWeekEnd) => {
		save.mutate({ week: week.week_start, row: { ...weekInput(week), ended } }, { onError: refused })
	}
	const removeWeek = (week: TrialsWeek) => {
		remove.mutate(week.week_start, {
			onError: refused,
			onSuccess: () =>
				toast(`Week of ${formatDate(week.week_start)} removed`, {
					// The row went whole, so Undo sends it back whole.
					action: { label: "Undo", onClick: () => save.mutate({ week: week.week_start, row: weekInput(week) }, { onError: refused }) },
				}),
		})
	}

	return (
		<section className="g-card g-log" aria-label="Weekly log">
			<header className="g-log__head">
				<h2 className="g-band" data-tone="slate">
					Your best match, week by week
				</h2>
				<div>
					<GameButton icon={Plus} small disabled={status !== "ready"} onClick={() => setAdding(true)}>
						Add a match
					</GameButton>
					{tools}
				</div>
			</header>

			{status === "loading" && (
				<p className="g-empty" role="status">
					<Loader2 className="mr-2 inline h-4 w-4 animate-spin" aria-hidden="true" />
					Loading your weeks…
				</p>
			)}
			{status === "error" && (
				<p className="g-empty" role="alert">
					Your weekly log didn&apos;t load.{" "}
					<button type="button" className="g-link" onClick={onRetry}>
						Try again
					</button>
				</p>
			)}
			{status === "ready" && weeks.length === 0 && <p className="g-empty">No weeks logged yet.</p>}
			{status === "ready" && weeks.length > 0 && log && (
				<div className="g-scroll">
					<table className="g-table">
						<thead>
							<tr>
								<th>Week of</th>
								<th>Class</th>
								<th className="num">Best match</th>
								<th className="wide" style={{ width: "22%" }} />
								<th className="num">Races won</th>
								<th className="wide num">Matches logged</th>
								<th>Top runner in it</th>
								<th>Week ended</th>
								<th>
									<span className="sr-only">Remove</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{weeks.map((week) => {
								const top = week.top_uma != null ? umasById.get(week.top_uma) : undefined
								const date = formatDate(week.week_start)
								return (
									<tr key={week.week_start}>
										<th scope="row">{date}</th>
										<td>{week.class_name || BLANK}</td>
										<td className="num">
											<b className="g-fig">
												<b>{formatPoints(week.best_score)}</b>
											</b>
										</td>
										<td className="wide">
											<Gauge percent={(week.best_score / best) * 100} />
										</td>
										<td className="num">{week.races_won != null ? `${week.races_won} of ${RACES_PER_MATCH}` : BLANK}</td>
										<td className="wide num">{week.matches}</td>
										<td>
											{top ? (
												<span className="g-runner">
													<RoundPortrait size="xs" src={top.portrait ?? top.image} trained={top.trained_icon} />
													<span>
														<b>{top.name}</b>
														{week.top_score != null && <small>{formatPoints(week.top_score)}</small>}
													</span>
												</span>
											) : (
												BLANK
											)}
										</td>
										<td>
											{week.week_start === log.this_week ? (
												<Chip tone="info">Running</Chip>
											) : (
												<select
													className="g-log__end"
													data-tone={END_TONE[week.ended]}
													aria-label={`How the week of ${date} ended`}
													value={week.ended}
													onChange={(change) => setEnded(week, change.target.value as TrialsWeekEnd)}
												>
													<option value="">Not set</option>
													{weekEndChoices(week.class_name, classNames.length).map((end) => (
														<option key={end} value={end}>
															{weekEndText(end, week.class_name)}
														</option>
													))}
												</select>
											)}
										</td>
										<td className="num">
											<button type="button" className="g-log__del" aria-label={`Remove the week of ${date}`} onClick={() => removeWeek(week)}>
												<Trash2 aria-hidden="true" />
											</button>
										</td>
									</tr>
								)
							})}
						</tbody>
					</table>
				</div>
			)}

			{adding && log && (
				<MatchWindow
					thisWeek={log.this_week}
					weeks={weeks}
					runners={runners}
					classNames={classNames}
					className={className}
					saving={save.isPending}
					onAdd={add}
					onClose={() => setAdding(false)}
				/>
			)}
		</section>
	)
}
