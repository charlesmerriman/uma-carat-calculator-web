/**
 * The stage: the game's team room, with the Team Rank emblem (its frame for
 * the rank's group, its icon for the step, the number and the bar to the
 * next step) and the five Aces standing over their own columns.
 *
 * The room, the emblem and the strategy mark are each one image slot. The
 * emblem is the game's own art (public/team-trials/teamrank/); the room is a
 * drawing until a real one turns up (notes/team-trials-plan.md, "The game look").
 */

import type { ReactNode } from "react"
import { ChartColumn } from "lucide-react"
import type { TeamTrialsRules, TrialsPlace, TrialsRaces } from "../../types/teamTrials"
import { type TrialsBook } from "../../utils/teamTrialsLineup"
import { TRIALS_RACES, formatPoints, rankOf } from "../../utils/teamTrialsRating"
import { sumText } from "../../utils/teamTrialsStats"
import { teamRankFrameSrc, teamRankIconSrc } from "./gameArt"
import { Gauge } from "./gamePieces"

/**
 * Team Rank the way the game heads its Edit Team screen.
 *
 * `average` is the team's sum with the board's "Match averages" switch on (the
 * five columns' sums added up): a pill beside the figure's line. It is placed
 * out of the flow (teamTrials.css, "Match averages: the receipt"), so the
 * emblem and its figure stay exactly where they are with the switch either way.
 */
export function RankEmblem({ rules, value, label, average }: {
	rules: TeamTrialsRules
	value: number
	label: string
	/** With match averages on: the team's averages added up. */
	average?: number
}) {
	const rank = rankOf(rules, value)
	return (
		<div className="g-rank">
			<span className="g-emblem" title={rank.step ? `Team Rank ${rank.step.name}` : "Team Rank"}>
				{rank.step && (
					<>
						<img className="g-emblem__frame" alt="" src={teamRankFrameSrc(rank.step.group)} />
						<img className="g-emblem__icon" alt={`Team Rank ${rank.step.name}`} src={teamRankIconSrc(rank.step.step)} />
					</>
				)}
			</span>
			<span className="g-rank__fig">
				<b className="g-num" data-figure="">{formatPoints(value)}{null}</b>
				<span className="g-rank__next">
					<small>{label}</small>
					<Gauge percent={rank.progress * 100} />
					<small data-figure="">{rank.next ? `${formatPoints(rank.toNext)} to ${rank.next.name}` : ""}{null}</small>
				</span>
				{average !== undefined && (
					<span className="g-rank__avg">
						<ChartColumn aria-hidden="true" />
						<small>Match averages</small>
						<b>{sumText(average)}</b>
					</span>
				)}
			</span>
		</div>
	)
}

/** The title bar every Team Trials screen wears; `info` is the (i) that opens the score table. */
export function TitleBar({ title = "Team Trials", info }: { title?: string; info?: ReactNode }) {
	return (
		<div className="g-titlebar">
			<h1>{title}</h1>
			{info}
		</div>
	)
}

export function TrialsStage({ book, races, ranks, info, tools, goal = false, onOpen }: {
	book: TrialsBook
	/** The lineup on the board: its Aces stand on the stage. */
	races: TrialsRaces
	/** The emblem, or the Goal's two with the arrow between them. */
	ranks: ReactNode
	info?: ReactNode
	/** The buttons at the stage's top right. */
	tools?: ReactNode
	goal?: boolean
	onOpen: (place: TrialsPlace) => void
}) {
	return (
		<div className="g-stage" data-goal={goal ? "" : undefined}>
			<div className="g-stage__room" />
			<TitleBar info={info} />
			{tools && <div className="g-stage__tools">{tools}</div>}
			<div className="g-ranks">{ranks}</div>
			<ol className="g-aces" aria-label="Your Aces">
				{TRIALS_RACES.map((race, order) => {
					const ace = races[race.key][0]
					const uma = ace ? book.umasById.get(ace.uma) : undefined
					const art = uma?.portrait ?? uma?.image
					return (
						// --n staggers the busts' entrance and layers the middle one in front.
						<li key={race.key} style={{ "--n": order } as React.CSSProperties}>
							<button type="button" aria-label={`${race.label} Ace${uma ? `: ${uma.name}` : ""}`} onClick={() => onOpen({ race: race.key, index: 0 })}>
								{art && <img alt="" src={art} draggable={false} />}
							</button>
						</li>
					)
				})}
			</ol>
		</div>
	)
}
