/**
 * The Score check's lines: what the game's tables can say about a lineup as
 * it stands, and nothing more (notes/team-trials-plan.md, "The Score check").
 *
 * THREE KINDS, AND WHAT EACH MAY CLAIM
 *
 *   skill   a skill that can never fire in her slot (its own condition against
 *           the slot). Only when the API sends the per-slot masks
 *           (utils/teamTrialsOffer.ts `SkillGates`); without them there are none
 *   rank    what a letter, a plan, an empty slot or a missing evaluation does
 *           to Team Rank. Team Rank is not how well she runs, and no line says so
 *   note    a fact with its size and NO fix: two of yours on one strategy
 *           (it can be the right call), and a team-mate who outscored her
 *           race's Ace in the last match read
 *
 * WHAT IT NEVER DOES
 *
 *   It predicts no placing, margin, time or match score.
 *   It NAMES NO REPLACEMENT (Daptrius, 2026-12-12): no line carries a veteran
 *   who is not already in the slot the line is about. A test holds that on a
 *   lineup with a stronger bench. Comparing two veterans is the player's own
 *   move, from the picker.
 *   A line's one button only opens the slot it is about.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { CatalogueSkill } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsPlace, TrialsRaceKey, TrialsRaces } from "../types/teamTrials"
import { sharedStyles, slotSubject, type TrialsBook } from "./teamTrialsLineup"
import { aceBonus, slotOffer, startAndPosition, type SkillGates } from "./teamTrialsOffer"
import {
	TRIALS_RACES, aptitudeLetter, formatPoints, ratingIsCeiling, ratingOf, slotRates, styleLabel, trialsRace, type TrialsRace,
} from "./teamTrialsRating"

export type FindingKind = "skill" | "rank" | "note"

export interface Finding {
	kind: FindingKind
	race: TrialsRace
	/** Orders a group: the biggest first. */
	weight: number
	/** The umas drawn beside the line: only runners already in the slot (or race) it is about. */
	who: number[]
	title: string
	text: string
	/** The line's figure ("-1,762", "2,000", "0") and what it is a figure of. */
	amount: string
	sub: string
	/** The slot the line's button opens. A fact has none. */
	place?: TrialsPlace
	action?: string
	/** On a skill line: how many skills cannot fire. */
	count?: number
}

/**
 * One played match, as much as the Ace note needs: per race, each of the
 * player's runners by her veteran id and her points before bonuses, Ace
 * first. `playedText` is the match's date, already formatted for the reader.
 */
export interface MatchForAce {
	playedText: string
	races: Array<{ race: TrialsRaceKey; runners: Array<{ veteran: number | null; base: number }> }>
}

