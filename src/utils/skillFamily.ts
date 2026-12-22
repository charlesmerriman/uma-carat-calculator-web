/**
 * Where a skill's other versions stand beside it on its page: weaker on the
 * left, stronger on the right, as everywhere else on the site. Pure, so the
 * order can be tested apart from the page (components/skills/SkillPage.tsx).
 */

import { skillKind } from "./skillSearch"

interface FamilySkill {
	game_id: number
	rarity: number
	tier: number
	is_evolved: boolean
}

/**
 * How strong a version is within its family. The kind decides first, because
 * `tier` alone can't: in a white/gold group the gold is tier 2, in a ○/◎/gold
 * group tier 2 is the white ◎, and an evolution's tier is its own group's. A
 * unique's inherited copy is the weaker of that pair.
 */
const KIND_STRENGTH: Record<string, number> = { inherited: 0, white: 1, gold: 2, unique: 3, evolved: 4 }

function compareStrength(a: FamilySkill, b: FamilySkill): number {
	const byKind = (KIND_STRENGTH[skillKind(a)] ?? 0) - (KIND_STRENGTH[skillKind(b)] ?? 0)
	// Two evolutions of one gold are equals: neither is a step up from the other.
	if (byKind !== 0 || a.is_evolved) return byKind
	return a.tier - b.tier
}

/** The other versions split round `skill`, each list weakest first (ties keep the API's order). */
export function splitFamily<T extends FamilySkill>(skill: FamilySkill, versions: readonly T[]): { weaker: T[]; equal: T[]; stronger: T[] } {
	const sorted = [...versions].sort(compareStrength)
	return {
		weaker: sorted.filter((version) => compareStrength(version, skill) < 0),
		equal: sorted.filter((version) => compareStrength(version, skill) === 0),
		stronger: sorted.filter((version) => compareStrength(version, skill) > 0),
	}
}
