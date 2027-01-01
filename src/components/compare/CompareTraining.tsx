/**
 * What a training gives with each compared card alone on it, under the effects
 * table and in its columns (notes/card-compare-plan-2.md). One training at a
 * time, in a scenario, at a facility level and in a mood. The numbers are
 * utils/trainingGains.ts's.
 *
 * The choices are remembered filters like the cards, so the address carries
 * them after the cards (COMPARE_ADDRESS). The scenario is the one running on
 * Global until another is picked, and picking the running one is not a choice:
 * a link made without one opens on whichever is running that day.
 */

import { useRef, useState, type CSSProperties } from "react"
import { useRememberedFilter } from "../../hooks/useRememberedFilter"
import { useLimitBreak } from "../../motion/library/useLimitBreak"
import type { TrainingScenario } from "../../types/encyclopedia"
import { COMPARE_LIMIT_BREAKS, COMPARE_TRAINING_KEYS } from "../../utils/compareCards"
import {
	FACILITY_LEVELS, GAIN_NAMES, MOODS, MOOD_NAMES, TRAININGS, runningScenario, trainingRows,
	type FacilityLevel, type Mood, type TrainedCard, type Training,
} from "../../utils/trainingGains"
import { Section, Switch } from "../encyclopedia/pieces"
import { CompareRows } from "./CompareTable"

const TRAINING_OPTIONS = TRAININGS.map((value) => ({ value, label: GAIN_NAMES[value] }))

export interface TrainingColumn extends TrainedCard {
	name: string
	/** A CSS colour: an edge, never text. */
	accent?: string
}

export function CompareTraining({ columns, scenarios, places }: {
	columns: TrainingColumn[]
	/** From the API, in release order. Never empty. */
	scenarios: TrainingScenario[]
	/** How many columns the table over this one has room for, its "add" tile included: the two line up. */
	places: number
}) {
	// Read once: a scenario that comes out while the page is open doesn't move it.
	const [running] = useState(() => runningScenario(scenarios, new Date()))
	const [training, setTraining] = useRememberedFilter<Training>(COMPARE_TRAINING_KEYS.training, "speed", TRAININGS)
	const [picked, setPicked] = useRememberedFilter<string>(COMPARE_TRAINING_KEYS.scenario, "")
	const [level, setLevel] = useRememberedFilter<FacilityLevel>(COMPARE_TRAINING_KEYS.level, "1", FACILITY_LEVELS)
	const [mood, setMood] = useRememberedFilter<Mood>(COMPARE_TRAINING_KEYS.mood, "great", MOODS)
	const scenario = scenarios.find(({ id }) => String(id) === picked) ?? running
	const barRef = useRef<HTMLDivElement>(null)
	// Another training has rows of its own, which are there at once: the other three change the numbers in these.
	const beforePick = useLimitBreak(barRef, ".cmp-training", [training, scenario.id, level, mood].join(), false)
	return (
		<Section title="Training" className="cmp-training">
			<div ref={barRef} className="cmp-training__bar">
				<Switch label="Training" options={TRAINING_OPTIONS} value={training} onChange={setTraining} oneStop />
				<select
					className="field" aria-label="Scenario" value={scenario.id}
					onChange={(event) => {
						beforePick()
						setPicked(event.target.value === String(running.id) ? "" : event.target.value)
					}}
				>
					{[...scenarios].reverse().map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
				</select>
				<select
					className="field" aria-label="Facility level" value={level}
					onChange={(event) => {
						beforePick()
						setLevel(event.target.value as FacilityLevel)
					}}
				>
					{FACILITY_LEVELS.map((step) => <option key={step} value={step}>Level {step}</option>)}
				</select>
				<select
					className="field" aria-label="Mood" value={mood}
					onChange={(event) => {
						beforePick()
						setMood(event.target.value as Mood)
					}}
				>
					{MOODS.map((step) => <option key={step} value={step}>{MOOD_NAMES[step]} mood</option>)}
				</select>
			</div>
			<div role="table" aria-label="Training" className="cmp" style={{ "--places": places } as CSSProperties}>
				<div role="row" className="cmp-grid cmp-training__heads">
					<span role="columnheader" className="cmp-corner"><span className="sr-only">Gain</span></span>
					{columns.map(({ name, limitBreak, accent }, index) => (
						<span key={index} role="columnheader" className="cmp-fx cmp-training__head" style={accent ? ({ "--fx": accent } as CSSProperties) : undefined}>
							<span className="cmp-training__name">{name}</span>
							<span>{COMPARE_LIMIT_BREAKS[limitBreak]}</span>
						</span>
					))}
				</div>
				<CompareRows rows={trainingRows(scenario, columns, { training, level, mood })} />
			</div>
		</Section>
	)
}
