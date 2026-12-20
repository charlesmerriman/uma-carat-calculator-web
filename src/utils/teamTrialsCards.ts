/**
 * A Team Trials plan's support cards, as the card picker shows them
 * (notes/team-trials-plan-3.md, items 4 and 5, Daptrius 2026-12-18).
 *
 * GOLD SKILLS (item 5): "what gold skills a card can provide ... one of the
 * most important parts of card selection for TT". Read from the catalogue's
 * own links (GET /pvp-catalogue: `support_cards[].skills`, hints and events
 * alike) and the skill's rarity, never from a name. The catalogue sends links
 * only for cards out on Global, and only skills on Global (its header says
 * why), so a card not out yet has none here: that is "unknown", never "no
 * gold skill". Its Encyclopedia page (the tile's book) lists what it gives.
 *
 * WHICH CARDS (item 4): Global only, by her release, or all
 * (cardPasses). Built on utils/globalAvailability.ts, the one rule for what
 * is out on Global today (T2's, shared with the uma list): this adds only the
 * middle choice, which reads her date. Team Trials only: a PvP event asks
 * whether a card is out by the event's last day (releaseStatus) instead.
 *
 * Pure: no React, no fetch, no clock (`now` is a parameter).
 */

import type { CatalogueSkill, CatalogueSupportCard } from "../types/pvpTeam"
import { GLOBAL_FILTER_OPTIONS, type GlobalAvailability, type GlobalFilter } from "./globalAvailability"
import { GOLD_SKILL_RARITY } from "./pvpGuide"

/**
 * The gold skills a card gives, in the catalogue's order (its hints, then its
 * events), each once: a skill a card both hints and gives by event is one
 * skill. Empty for a card with no links (not out on Global, or a placeholder).
 */
export function cardGolds(card: Pick<CatalogueSupportCard, "skills">, skillsById: ReadonlyMap<number, CatalogueSkill>): CatalogueSkill[] {
	const golds: CatalogueSkill[] = []
	for (const link of card.skills) {
		const skill = skillsById.get(link.skill)
		if (skill?.rarity === GOLD_SKILL_RARITY && !golds.includes(skill)) golds.push(skill)
	}
	return golds
}

// ── Which cards the picker lists (item 4) ────────────────────────────────────

/**
 * The card picker's release filter (Daptrius: "Global only cards/cards that
 * release at the same time or before the selected uma/all"), narrowest
 * first. Each choice holds the one before it. Not the uma list's
 * GlobalFilter: his middle choice here is her date, not the next six months.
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
