/**
 * Train next, "From your last match": the read match as a banner (its points
 * and the five races) and one card per runner, the lowest scorer first, with
 * the base points she did not take and why (utils/teamTrialsReview.ts). The
 * match's top scorer wears the game's MVP medal (topScorer).
 *
 * A card's two buttons act on the board, so they are drawn only while her
 * veteran still holds a place in the Current lineup.
 */

import { useState } from "react"
import { ChevronDown, ChevronsUp, CircleAlert, Route, Sparkles, Star, Zap, type LucideIcon } from "lucide-react"
import type { TrialsPlace, TrialsRaces } from "../../types/teamTrials"
import type { TrialsMatch } from "../../utils/gameImport/umadumpTeamTrials"
import { matchPlayedText, ordinal } from "../../utils/teamTrialsMatch"
import { TRIALS_RACES, formatPoints } from "../../utils/teamTrialsRating"
import { topScorer, type ReviewLineKind, type ReviewRow } from "../../utils/teamTrialsReview"
import { RACES_PER_MATCH } from "../../utils/teamTrialsWeeks"
import { gradeLabel } from "../../utils/veteranGrade"
import { GameButton, Gauge } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"

/** How many cards show before "Show all". */
const FIRST_SHOWN = 6

const LINE_LOOK: Record<ReviewLineKind, { icon: LucideIcon; tone: string }> = {
	unique: { icon: Sparkles, tone: "unique" },
	gold: { icon: Star, tone: "gold" },
	white: { icon: CircleAlert, tone: "white" },
	position: { icon: Route, tone: "pos" },
	start: { icon: Zap, tone: "pos" },
}

/** Where her veteran stands in the Current lineup now, if she still does. */
function placeOf(row: ReviewRow, current: TrialsRaces): TrialsPlace | null {
	if (!row.veteran) return null
	for (const race of TRIALS_RACES) {
		const index = current[race.key].findIndex((slot) => slot?.trained_uma === row.veteran?.id)
		if (index >= 0) return { race: race.key, index }
	}
	return null
}

function Card({ row, order, top, mvp, place, onStronger, onOpen }: {
	row: ReviewRow
	order: number
	/** The match's highest scorer's points: what every gauge is drawn against. */
	top: number
	/** She is the match's top scorer (topScorer) and wears the game's MVP medal. */
	mvp: boolean
	place: TrialsPlace | null
	onStronger: (place: TrialsPlace) => void
	onOpen: (place: TrialsPlace) => void
}) {
	const { runner, uma } = row
	const name = uma?.name ?? "Unknown uma"
	return (
		<section className="g-card g-review" aria-label={name}>
			<header className="g-review__head">
				<span className="g-review__n">{order}</span>
				<RoundPortrait
					size="md"
					src={uma?.portrait ?? uma?.image}
					trained={uma?.trained_icon}
					ace={row.index === 0}
					mvp={mvp}
					grade={row.veteran ? gradeLabel(row.veteran.rank_grade) : null}
					style={runner.style ?? undefined}
				/>
				<div className="g-review__who">
					<h3>{name}</h3>
					<p>
						{row.race.label} · finished {ordinal(runner.place)}
						{row.fired != null && ` · ${row.fired} of ${row.owned} skills fired`}
					</p>
					<Gauge percent={(runner.total / top) * 100} />
				</div>
				<div className="g-review__pts">
					<b>{formatPoints(runner.total)}</b>
					<small>points</small>
				</div>
			</header>
			<div className="g-split">
				<div className="g-box">
					<small>Placing</small>
					<b>{formatPoints(row.placing)}</b>
				</div>
				<div className="g-box">
					<small>Skills</small>
					<b>{formatPoints(row.skills)}</b>
				</div>
				<div className="g-box">
					<small>Start, position</small>
					<b>{formatPoints(row.startAndPosition)}</b>
				</div>
			</div>
			{row.left.length > 0 ? (
				<ul className="g-lines">
					{row.left.map((line) => {
						const { icon: Icon, tone } = LINE_LOOK[line.kind]
						return (
							<li key={line.title}>
								<span className="g-dot" data-tone={tone}>
									<Icon aria-hidden="true" />
								</span>
								<span className="g-lines__text">
									<b>{line.title}</b>
									{line.note && <small>{line.note}</small>}
								</span>
								<em>{formatPoints(line.points)}</em>
							</li>
						)
					})}
				</ul>
			) : (
				<p className="g-review__clean">Nothing missed.</p>
			)}
			{place && (
				<footer className="g-review__foot">
					<GameButton icon={ChevronsUp} go small onClick={() => onStronger(place)}>
						Plan a stronger one
					</GameButton>
					<GameButton small onClick={() => onOpen(place)}>
						Open her slot
					</GameButton>
				</footer>
			)}
		</section>
	)
}

export function MatchReview({ match, rows, current, onStronger, onOpen }: {
	match: TrialsMatch
	/** `matchReview(match, book)`: lowest scorer first. */
	rows: ReviewRow[]
	current: TrialsRaces
	/** Make her Goal slot "the same uma, stronger", and show it. */
	onStronger: (place: TrialsPlace) => void
	onOpen: (place: TrialsPlace) => void
}) {
	const [all, setAll] = useState(false)
	const top = Math.max(1, ...rows.map((row) => row.runner.total))
	const mvp = topScorer(rows)
	const shown = all ? rows : rows.slice(0, FIRST_SHOWN)
	const byKey = new Map(match.races.map((race) => [race.key, race]))
	return (
		<>
			<section className="g-match" aria-label="The match">
				<div className="g-match__sum">
					<small>Match of {matchPlayedText(match.playedAt)}</small>
					<b className="g-num">{formatPoints(match.total)}</b>
					<span>
						{match.won} of {RACES_PER_MATCH} races won
					</span>
					{/* The five race figures beside this don't hold Victory, so the sum would look wrong without it. */}
					{match.victory > 0 && <span>Victory +{formatPoints(match.victory)}</span>}
				</div>
				<ol className="g-match__races">
					{TRIALS_RACES.map((race) => {
						const played = byKey.get(race.key)
						if (!played) return null
						return (
							<li key={race.key} data-won={played.won ? "1" : "0"}>
								<small>{race.label}</small>
								<b>{played.won ? "WIN" : "LOSE"}</b>
								<span>{formatPoints(played.total)}</span>
							</li>
						)
					})}
				</ol>
			</section>
			<div className="g-listhead">
				<h2 className="g-band">Lowest scorers first</h2>
				<p>Points missed in this match, before bonuses. Some skills could not have fired that day.</p>
			</div>
			<div className="g-grid2">
				{shown.map((row, at) => (
					<Card key={`${row.race.key}-${row.index}`} row={row} order={at + 1} top={top} mvp={row === mvp} place={placeOf(row, current)} onStronger={onStronger} onOpen={onOpen} />
				))}
			</div>
			{!all && rows.length > FIRST_SHOWN && (
				<div className="g-center">
					<GameButton icon={ChevronDown} onClick={() => setAll(true)}>
						Show all {rows.length}
					</GameButton>
				</div>
			)}
		</>
	)
}
