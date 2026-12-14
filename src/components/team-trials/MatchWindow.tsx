/**
 * "Add a match": one match typed in by hand, for the Weekly log. The week it
 * goes to, its points, and optionally the races won and who scored most.
 *
 * It only collects the match. What the match does to the week's row (count
 * it, and replace the best only when it beat it) is `addMatch`, and the one
 * line under the points says which of the two will happen.
 */

import { useState } from "react"
import { Plus } from "lucide-react"
import type { TrialsWeek } from "../../types/teamTrials"
import { formatDate } from "../../utils/dateFormat"
import { formatPoints } from "../../utils/teamTrialsRating"
import { MATCH_SCORE_MAX, RACES_PER_MATCH, classNumber, recentWeeks, type LoggedMatch } from "../../utils/teamTrialsWeeks"
import { GameButton, GameWindow } from "./gamePieces"

/** A runner "Top runner" can name: a trainee's id and her name. */
export interface MatchRunner {
	id: number
	name: string
}

/** How far back a match can be logged from here. Older weeks are rarely remembered. */
const WEEKS_OFFERED = 8

/** Digits only, capped: a typed "512,640" or "512640" both read as 512640. Empty is null. */
function readPoints(text: string): number | null {
	const digits = text.replace(/\D/g, "").slice(0, 7)
	return digits === "" ? null : Math.min(MATCH_SCORE_MAX, Number(digits))
}

export function MatchWindow({ thisWeek, weeks, runners, classNames, className, saving, onAdd, onClose }: {
	thisWeek: string
	weeks: TrialsWeek[]
	runners: MatchRunner[]
	classNames: string[]
	className: string | null
	saving: boolean
	onAdd: (week: string, match: LoggedMatch) => void
	onClose: () => void
}) {
	// The account's class by the game's own name: the calculator's "Class 5.5" is Class 5 here.
	const ownNumber = classNumber(className)
	const ownClass = ownNumber != null ? classNames.find((name) => classNumber(name) === ownNumber) ?? "" : ""

	const [week, setWeek] = useState(thisWeek)
	const [played, setPlayed] = useState(ownClass)
	const [points, setPoints] = useState("")
	const [won, setWon] = useState("")
	const [top, setTop] = useState("")
	const [topPoints, setTopPoints] = useState("")

	const row = weeks.find((entry) => entry.week_start === week) ?? null
	const score = readPoints(points)

	const add = () => {
		if (score == null) return
		onAdd(week, {
			score,
			racesWon: won === "" ? null : Number(won),
			topUma: top === "" ? null : Number(top),
			topScore: top === "" ? null : readPoints(topPoints),
			className: played,
		})
	}

	return (
		<GameWindow
			title="Add a match"
			onClose={onClose}
			foot={
				<>
					<GameButton icon={Plus} go small disabled={score == null || saving} onClick={add}>
						Add match
					</GameButton>
					<GameButton small onClick={onClose}>
						Cancel
					</GameButton>
				</>
			}
		>
			<div className="g-dialog__body g-matchform">
				<label className="g-field">
					Week
					<select className="g-input" aria-label="Week" value={week} onChange={(change) => setWeek(change.target.value)}>
						{recentWeeks(thisWeek, WEEKS_OFFERED).map((monday) => (
							<option key={monday} value={monday}>
								{monday === thisWeek ? "This week" : `Week of ${formatDate(monday)}`}
							</option>
						))}
					</select>
				</label>
				{/* A week that already has a class keeps it: the row is one week in one class. */}
				{!row?.class_name && (
					<label className="g-field">
						Class
						<select className="g-input" aria-label="Class" value={played} onChange={(change) => setPlayed(change.target.value)}>
							<option value="">Not set</option>
							{classNames.map((name) => (
								<option key={name} value={name}>
									{name}
								</option>
							))}
						</select>
					</label>
				)}
				<label className="g-field">
					Match points
					<input
						className="g-input"
						inputMode="numeric"
						aria-label="Match points"
						value={points}
						onChange={(change) => setPoints(change.target.value.replace(/[^\d,]/g, ""))}
						onBlur={() => setPoints(score != null ? formatPoints(score) : "")}
					/>
				</label>
				{row && score != null && (
					<p className="g-names">
						{score > row.best_score
							? `A new best for the week, over ${formatPoints(row.best_score)}.`
							: `The week's best stays ${formatPoints(row.best_score)}.`}
					</p>
				)}
				<label className="g-field">
					Races won
					<select className="g-input" aria-label="Races won" value={won} onChange={(change) => setWon(change.target.value)}>
						<option value="">Not set</option>
						{Array.from({ length: RACES_PER_MATCH + 1 }, (_, count) => (
							<option key={count} value={count}>
								{count} of {RACES_PER_MATCH}
							</option>
						))}
					</select>
				</label>
				{runners.length > 0 && (
					<label className="g-field">
						Top runner
						<select className="g-input" aria-label="Top runner" value={top} onChange={(change) => setTop(change.target.value)}>
							<option value="">Not set</option>
							{runners.map((runner) => (
								<option key={runner.id} value={runner.id}>
									{runner.name}
								</option>
							))}
						</select>
					</label>
				)}
				{top !== "" && (
					<label className="g-field">
						Her points
						<input
							className="g-input"
							inputMode="numeric"
							aria-label="Her points"
							value={topPoints}
							onChange={(change) => setTopPoints(change.target.value.replace(/[^\d,]/g, ""))}
							onBlur={() => {
								const read = readPoints(topPoints)
								setTopPoints(read != null ? formatPoints(read) : "")
							}}
						/>
					</label>
				)}
			</div>
		</GameWindow>
	)
}
