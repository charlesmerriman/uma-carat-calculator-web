/**
 * The names a text may write as `[[Skill name]]` and `((Uma name))`, found in
 * the catalogue: what a mention is called, and the two maps the chips and
 * faces are drawn from (SkillMentionsContext, UmaMentionsContext).
 *
 * Apart from guideDocument.ts because the Calculator's notes read it too
 * (components/notes), and the rest of that file is the guide editor's.
 */

import { skillNames } from "./skillList"
import { umaMentionsIn } from "./remarkHighlight"
import type { PvpSkillRef, PvpUmaMention } from "../types/pvpGuide"
import type { PvpCatalogueIndex } from "../hooks/usePvpCatalogue"
import type { CatalogueSkill, CatalogueUma } from "../types/pvpTeam"

const MENTION = /\[\[([^[\]\n]+)\]\]/g

/** The names inside [[...]] in one text, trimmed, in order. */
export function mentionsIn(text: string): string[] {
	return [...text.matchAll(MENTION)].map((match) => match[1].trim())
}

/** A unique's inherited copy is its game id with the leading 1 made a 9 (100011 -> 900011). */
const INHERITED_OFFSET = 800000

/**
 * `[[Name (inherited)]]` names a unique's inherited copy (board, 2026-11-20):
 * the copy shares the unique's name, so the bare name means the unique, as on
 * the server (SkillQuerySet.resolve_names).
 */
const INHERITED_SUFFIX = " (inherited)"

/** Is this a unique's inherited copy (game id 9xxxxx)? */
export function isInheritedCopy(skill: { game_id?: number | null }): boolean {
	const gameId = skill.game_id ?? 0
	return gameId >= 900000 && gameId < 1000000
}

/** What a [[mention]] writes for a skill: an inherited copy's name carries " (inherited)". */
export function mentionName(skill: { name: string; game_id?: number | null }): string {
	return isInheritedCopy(skill) ? `${skill.name}${INHERITED_SUFFIX}` : skill.name
}

/** Every lower-case name a [[mention]] may write for a skill: a copy's, each with the suffix. */
export function mentionKeys(skill: CatalogueSkill): string[] {
	return isInheritedCopy(skill) ? skillNames(skill).map((name) => `${name}${INHERITED_SUFFIX}`) : skillNames(skill)
}

/**
 * Which outfit each unique skill belongs to, read off the catalogue's uma
 * skill links (source "unique"), the same answer the API's `unique_of`
 * gives. The lowest uma id wins a tie, as on the server. A unique's inherited
 * copy names the same outfit (the team, 2026-11-12), matched by game id as
 * the server matches it.
 */
export function uniqueOwners(index: PvpCatalogueIndex): Map<number, string> {
	const owners = new Map<number, string>()
	const umas = [...index.catalogue.umas].sort((a, b) => a.id - b.id)
	for (const uma of umas) {
		for (const link of uma.skills) {
			if (link.source === "unique" && !owners.has(link.skill)) owners.set(link.skill, uma.name)
		}
	}
	const idByGameId = new Map(index.catalogue.skills.filter((skill) => skill.game_id != null).map((skill) => [skill.game_id, skill.id]))
	for (const skill of index.catalogue.skills) {
		const gameId = skill.game_id ?? 0
		if (gameId < 900000 || gameId >= 1000000 || owners.has(skill.id)) continue
		const uniqueId = idByGameId.get(gameId - INHERITED_OFFSET)
		const owner = uniqueId === undefined ? undefined : owners.get(uniqueId)
		if (owner) owners.set(skill.id, owner)
	}
	return owners
}

/**
 * A skill as the reader's chip wants it. The catalogue has the icon, the
 * description and the version label; the other versions and the exact
 * unique owner come from the last answer the server gave for this guide
 * (`known`), so between autosaves a chip is at worst missing its "Also as".
 */
export function skillRef(
	skill: CatalogueSkill,
	owners: Map<number, string>,
	known: Map<number, PvpSkillRef>
): PvpSkillRef {
	const previous = known.get(skill.id)
	return {
		id: skill.id,
		game_id: skill.game_id,
		name: skill.name,
		description: skill.description,
		image: skill.image,
		rarity: skill.rarity,
		unique_of: previous?.unique_of ?? owners.get(skill.id) ?? null,
		version: previous?.version ?? skill.version ?? "",
		tier: previous?.tier ?? skill.tier ?? 1,
		is_evolved: previous?.is_evolved ?? skill.version === "evolved",
		// A mention of the copy is framed as one (SkillMention), Preview included.
		is_inherited: previous?.is_inherited ?? isInheritedCopy(skill),
		versions: previous?.versions ?? [],
		// What the server said last; a newly picked JP skill is tagged from
		// the list row until the next autosave brings the rest.
		availability: previous?.availability ?? skill.availability,
		uses_translation: previous?.uses_translation,
		readable: previous?.readable,
		sources: previous?.sources,
	}
}

/**
 * What a set of texts names, by lower-case name, found in the catalogue: the
 * two maps InlineNote draws its chips and faces from. Matched ignoring case,
 * like the server.
 */
export function catalogueMentions(
	written: string[],
	index: PvpCatalogueIndex,
	owners: Map<number, string>,
	known: Map<number, PvpSkillRef>
): { skills: Record<string, PvpSkillRef>; umas: Record<string, PvpUmaMention> } {
	// [[skills]]: every name a catalogue skill answers to (its own first, then
	// its other names). An inherited copy answers only to its names with
	// " (inherited)", so the bare name is always the unique's.
	const byLowerName = new Map<string, CatalogueSkill>()
	for (const skill of index.catalogue.skills) {
		const key = mentionName(skill).toLowerCase()
		if (!byLowerName.has(key)) byLowerName.set(key, skill)
	}
	for (const skill of index.catalogue.skills) {
		for (const key of mentionKeys(skill)) if (!byLowerName.has(key)) byLowerName.set(key, skill)
	}
	// ((umas)): a trainee outfit's exact name.
	const umasByLowerName = new Map<string, CatalogueUma>()
	for (const uma of index.catalogue.umas) if (!umasByLowerName.has(uma.name.toLowerCase())) umasByLowerName.set(uma.name.toLowerCase(), uma)

	const skills: Record<string, PvpSkillRef> = {}
	const umas: Record<string, PvpUmaMention> = {}
	for (const text of written) {
		for (const name of mentionsIn(text)) {
			const key = name.toLowerCase()
			const skill = byLowerName.get(key)
			if (skill && !skills[key]) skills[key] = skillRef(skill, owners, known)
		}
		for (const name of umaMentionsIn(text)) {
			const key = name.toLowerCase()
			const uma = umasByLowerName.get(key)
			if (uma && !umas[key]) umas[key] = { id: uma.id, name: uma.name, portrait: uma.portrait, portrait_layers: uma.portrait_layers ?? null, portrait_layers_small: uma.portrait_layers_small ?? null }
		}
	}
	return { skills, umas }
}
