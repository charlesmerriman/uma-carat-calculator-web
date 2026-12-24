/**
 * Which stored matches the page's figures are over: "All matches", "Last 4
 * weeks", "Last 2 weeks", "This week" (utils/teamTrialsWindow.ts).
 *
 * One choice for the whole page, so it is drawn once on every view it changes:
 * beside the board's "Match averages", on a race's page, on Score check and on
 * Train next. The Weekly log has none: it always lists every match.
 *
 * Its own words are its label (a screen reader hears "Matches" before them).
 * Away from the board it wears the chart mark of "Match averages", so "This
 * week" at the top of a race's page reads as the averages' weeks and not the
 * whole page's; beside that button the mark would be drawn twice, so the
 * stylesheet leaves it out there.
 */

import { ChartColumn } from "lucide-react"
import { rememberTrialsWindow, useTrialsWindow } from "../../services/trialsWindowStore"
import { TRIALS_WINDOWS, type TrialsWindow } from "../../utils/teamTrialsWindow"

export function WindowChoice() {
	const value = useTrialsWindow()
	return (
		<span className="g-sort g-window">
			<ChartColumn aria-hidden="true" />
			<select className="g-input" aria-label="Matches" value={value} onChange={(change) => rememberTrialsWindow(change.target.value as TrialsWindow)}>
				{TRIALS_WINDOWS.map((choice) => (
					<option key={choice.value} value={choice.value}>
						{choice.label}
					</option>
				))}
			</select>
		</span>
	)
}
