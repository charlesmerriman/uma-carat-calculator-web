/**
 * The search in the course map's "Skills on this course" column
 * (components/course/CourseAccelList.tsx): every skill out on Global, not only
 * the ones the open list ranks (the team, 2026-12-26: a player looking up
 * Downhill Speedster on a flat course wants to read that it can't fire there,
 * not that no such skill exists).
 *
 * Nothing extra is fetched: the course's zones already hold one entry for every
 * skill in the PvP catalogue, "never" ones included, and the catalogue has the
 * names. Both also hold skills ANNOUNCED for Global and not out yet (guides for
 * upcoming events name them), which this search leaves out by the catalogue's
 * `availability`; one the open list already ranks is still found, since a row
 * the reader can see must answer to its name.
 */
import type { CatalogueSkill } from "../types/pvpTeam"
import type { AccelRow, SkillZoneMap } from "./courseLayers"
import { nameMatches } from "./searchText"
import { foldText, skillMatches, skillSearchWords } from "./skillList"

/**
 * How well a skill's shown name answers the words, best first: the whole name,
 * its beginning, the beginnings of words in it, anywhere in it. Then a match
 * only another of its names explains, or only its uma's name.
 */
function nameRank(skill: CatalogueSkill, words: string[], byName: boolean): number {
	if (!byName) return 5
	// The name as the query was read, so "Corner Adept" is exact for "Corner Adept ○".
	const name = skillSearchWords(skill.name).join(" ")
	const typed = words.join(" ")
	if (name === typed) return 0
	if (name.startsWith(typed)) return 1
	const parts = name.split(/[^\p{L}\p{N}]+/u)
	if (words.every((word) => parts.some((part) => part.startsWith(word)))) return 2
	return words.every((word) => name.includes(word)) ? 3 : 4
}

export interface CourseSkillSearch {
	rows: AccelRow[]
	/** A skill matched but isn't out on Global yet, so an empty result can say why. */
	unreleased: boolean
}

/**
 * The rows for what was typed (never empty: with nothing typed the column shows
 * its list). `listed` is the open list for the picked style, whose matches come
 * first in their own order; the rest follow by nameRank, ties in the
 * catalogue's order (by name), and the ones that can't fire here come last.
 * `ownerNames` is the name and the nicknames of the uma whose unique
 * or evolved skill it is.
 */
export function searchCourseSkills(query: string, { zones, listed, skills, ownerNames }: {
	zones: SkillZoneMap
	listed: AccelRow[]
	skills: CatalogueSkill[]
	ownerNames: (skillId: number) => readonly string[]
}): CourseSkillSearch {
	const words = skillSearchWords(query)
	const needle = foldText(query)
	const matched = new Map<number, number>()
	for (const skill of skills) {
		// By any of its names or its game id, or by its owner uma's name.
		const byName = skillMatches(skill, words)
		if (byName || nameMatches(needle, ...ownerNames(skill.id))) matched.set(skill.id, nameRank(skill, words, byName))
	}

	const first = listed.filter(({ skillId }) => matched.has(skillId))
	const taken = new Set(first.map(({ skillId }) => skillId))
	const rest: AccelRow[] = []
	let unreleased = false
	for (const skill of skills) {
		const entry = zones[String(skill.id)]
		if (!matched.has(skill.id) || taken.has(skill.id) || !entry) continue
		// Absent from an API older than the field, which can't tell them apart.
		if (skill.availability && skill.availability !== "global") {
			unreleased = true
			continue
		}
		rest.push({ skillId: skill.id, entry, useful: 0 })
	}
	const never = ({ entry }: AccelRow) => (entry.kind === "never" ? 1 : 0)
	// A stable sort, so ties keep the catalogue's order.
	rest.sort((a, b) => never(a) - never(b) || (matched.get(a.skillId) ?? 0) - (matched.get(b.skillId) ?? 0))
	return { rows: [...first, ...rest], unreleased }
}
