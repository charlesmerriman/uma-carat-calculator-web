/**
 * A Team Trials plan's support cards, as the card picker shows them
 * (notes/team-trials-plan-3.md, items 4 and 5, the team 2026-12-18).
 *
 * GOLD SKILLS (item 5): the gold skills a card gives, among the things that
 * matter most when picking cards for Team Trials. A card out on Global has
 * them among the catalogue's own links (GET /pvp-catalogue:
 * `support_cards[].skills`, hints and events alike), told by the skill's
 * rarity, never by a name. Those links are Global's only, for the PvP builder,
 * so a card NOT out sends its golds apart, as `gold_skills`. The cards out
 * today give one gold at most; those to come give up to four (counted
 * 2026-12-22). An older API sends no `gold_skills`: none here then is
 * "unknown", never "no gold skill".
 *
 * WHICH CARDS (item 4): Global only, by her release, or all
 * (cardPasses). Built on utils/globalAvailability.ts, the one rule for what
 * is out on Global today (T2's, shared with the uma list): this adds only the
 * middle choice, which reads her date. Team Trials only: a PvP event asks
 * whether a card is out by the event's last day (releaseStatus) instead.
 *
 * Pure: no React, no fetch, no clock (`now` is a parameter).
 */

import type { CatalogueGoldSkill, CatalogueSkill, CatalogueSupportCard } from "../types/pvpTeam"
import { GLOBAL_FILTER_OPTIONS, type GlobalAvailability, type GlobalFilter } from "./globalAvailability"
import { GOLD_SKILL_RARITY } from "./pvpGuide"

/**
 * The gold skills a card gives, in the catalogue's order, each once: a skill a
 * card both hints and gives by event is one skill. One shape whether the card
 * is out (read from its links) or not (`gold_skills`). Empty for a placeholder,
 * and for a card that gives none.
 */
export function cardGolds(card: Pick<CatalogueSupportCard, "skills" | "gold_skills">, skillsById: ReadonlyMap<number, CatalogueSkill>): CatalogueGoldSkill[] {
	if (card.gold_skills) return card.gold_skills
	const golds = new Map<number, CatalogueGoldSkill>()
	for (const link of card.skills) {
		const skill = skillsById.get(link.skill)
		if (skill?.rarity === GOLD_SKILL_RARITY && !golds.has(skill.id)) golds.set(skill.id, globalGold(skill))
	}
	return [...golds.values()]
}

/** A Global skill of the catalogue as `gold_skills` words one. Its name is Global's own, so nobody to credit. */
function globalGold(skill: CatalogueSkill): CatalogueGoldSkill {
	return {
		id: skill.id,
		game_id: skill.game_id ?? null,
		name: skill.name,
		image: skill.image,
		rarity: skill.rarity,
		tier: skill.tier ?? 0,
		version: skill.version ?? "",
		is_evolved: false,
		availability: skill.availability ?? "global",
		cost: skill.cost,
		uses_translation: false,
	}
}

/** Is any of these names UmaTL's? Then the screen that draws them credits UmaTL. */
export function goldsNeedCredit(golds: Pick<CatalogueGoldSkill, "uses_translation">[]): boolean {
	return golds.some((gold) => gold.uses_translation)
}

// ── Which cards the picker lists (item 4) ────────────────────────────────────

/**
 * The card picker's release filter (the team's three choices: out on
 * Global, out no later than the picked uma, or all), narrowest
 * first. Each choice holds the one before it. Not the uma list's
 * GlobalFilter: the middle choice here is her date, not the next six months.
 */
export type CardReleaseFilter = "global" | "hers" | "all"

/** Global only and All are the uma list's own words, kept in one place. */
const sharedLabel = (value: GlobalFilter) => GLOBAL_FILTER_OPTIONS.find((option) => option.value === value)?.label ?? value

export const CARD_RELEASE_OPTIONS: { value: CardReleaseFilter; label: string }[] = [
	{ value: "global", label: sharedLabel("global") },
	{ value: "hers", label: "By her release" },
	{ value: "all", label: sharedLabel("all") },
]

/**
 * When the planned uma can be trained, as "By her release" reads it:
 *   "out"   she is out on Global now, so the cards she can use are the ones
 *           out now, and the choice lists what "Global only" lists (a card
 *           whose predicted date has passed without it is not out, so not hers)
 *   a date  her first Global date in ms when she is coming (a banner or
 *           story event, maybe predicted: utils/cardRelease.ts
 *           `cardReleases`), never earlier than now
 *   null    she has no Global date yet: the choice can't be read, and
 *           nothing is guessed
 *
 * @param availability her standing today (globalAvailability)
 * @param firstGlobal her first Global date in ms, undefined when she has none
 */
export type UmaReady = "out" | number | null

export function umaReadyAt(availability: GlobalAvailability, firstGlobal: number | undefined, now: number): UmaReady {
	if (availability === "global") return "out"
	return firstGlobal === undefined ? null : Math.max(firstGlobal, now)
}

/**
 * Does the card pass the filter? Out on Global today (globalAvailability's
 * "global"; a placeholder stand-in always is) passes every choice. "By her
 * release" adds, for an uma still coming, a card whose first Global date is on
 * or before hers (umaReadyAt): the same day counts, and so does one further
 * off than the uma list's six months when she is too. A card with no date and
 * not out passes only "All".
 */
export function cardPasses(filter: CardReleaseFilter, availability: GlobalAvailability, firstGlobal: number | undefined, ready: UmaReady): boolean {
	if (filter === "all" || availability === "global") return true
	if (filter === "global") return false
	return typeof ready === "number" && firstGlobal !== undefined && firstGlobal <= ready
}
