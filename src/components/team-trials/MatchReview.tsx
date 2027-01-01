/**
 * Train next, "From your last match": the read match as a banner (its points
 * and the five races) and one card per runner, the lowest scorer first, with
 * the base points she did not take and why (utils/teamTrialsReview.ts). The
 * match's top scorer wears the game's MVP medal (topScorer).
 *
 * MATCH AVERAGES (the team, 2026-12-19: judge a runner by her averages, never
 * by one match): where the account's stored matches hold two or more of hers
 * in that race, her card leads with her average ("7 match average"), her
 * average place, and is ordered by them (reviewCards); a line under the head
 * then gives this match's points, place and skills, since the piles and the
 * missed lines below are this match's (the stored matches keep no score
 * lines). One stored match, or none, and the card reads this match alone, as
 * before. While the stored matches load the cards wait, so they never draw in
 * one order and jump to another; if the read fails they read this match.
 *
 * A card's two buttons act on the board, so they are drawn only while her
 * veteran still holds a place in the Current lineup.
 */

import { useMemo, useState } from "react"
import { ChevronDown, ChevronUp, ChevronsUp, CircleAlert, Route, Sparkles, Star, Zap, type LucideIcon } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import type { TrialsPlace, TrialsRaces } from "../../types/teamTrials"
import type { TrialsMatch } from "../../utils/gameImport/umadumpTeamTrials"
import { matchPlayedText, ordinal } from "../../utils/teamTrialsMatch"
import { TRIALS_RACES, formatPoints } from "../../utils/teamTrialsRating"
import { reviewCards, topScorer, type ReviewCard, type ReviewLineKind, type ReviewRow } from "../../utils/teamTrialsReview"
import type { RunnerStats } from "../../utils/teamTrialsStats"
import { RACES_PER_MATCH } from "../../utils/teamTrialsWeeks"
import { gradeLabel } from "../../utils/veteranGrade"
import { GameButton, Gauge } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"
import { useAddsUp } from "./useAddsUp"

/** How many cards show before "Show all", and again after "Show fewer". */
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

function Card({ card, order, top, mvp, place, onStronger, onOpen }: {
	card: ReviewCard
	order: number
	/** The highest figure the cards lead with: what every gauge is drawn against. */
	top: number
	/** She is the match's top scorer (topScorer) and wears the game's MVP medal. */
	mvp: boolean
	place: TrialsPlace | null
	onStronger: (place: TrialsPlace) => void
	onOpen: (place: TrialsPlace) => void
}) {
	const { row, stats } = card
	const { runner, uma } = row
	const name = uma?.name ?? "Unknown uma"
	// This match's place and skills: in the head on a card of this match alone, else on the line under it.
	const thisMatch = `finished ${ordinal(runner.place)}${row.fired != null ? ` · ${row.fired} of ${row.owned} skills fired` : ""}`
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
						{/* No-break spaces: on a phone the words wrap as one, never leaving the figure alone on a line. */}
						{row.race.label} · {stats ? `average\u00a0place\u00a0${stats.averagePlace}` : thisMatch}
					</p>
					<Gauge percent={(card.points / top) * 100} />
				</div>
				<div className="g-review__pts">
					<b>{formatPoints(card.points)}</b>
					<small>{stats ? `${stats.matches} match average` : "points"}</small>
				</div>
			</header>
			{stats && (
				<p className="g-review__last">
					Last match: {formatPoints(runner.total)} · {thisMatch}
				</p>
			)}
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

export function MatchReview({ match, rows, stats, current, onStronger, onOpen }: {
	match: TrialsMatch
	/** `matchReview(match, book)`: lowest scorer first. */
	rows: ReviewRow[]
	/**
	 * `runnerStats` over the account's stored matches: the cards' averages.
	 * "loading" while they load (the cards wait); null when the read failed
	 * (every card reads this match).
	 */
	stats: ReadonlyMap<string, RunnerStats> | null | "loading"
	current: TrialsRaces
	/** Make her Goal slot "the same uma, stronger", and show it. */
	onStronger: (place: TrialsPlace) => void
	onOpen: (place: TrialsPlace) => void
}) {
	const [all, setAll] = useState(false)
	const loading = stats === "loading"
	const cards = useMemo(() => reviewCards(rows, stats === "loading" ? null : stats), [rows, stats])
	const top = Math.max(1, ...cards.map((card) => card.points))
	// The medal is the match's: its top scorer in this match, whatever the averages say.
	const mvp = topScorer(rows)
	const shown = all ? cards : cards.slice(0, FIRST_SHOWN)
	const banner = useAddsUp(match)
	const byKey = new Map(match.races.map((race) => [race.key, race]))
	/** Open the full list, or close it with its button still on the screen (as TrainNext.tsx does; jsdom has no scrollIntoView). */
	const toggleAll = (button: HTMLButtonElement) => {
		setAll(!all)
		if (all) requestAnimationFrame(() => button.scrollIntoView?.({ block: "nearest" }))
	}
	return (
		<>
			<section ref={banner} className="g-match" aria-label="The match">
				<div className="g-match__sum">
					<small>Match of {matchPlayedText(match.playedAt)}</small>
					<b className="g-num" data-total="">{formatPoints(match.total)}</b>
					<span>
						{match.won} of {RACES_PER_MATCH} races won
					</span>
					{/* The five race figures beside this don't hold Victory, so the sum would look wrong without it. */}
					{match.victory > 0 && <span data-victory="">Victory +{formatPoints(match.victory)}</span>}
				</div>
				<ol className="g-match__races">
					{TRIALS_RACES.map((race) => {
						const played = byKey.get(race.key)
						if (!played) return null
						return (
							<li key={race.key} data-race="" data-won={played.won ? "1" : "0"}>
								<small>{race.label}</small>
								<b>{played.won ? "WIN" : "LOSE"}</b>
								<span>{formatPoints(played.total)}</span>
							</li>
						)
					})}
				</ol>
			</section>
			<div className="g-listhead">
				<h2 className="g-band">Lowest Scorers First</h2>
				<p>Points missed in this match, before bonuses. Some skills could not have fired that day.</p>
			</div>
			{loading ? (
				<OguriLoading in="panel">Loading…</OguriLoading>
			) : (
				<div className="g-grid2">
					{shown.map((card, at) => (
						<Card
							key={`${card.row.race.key}-${card.row.index}`}
							card={card}
							order={at + 1}
							top={top}
							mvp={card.row === mvp}
							place={placeOf(card.row, current)}
							onStronger={onStronger}
							onOpen={onOpen}
						/>
					))}
				</div>
			)}
			{!loading && rows.length > FIRST_SHOWN && (
				<div className="g-center">
					<GameButton icon={all ? ChevronUp : ChevronDown} aria-expanded={all} onClick={(press) => toggleAll(press.currentTarget)}>
						{all ? "Show fewer" : `Show all ${rows.length}`}
					</GameButton>
				</div>
			)}
		</>
	)
}