export interface FindingsInput {
	rules: TeamTrialsRules
	races: TrialsRaces
	perRace: number
	book: TrialsBook
	skillsById: Map<number, CatalogueSkill>
	gates?: SkillGates
	lastMatch?: MatchForAce | null
	/**
	 * A guest's lineup: every runner is a plan, because a guest has no
	 * veterans. "She is planned" on all fifteen is noise there, so those lines
	 * are left out, and an empty slot asks for a runner.
	 */
	guest?: boolean
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

/** Every line that is a plain fact of the lineup as it stands. */
export function facts({ rules, races, perRace, book, skillsById, gates, guest = false }: FindingsInput): Finding[] {
	const out: Finding[] = []
	// Good Positioning is one line mid-race and one late: what a second runner on a strategy can miss.
	const { position } = startAndPosition(rules)

	for (const race of TRIALS_RACES) {
		const slots = races[race.key].slice(0, perRace)

		for (const [style, count] of sharedStyles(slots)) {
			const sharing = slots.flatMap((slot) => (slot && slot.style === style ? [slot] : []))
			const names = sharing.map((slot) => book.umasById.get(slot.uma)?.name ?? "Unknown uma")
			out.push({
				kind: "note", race, weight: 3, who: sharing.map((slot) => slot.uma),
				title: `${names.join(" and ")} ${count === 2 ? "both" : "all"} run ${styleLabel(style)}`,
				text: "Good Positioning goes to one runner per strategy, and other teams' runners contest it too.",
				amount: formatPoints(position * (count - 1)), sub: "a race at most",
			})
		}

		slots.forEach((slot, index) => {
			const place: TrialsPlace = { race: race.key, index }
			if (!slot) {
				out.push({
					kind: "rank", race, weight: 1, who: [], title: `${race.label}, slot ${index + 1} is empty`,
					text: "An empty slot adds nothing to Team Rank and scores nothing.", amount: "0", sub: "Team Rank", place, action: guest ? "Add a runner" : "Add a veteran",
				})
				return
			}
			const subject = slotSubject(slot, race, book)
			const name = subject.uma?.name ?? "Unknown uma"
			if (subject.kind === "plan") {
				if (guest) return
				out.push({
					kind: "rank", race, weight: 2, who: [slot.uma], title: `${name} is planned`,
					text: "She counts toward Team Rank once one of your veterans is linked to the slot.", amount: "0", sub: "Team Rank for now", place, action: "Open the slot",
				})
				return
			}
			const veteran = subject.veteran
			if (!veteran) return
			if (subject.score == null) {
				out.push({
					kind: "rank", race, weight: 2, who: [slot.uma], title: `${name} has no evaluation`,
					text: "Add her evaluation in your Collection and she counts toward Team Rank.", amount: "0", sub: "Team Rank for now", place, action: "Open the slot",
				})
			} else {
				const rates = slotRates(rules, subject.apt, race, slot.style)
				const counted = ratingOf(rules, subject.score, subject.apt, race, slot.style)
				const low: string[] = []
				if (rates.distance !== null && rates.distance < 1) low.push(`${race.distanceName} ${aptitudeLetter(subject.apt[race.distance])}`)
				if (rates.surface !== null && rates.surface < 1) low.push(`${race.surfaceName} ${aptitudeLetter(subject.apt[race.surface])}`)
				if (rates.style !== null && rates.style < 1) low.push(`${styleLabel(slot.style)} ${aptitudeLetter(subject.apt[slot.style])}`)
				if (low.length) {
					out.push({
						kind: "rank", race, weight: subject.score - counted, who: [slot.uma], title: `${name} is ${low.join(" and ")}`,
						text: `${formatPoints(counted)} of her ${formatPoints(subject.score)} counts toward Team Rank here.`,
						amount: `-${formatPoints(subject.score - counted)}`, sub: "Team Rank", place, action: "Open the slot",
					})
				}
				if (ratingIsCeiling(subject.apt, race, slot.style)) {
					out.push({
						kind: "rank", race, weight: 0, who: [slot.uma], title: `${name} has a blank letter`,
						text: `Her ${formatPoints(counted)} here is the most she can count. Her real letter may lower it.`,
						amount: formatPoints(counted), sub: "at most", place, action: "Open the slot",
					})
				}
			}
			const offer = slotOffer(rules, veteran, race, slot.style, skillsById, gates)
			if (offer !== "unknown" && offer.locked.length) {
				const shown = offer.locked.slice(0, 3).map((skill) => `${skill.name} (${skill.why})`)
				if (offer.locked.length > 3) shown.push(`${offer.locked.length - 3} more`)
				out.push({
					kind: "skill", race, weight: offer.lockedPoints, count: offer.locked.length, who: [slot.uma],
					title: `${name}: ${offer.locked.length} ${plural(offer.locked.length, "skill", "skills")} cannot fire in ${race.label}`,
					text: shown.join(" · "), amount: formatPoints(offer.lockedPoints), sub: "never on offer", place, action: "Open the slot",
				})
			}
		})
	}
	return out
}

/**
 * The one Ace note, from the last match alone: a team-mate who took more base
 * points than her race's Ace. The biggest gap only. Silent when no match is
 * on record, or once that race's lineup has changed since.
 */
export function aceNote({ rules, races, perRace, book, lastMatch }: FindingsInput): Finding | null {
	if (!lastMatch) return null
	const bonus = aceBonus(rules)
	let top: { gap: number; race: TrialsRace; index: number; hers: number; aces: number; uma: number; aceUma: number } | null = null
	for (const played of lastMatch.races) {
		const race = trialsRace(played.race)
		const slots = races[played.race].slice(0, perRace)
		// The same runners in the same places, or the match no longer speaks for this race.
		if (played.runners.length === 0 || played.runners.some((runner, index) => runner.veteran == null || slots[index]?.trained_uma !== runner.veteran)) continue
		const ace = played.runners[0]
		played.runners.forEach((runner, index) => {
			const slot = slots[index]
			const aceSlot = slots[0]
			if (index === 0 || !slot || !aceSlot || runner.base <= ace.base) return
			const gap = runner.base - ace.base
			if (!top || gap > top.gap) top = { gap, race, index, hers: runner.base, aces: ace.base, uma: slot.uma, aceUma: aceSlot.uma }
		})
	}
	if (!top) return null
	const found: { gap: number; race: TrialsRace; index: number; hers: number; aces: number; uma: number; aceUma: number } = top
	const name = (uma: number) => book.umasById.get(uma)?.name ?? "Unknown uma"
	return {
		kind: "note", race: found.race, weight: 5, who: [found.uma, found.aceUma],
		title: `${name(found.uma)} outscored your ${found.race.label} Ace`,
		text: `In your match of ${lastMatch.playedText} she took ${formatPoints(found.hers)} points before bonuses to ${name(found.aceUma)}'s ${formatPoints(found.aces)}. The Ace's own points count ${Math.round(bonus * 100)}% more.`,
		amount: `+${formatPoints(found.gap * bonus)}`, sub: "in that match", place: { race: found.race.key, index: found.index }, action: "Open the slot",
	}
}

const ORDER: FindingKind[] = ["skill", "rank", "note"]

/** Every line, grouped (skills, Team Rank, worth knowing) and biggest first inside a group. */
export function findings(input: FindingsInput): Finding[] {
	const out = facts(input)
	const ace = aceNote(input)
	if (ace) out.push(ace)
	return out.sort((a, b) => (a.kind === b.kind ? b.weight - a.weight : ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)))
}
