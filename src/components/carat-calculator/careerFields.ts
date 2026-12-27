import type { CalculationConstants, CareerPeriod } from "../../types"
import { mostRerolls } from "../../utils/careerExpenses"

export type CareerCountKey = "careers_per_day" | "races_per_career" | "rerolls_per_career"

/** The most the first two boxes take. The server refuses more (GameStats). */
const MAX_CAREERS_PER_DAY = 100
const MAX_RACES_PER_CAREER = 100

/** The three numbers behind the Careers switch, for its tile (ProjectionSettings) and the Lab's sample profile. */
export const CAREER_FIELDS: ReadonlyArray<{ key: CareerCountKey; label: string; title?: string; max: (k: CalculationConstants, careerPeriods: CareerPeriod[]) => number }> = [
	{ key: "careers_per_day", label: "Careers a day", max: () => MAX_CAREERS_PER_DAY },
	{ key: "races_per_career", label: "Races per career", title: "The total shown at the end of a career", max: () => MAX_RACES_PER_CAREER },
	// The most there will be, so a player can plan for it before the game raises it. Each day counts what it allows.
	{ key: "rerolls_per_career", label: "Rerolls per career", max: mostRerolls },
]
