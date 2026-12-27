/**
 * The names the "Formatting help" windows use as examples (the guide editors'
 * and the Calculator's notes), looked up in the catalogue so a renamed skill
 * never leaves a plain word where a chip should be.
 */

import type { PvpCatalogueIndex } from "../hooks/usePvpCatalogue"

// The names the examples prefer: well-known, on Global, and in every guide
// era. Each falls back to whatever the catalogue holds.
const SKILL_PICKS = ["Concentration", "Groundwork", "Corner Adept ○"]
const UMA_PICKS = ["Oguri Cap", "Special Week", "Silence Suzuka"]

export interface FormattingExamples {
	skill: string
	uma: string
	/** An outfit of the same uma, when the catalogue has one; else any outfit; else null. */
	outfit: string | null
}

/** The example names, from the catalogue. */
export function pickExamples(index: PvpCatalogueIndex): FormattingExamples {
	const { skills, umas } = index.catalogue
	const skillNames = new Map(skills.map((skill) => [skill.name.toLowerCase(), skill.name]))
	const skill = SKILL_PICKS.map((name) => skillNames.get(name.toLowerCase())).find(Boolean) ?? skills[0]?.name ?? "Concentration"
	const umaNames = new Map(umas.map((uma) => [uma.name.toLowerCase(), uma.name]))
	const uma = UMA_PICKS.map((name) => umaNames.get(name.toLowerCase())).find(Boolean) ?? umas[0]?.name ?? "Oguri Cap"
	const outfit = umas.find((row) => row.name.startsWith(`${uma} (`))?.name ?? umas.find((row) => row.name.includes("("))?.name ?? null
	return { skill, uma, outfit }
}
