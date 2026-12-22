/**
 * The Weekly log tab: one row a week, the BEST match of that week, since only
 * a week's best counts toward the class. Rows are added a match at a time
 * ("Add a match", by hand; a match file fills the same row), and a finished
 * week can be marked with how it left the class.
 *
 * A week with matches stored from match files unfolds into a row for each,
 * under the week's own and in its columns (date under "Week of", points under
 * "Best match", races won under "Races won"), each with its own remove. Removing one leaves
 * the week's row as it is: the row is a tally, never rebuilt from stored
 * matches (notes/team-trials-plan-2.md, "Statistics over many matches"). A
 * typed match leaves no row of its own, so a typed week has nothing to list.
 *
 * Each week has the player's note, typed on a line of its own under the
 * week's row (NoteBox.tsx: saved once the typing pauses). Not a column: the
 * table already fills its card at full width, and a note wants room to read.
 * Each week is its own row group (<tbody>: its row, its note, its matches),
 * striped by week, so the note sits on its week's colour. An API older than
 * notes sends none, and no note line is drawn.
 *
 * The rules (which week a moment is in, what one more match does to a row)
 * are utils/teamTrialsWeeks.ts; this file only draws and sends.
 */

import { useMemo, useState, type ReactNode } from "react"
import { ChevronDown, Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { failureText } from "../../services/galleryQueries"
import { useRemoveTrialsMatch, useRemoveTrialsWeek, useSaveTrialsWeek } from "../../services/teamTrialsQueries"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { StoredMatch, TrialsWeek, TrialsWeekEnd, TrialsWeeksPayload } from "../../types/teamTrials"
import { formatDate } from "../../utils/dateFormat"
import { matchPlayedText } from "../../utils/teamTrialsMatch"
import { formatPoints } from "../../utils/teamTrialsRating"
import { RACES_PER_MATCH, addMatch, weekEndChoices, weekEndText, weekInput, type LoggedMatch } from "../../utils/teamTrialsWeeks"
import { Chip, GameButton, Gauge } from "./gamePieces"
import { MatchWindow, type MatchRunner } from "./MatchWindow"
import { NoteBox } from "./NoteBox"
import { RoundPortrait } from "./RoundPortrait"

/** An empty cell, per the site's copy rule: an en dash. */
const BLANK = "–"
/** The table's columns, for the note line that spans them all. */
const COLUMNS = 9

const END_TONE: Record<TrialsWeekEnd, string> = { "": "", up: "good", stayed: "", down: "warn" }

export function WeeklyLog({ log, status, onRetry, umasById, runners, classNames, className, matches, tools }: {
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
	/** The account's stored matches, newest first; undefined while they load. */
	matches?: StoredMatch[]
	/** More buttons for the card's head (the match file reader). */
	tools?: ReactNode
}) {
	const [adding, setAdding] = useState(false)
	// The weeks whose match lists are open, by week_start.
	const [unfolded, setUnfolded] = useState<string[]>([])
	const save = useSaveTrialsWeek()
	const remove = useRemoveTrialsWeek()
	const removeMatch = useRemoveTrialsMatch()

	// Stored matches by the week they count in, newest first as the API sends them.
	const matchesByWeek = useMemo(() => {
		const byWeek = new Map<string, StoredMatch[]>()
		for (const match of matches ?? []) byWeek.set(match.week_start, [...(byWeek.get(match.week_start) ?? []), match])
		return byWeek
	}, [matches])
	const toggle = (week: string) => setUnfolded((open) => (open.includes(week) ? open.filter((each) => each !== week) : [...open, week]))

	const weeks = log?.weeks ?? []
	const best = Math.max(1, ...weeks.map((week) => week.best_score))
	// The API keeps notes: its weeks carry the field (an older one's never do).
	const notesOn = weeks.some((week) => week.note !== undefined)
	const refused = (error: unknown) => toast.error(failureText(error, "That didn't save. Try again in a moment."))

	const add = (week: string, match: LoggedMatch) => {
		const existing = weeks.find((entry) => entry.week_start === week) ?? null
		save.mutate({ week, row: addMatch(existing, match) }, { onSuccess: () => setAdding(false), onError: refused })
	}
	const setEnded = (week: TrialsWeek, ended: TrialsWeekEnd) => {
		save.mutate({ week: week.week_start, row: { ...weekInput(week), ended } }, { onError: refused })
	}
	const setNote = (week: TrialsWeek, note: string) => {
		save.mutate({ week: week.week_start, row: { ...weekInput(week), note } }, { onError: refused })
	}
	const removeWeek = (week: TrialsWeek) => {
		remove.mutate(week.week_start, {
			onError: refused,
			onSuccess: () =>
				toast(`Week of ${formatDate(week.week_start)} removed`, {
					// The row went whole, so Undo sends it back whole, its note too.
					action: {
						label: "Undo",
						onClick: () =>
							save.mutate(
								{ week: week.week_start, row: { ...weekInput(week), ...(week.note !== undefined ? { note: week.note } : {}) } },
								{ onError: refused }
							),
					},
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
								<th className="wide g-log__bar" />
								<th className="num">Races won</th>
								<th className="wide num g-log__count">Matches logged</th>
								<th>Top runner in it</th>
								<th>Week ended</th>
								<th>
									<span className="sr-only">Remove</span>
								</th>
							</tr>
						</thead>
						{weeks.map((week) => {
							const top = week.top_uma != null ? umasById.get(week.top_uma) : undefined
							const date = formatDate(week.week_start)
							const stored = matchesByWeek.get(week.week_start) ?? []
							const open = stored.length > 0 && unfolded.includes(week.week_start)
							return (
								<tbody key={week.week_start}>
									<tr>
										<th scope="row">
											<span className="g-log__week">
												{date}
												{stored.length > 0 && (
													<button
														type="button"
														className="g-log__fold"
														aria-expanded={open}
														aria-label={`Matches in the week of ${date}`}
														onClick={() => toggle(week.week_start)}
													>
														<ChevronDown aria-hidden="true" />
													</button>
												)}
											</span>
										</th>
										<td>{week.class_name || BLANK}</td>
										<td className="num">
											<b className="g-fig">
												<b>{formatPoints(week.best_score)}</b>
											</b>
										</td>
										<td className="wide g-log__bar">
											<Gauge percent={(week.best_score / best) * 100} />
										</td>
										<td className="num">{week.races_won != null ? `${week.races_won} of ${RACES_PER_MATCH}` : BLANK}</td>
										<td className="wide num g-log__count">{week.matches}</td>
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
									{notesOn && (
										<tr className="g-log__noterow">
											<td colSpan={COLUMNS}>
												{/* "Note" in sight, so an empty box says what it's for; the box's own name says which week. */}
												<label className="g-log__noteline">
													<span>Note</span>
													<NoteBox
														value={week.note ?? ""}
														wait
														rows={1}
														label={`Note on the week of ${date}`}
														onSave={(note) => setNote(week, note)}
													/>
												</label>
											</td>
										</tr>
									)}
									{open &&
										stored.map((match, at) => {
											const played = matchPlayedText(new Date(match.played_at).getTime())
											// One cell per header, in the header's order, with the same `wide`
											// cells (and their names), so a narrow card hides the same columns here as above.
											return (
												<tr key={match.id} className="g-log__match" data-last={at === stored.length - 1 ? "" : undefined}>
													<td>{played}</td>
													<td />
													<td className="num">
														<b>{formatPoints(match.score)}</b>
													</td>
													<td className="wide g-log__bar" />
													<td className="num">
														{match.races_won} of {RACES_PER_MATCH}
													</td>
													<td className="wide g-log__count" />
													<td />
													<td />
													<td className="num">
														<button
															type="button"
															className="g-log__del"
															aria-label={`Remove the match of ${played}`}
															disabled={removeMatch.isPending}
															onClick={() => removeMatch.mutate(match.id, { onError: refused })}
														>
															<Trash2 aria-hidden="true" />
														</button>
													</td>
												</tr>
											)
										})}
								</tbody>
							)
						})}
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
