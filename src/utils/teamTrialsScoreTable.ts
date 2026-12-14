/**
 * "What scores in a race": the game's score table in eleven plain lines, for
 * the (i) window and the Score check's side panel.
 *
 * Every figure is read from the tables the API sent (`rules.scores`,
 * `rules.bonuses`), so a game update changes this text without a web build.
 * A line whose rows the table no longer has is left out, never guessed.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { TeamTrialsRules, TrialsScoreLine } from "../types/teamTrials"
import { aceBonus } from "./teamTrialsOffer"
import { formatPoints } from "./teamTrialsRating"

// The score table's condition types (the game's own numbers).
const MARGIN = 1
const PLACE = 3
const TARGET_TIME = 4
const RUSHED = 5
const RUSHED_SECOND = 6
const START = 7
const SKILL = 8
const POSITION = 9
const TEAM_PLACE = 11

const ORDINALS = ["", "1st", "2nd", "3rd", "4th", "5th"]

export type ScoreTableLine = [label: string, text: string]

export function scoreTable(rules: TeamTrialsRules): ScoreTableLine[] {
	const of = (type: number) => rules.scores.filter((line) => line.condition_type === type)
	const skill = (rarity: number) => of(SKILL).filter((line) => line.condition_value_1 === rarity)
	const range = (lines: TrialsScoreLine[]) => {
		const scores = lines.map((line) => line.score)
		const low = Math.min(...scores)
		const high = Math.max(...scores)
		return low === high ? formatPoints(low) : `${formatPoints(low)} to ${formatPoints(high)}`
	}
	const out: ScoreTableLine[] = []

	const places = of(PLACE).filter((line) => line.condition_value_1 >= 1 && line.condition_value_1 <= 5).sort((a, b) => a.condition_value_1 - b.condition_value_1)
	if (places.length) out.push(["Finishing place", places.map((line) => `${ORDINALS[line.condition_value_1]} ${formatPoints(line.score)}`).join(" · ")])

	// The three short margins are worth the most; the game numbers them 0, 1 and 2.
	const margins = of(MARGIN)
	const short = margins.filter((line) => line.condition_value_1 <= 2).sort((a, b) => a.condition_value_1 - b.condition_value_1)
	const longer = margins.filter((line) => line.condition_value_1 > 2)
	if (short.length) {
		const parts = short.map((line) => `${line.name} ${formatPoints(line.score)}`)
		if (longer.length) parts.push(`longer margins ${range(longer)}`)
		out.push(["Winning margin", parts.join(" · ")])
	}

	const uniques = [...skill(3), ...skill(4), ...skill(5)]
	if (uniques.length) out.push(["Her unique skill", `${range(uniques)} by her stars and its level`])
	if (skill(2).length) out.push(["A gold skill", `${formatPoints(skill(2)[0].score)} each time one fires`])
	if (skill(6).length) out.push(["An evolved skill", `${formatPoints(skill(6)[0].score)} each time one fires`])
	if (skill(1).length) out.push(["A white skill", `${formatPoints(skill(1)[0].score)} each time one fires`])

	const position = of(POSITION).sort((a, b) => a.condition_value_1 - b.condition_value_1)
	if (position.length === 2) {
		out.push(["Good Positioning", `${formatPoints(position[0].score)} mid-race and ${formatPoints(position[1].score)} late, ahead of everyone on her strategy`])
	}
	if (of(START).length) out.push(["Strong Start", formatPoints(of(START)[0].score)])

	const times = of(TARGET_TIME).sort((a, b) => a.score - b.score)
	if (times.length) out.push(["Beat the target time", `${formatPoints(times[0].score)} per 0.1 s, up to ${formatPoints(times[times.length - 1].score)}`])

	const rushed = of(RUSHED)[0]
	const rushedSecond = of(RUSHED_SECOND)[0]
	if (rushed && rushedSecond) out.push(["Rushed", `Loses ${formatPoints(-rushed.score)}, and ${formatPoints(-rushedSecond.score)} a second`])

	const ace = aceBonus(rules)
	if (ace > 0) out.push(["The Ace", `Her own points count ${Math.round(ace * 100)}% more`])

	// Three-runner teams only: "1st, 2nd & 3rd" (3, 3) and "all placed 5th or better" (3, 5).
	const sweep = of(TEAM_PLACE).find((line) => line.condition_value_1 === 3 && line.condition_value_2 === 3)
	const allPlaced = of(TEAM_PLACE).find((line) => line.condition_value_1 === 3 && line.condition_value_2 === 5)
	if (sweep && allPlaced) {
		out.push(["Placing as a team", `${formatPoints(sweep.score)} for 1st, 2nd and 3rd · ${formatPoints(allPlaced.score)} when all three are 5th or better`])
	}
	return out
}
