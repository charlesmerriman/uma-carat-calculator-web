/**
 * The board: the five races as columns under the game's green tabs, one to
 * three places each by the account's class, the top place the Ace.
 *
 * A column's foot carries four squares for the strategies it covers (a grey
 * "Two on End" chip instead, when two share one: a fact, never a warning)
 * and what the race adds to Team Rank. Under 768px the stylesheet turns the
 * board into the game's five-column grid of portraits alone; the names, the
 * letters and the foot's chips are left to a slot's bottom sheet.
 *
 * `averageOf` is the "Match averages" switch: given, each filled slot shows
 * her average over the stored matches in place of her evaluation.
 */

import type { TeamTrialsRules, TrialsPlace, TrialsRaces, TrialsSlot as Slot } from "../../types/teamTrials"
import { raceRating, sharedStyles, type TrialsBook } from "../../utils/teamTrialsLineup"
import { TRIALS_RACES, TRIALS_STYLES, formatPoints, styleLabel, type TrialsRace } from "../../utils/teamTrialsRating"
import type { RunnerStats } from "../../utils/teamTrialsStats"
import { Chip } from "./gamePieces"
import { TrialsSlot } from "./TrialsSlot"

/** A filled slot's figures over the stored matches in one race, or null for none. */
export type AverageOf = (slot: Slot, race: TrialsRace) => RunnerStats | null

export function TrialsBoard({ rules, book, races, perRace, goal, selected, changeOf, averageOf, onOpen }: {
	rules: TeamTrialsRules
	book: TrialsBook
	races: TrialsRaces
	perRace: number
	goal: boolean
	selected: TrialsPlace | null
	/** On the Goal: what a place changes against the Current lineup, or null. */
	changeOf?: (place: TrialsPlace) => string | null
	/** With match averages on (and the matches loaded): each slot's figures. */
	averageOf?: AverageOf
	onOpen: (place: TrialsPlace) => void
}) {
	return (
		<div className="g-board" data-rows={perRace}>
			{TRIALS_RACES.map((race) => (
				<Column
					key={race.key}
					rules={rules}
					book={book}
					race={race}
					races={races}
					perRace={perRace}
					goal={goal}
					selected={selected}
					changeOf={changeOf}
					averageOf={averageOf}
					onOpen={onOpen}
				/>
			))}
		</div>
	)
}

function Column({ rules, book, race, races, perRace, goal, selected, changeOf, averageOf, onOpen }: {
	rules: TeamTrialsRules
	book: TrialsBook
	race: TrialsRace
	races: TrialsRaces
	perRace: number
	goal: boolean
	selected: TrialsPlace | null
	changeOf?: (place: TrialsPlace) => string | null
	averageOf?: AverageOf
	onOpen: (place: TrialsPlace) => void
}) {
	const slots = races[race.key].slice(0, perRace)
	const shared = sharedStyles(slots)
	const used = new Set(slots.flatMap((slot) => (slot ? [slot.style] : [])))
	const [firstShared] = [...shared.keys()]
	return (
		<section className="g-col" aria-label={race.label}>
			<header className="g-col__tab" title={`${race.surfaceName} · ${race.distanceName}`}>
				<h2>{race.label}</h2>
			</header>
			<div className="g-col__body">
				<ol>
					{slots.map((slot, index) => (
						<TrialsSlot
							key={index}
							rules={rules}
							book={book}
							race={race}
							index={index}
							slot={slot}
							goal={goal}
							shared={Boolean(slot && shared.has(slot.style))}
							pressed={selected?.race === race.key && selected.index === index}
							change={changeOf?.({ race: race.key, index })}
							average={slot && averageOf ? averageOf(slot, race) : undefined}
							onOpen={() => onOpen({ race: race.key, index })}
						/>
					))}
				</ol>
				<footer className="g-col__foot">
					{firstShared ? (
						<Chip>Two on {styleLabel(firstShared)}</Chip>
					) : (
						<span className="g-sqs" title="Strategies covered">
							{TRIALS_STYLES.map((style) => (
								<i
									key={style.key}
									title={style.label}
									data-on={used.has(style.key) ? "" : undefined}
									style={used.has(style.key) ? { background: `var(--color-style-${style.key})` } : undefined}
								/>
							))}
						</span>
					)}
					<b title={`What ${race.label} adds to Team Rank`}>{formatPoints(raceRating(rules, races, race, perRace, book, goal))}</b>
				</footer>
			</div>
		</section>
	)
}
