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
 *           (it can be the right call), and a team-mate who outscores her
 *           race's Ace (over the stored matches when there are enough,
 *           else in the last match read: `aceNote`)
 *
 * ONLY THE ACE NOTE READS MATCHES. Every other line is a fact of the lineup
 * as it stands (letters, plans, empty slots, skills against the slot), so
 * none of them quotes one match while many are stored.
 *
 * WHAT IT NEVER DOES
 *
 *   It predicts no placing, margin, time or match score.
 *   It NAMES NO REPLACEMENT (the team, 2026-12-12): no line carries a veteran
 *   who is not already in the slot the line is about. A test holds that on a
 *   lineup with a stronger bench. Comparing two veterans is the player's own
 *   move, from the picker.
 *   A line's one button only opens the slot it is about.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { CatalogueSkill } from "../types/pvpTeam"
import type { StoredMatch, TeamTrialsRules, TrialsPlace, TrialsRaceKey, TrialsRaces, TrialsSlot } from "../types/teamTrials"
import { sharedStyles, slotSubject, type TrialsBook } from "./teamTrialsLineup"
import { aceBonus, slotOffer, startAndPosition, type SkillGates } from "./teamTrialsOffer"
import {
	TRIALS_RACES, aptitudeLetter, formatPoints, ratingIsCeiling, ratingOf, slotRates, styleLabel, type TrialsRace,
} from "./teamTrialsRating"
import { PERCENTILE_FLOOR } from "./teamTrialsStats"
import { runnerKey, runnerKeyOf } from "./trainedUmaKeys"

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
 * The last match read on this device, as much as the Ace note needs when the
 * stored matches are too few to argue from: per race, each of the player's
 * runners by her veteran id and her points before bonuses, Ace first.
 * `playedText` is the match's date, already formatted for the reader.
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
	 * The account's stored matches (GET /team-trials/matches). "loading" while
	 * they are on their way: the Ace note waits for them rather than argue
	 * from one match they may contradict. Left out, the note has only the
	 * last match.
	 */
	stored?: readonly StoredMatch[] | "loading"
	/**
	 * A guest's lineup: every runner is a plan, because a guest has no
	 * veterans to link. "She is planned" on all fifteen is noise there, so
	 * those lines are left out.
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
				text: "Only one runner per strategy takes Good Positioning.",
				amount: formatPoints(position * (count - 1)), sub: "a race at most",
			})
		}

		slots.forEach((slot, index) => {
			const place: TrialsPlace = { race: race.key, index }
			if (!slot) {
				out.push({
					kind: "rank", race, weight: 1, who: [], title: `${race.label}, slot ${index + 1} is empty`,
					text: "Nothing here counts.", amount: "0", sub: "Team Rank", place, action: "Add an uma",
				})
				return
			}
			const subject = slotSubject(slot, book)
			const name = subject.uma?.name ?? "Unknown uma"
			if (subject.kind === "plan") {
				if (guest) return
				out.push({
					kind: "rank", race, weight: 2, who: [slot.uma], title: `${name} is planned`,
					text: "Link one of your veterans to count her.", amount: "0", sub: "Team Rank for now", place, action: "Open the slot",
				})
				return
			}
			const veteran = subject.veteran
			if (!veteran) return
			if (subject.score == null) {
				out.push({
					kind: "rank", race, weight: 2, who: [slot.uma], title: `${name} has no evaluation`,
					text: "Add her evaluation in your Collection.", amount: "0", sub: "Team Rank for now", place, action: "Open the slot",
				})
			} else {
				// Her evaluation today, at the letters it was earned at: her veteran's, a
				// Stronger runner's too (subject.apt may be the ones her new career starts with).
				const apt = veteran.apt
				const rates = slotRates(rules, apt, race, slot.style)
				const counted = ratingOf(rules, subject.score, apt, race, slot.style)
				const low: string[] = []
				if (rates.distance !== null && rates.distance < 1) low.push(`${race.distanceName} ${aptitudeLetter(apt[race.distance])}`)
				if (rates.surface !== null && rates.surface < 1) low.push(`${race.surfaceName} ${aptitudeLetter(apt[race.surface])}`)
				if (rates.style !== null && rates.style < 1) low.push(`${styleLabel(slot.style)} ${aptitudeLetter(apt[slot.style])}`)
				if (low.length) {
					out.push({
						kind: "rank", race, weight: subject.score - counted, who: [slot.uma], title: `${name} is ${low.join(" and ")}`,
						text: `${formatPoints(counted)} of her ${formatPoints(subject.score)} counts toward Team Rank here.`,
						amount: `-${formatPoints(subject.score - counted)}`, sub: "Team Rank", place, action: "Open the slot",
					})
				}
				if (ratingIsCeiling(apt, race, slot.style)) {
					out.push({
						kind: "rank", race, weight: 0, who: [slot.uma], title: `${name} has a blank letter`,
						text: "Fill in her letter in your Collection.",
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
 * Two runners' points before bonuses, averaged over the stored matches where
 * BOTH ran `race`, found by the statistics' key for each veteran
 * (`runnerKey`, utils/trainedUmaKeys.ts). Rounded to whole points,
 * the figures the note prints. Which places they ran from does not matter:
 * before bonuses, the Ace's place adds nothing.
 */
function pairedBase(stored: readonly StoredMatch[], race: TrialsRaceKey, aceKey: string, herKey: string) {
	let matches = 0
	let aces = 0
	let hers = 0
	for (const match of stored) {
		let ace: number | null = null
		let her: number | null = null
		for (const runner of match.runners) {
			if (runner.race !== race || runner.import_key == null) continue
			const key = runnerKey(runner.import_key, runner.card)
			if (key === aceKey) ace = runner.base
			else if (key === herKey) her = runner.base
		}
		if (ace == null || her == null) continue
		matches += 1
		aces += ace
		hers += her
	}
	return { matches, aces: matches ? Math.round(aces / matches) : 0, hers: matches ? Math.round(hers / matches) : 0 }
}

/** A team-mate ahead of her race's Ace: by how much, and over how many matches (null: the last match read). */
interface AceGap {
	gap: number
	race: TrialsRace
	index: number
	hers: number
	aces: number
	uma: number
	aceUma: number
	over: number | null
}

/**
 * The one Ace note: a team-mate who takes more base points than her race's
 * Ace. One note at most, the biggest gap.
 *
 * FROM THE AVERAGES WHEN THERE ARE ENOUGH MATCHES (the team, 2026-12-19: no
 * single match quoted when there are 11 matches of data). For
 * the Ace and each team-mate, the stored matches where both ran this race
 * are counted; at PERCENTILE_FLOOR (5) or more, the race page's floor for
 * reading her spread, their averages before bonuses decide, EITHER WAY: an
 * Ace who averages more gets no note, whatever the last match said (a note
 * its own figures contradict is the spurious advice the team warned of,
 * 2026-12-11). The average, not the median: the figure is the points gained
 * per match, and an average of matches is what adds up to that; the board's
 * "Match averages" are averages too.
 *
 * Under the floor the pair has the last match read on this device alone, as
 * before: silent without one, or once that race's lineup has changed since.
 * A note from the averages outranks one from a single match, whatever their
 * sizes: it is the better argued.
 *
 * Worked example, five Long matches where both ran, the Ace's points before
 * bonuses 15,000 / 16,000 / 15,500 / 14,500 / 16,000 and her team-mate's
 * 22,000 / 21,000 / 20,500 / 23,000 / 22,000: averages 15,400 and 21,700,
 * a gap of 6,300, and with the Ace's 10% on her points instead, +630 a match.
 * The gap is worked from the two rounded averages the note prints, so it
 * checks by eye; a gap that rounds to +0 is no note.
 */
export function aceNote({ rules, races, perRace, book, lastMatch, stored }: FindingsInput): Finding | null {
	if (stored === "loading") return null
	const bonus = aceBonus(rules)
	const keyOf = (slot: TrialsSlot) => (slot.trained_uma != null ? runnerKeyOf(book.veteransById.get(slot.trained_uma), book.umasById) : null)
	const gain = (gap: number) => Math.round(gap * bonus)
	let averaged: AceGap | null = null
	let single: AceGap | null = null
	for (const race of TRIALS_RACES) {
		const slots = races[race.key].slice(0, perRace)
		const aceSlot = slots[0]
		if (!aceSlot) continue
		const aceKey = keyOf(aceSlot)
		// The last match speaks for this race only with the same runners in the same places.
		const played = lastMatch?.races.find((entry) => entry.race === race.key)
		const sameRunners =
			played && played.runners.length > 0 && !played.runners.some((runner, index) => runner.veteran == null || slots[index]?.trained_uma !== runner.veteran)
		for (const [index, slot] of slots.entries()) {
			if (index === 0 || !slot) continue
			const herKey = keyOf(slot)
			const pair = stored && aceKey != null && herKey != null ? pairedBase(stored, race.key, aceKey, herKey) : null
			if (pair && pair.matches >= PERCENTILE_FLOOR) {
				const gap = pair.hers - pair.aces
				if (gain(gap) > 0 && (!averaged || gap > averaged.gap)) {
					averaged = { gap, race, index, hers: pair.hers, aces: pair.aces, uma: slot.uma, aceUma: aceSlot.uma, over: pair.matches }
				}
				// Enough matches: the averages have decided, and the last match is not asked.
				continue
			}
			const runner = sameRunners ? played.runners[index] : undefined
			if (!played || !runner) continue
			const gap = runner.base - played.runners[0].base
			if (gain(gap) > 0 && (!single || gap > single.gap)) {
				single = { gap, race, index, hers: runner.base, aces: played.runners[0].base, uma: slot.uma, aceUma: aceSlot.uma, over: null }
			}
		}
	}
	const found = averaged ?? single
	if (!found) return null
	const name = (uma: number) => book.umasById.get(uma)?.name ?? "Unknown uma"
	const figures = `${formatPoints(found.hers)} to ${name(found.aceUma)}'s ${formatPoints(found.aces)}, before bonuses.`
	return {
		kind: "note", race: found.race, weight: 5, who: [found.uma, found.aceUma],
		title: `${name(found.uma)} outscored your ${found.race.label} Ace`,
		// The team's wording for an average over many matches (2026-12-19): "11 Match Average". It
		// leaves out the Ace's 10%: the score table on the same tab says it ("The Ace"), and fewer
		// words win (copy.md). The single-match wording is kept as it was.
		text:
			found.over != null
				? `${found.over} match average: ${figures}`
				: `Match of ${lastMatch?.playedText}: ${figures} The Ace's points count ${Math.round(bonus * 100)}% more.`,
		amount: `+${formatPoints(gain(found.gap))}`, sub: found.over != null ? "per match" : "in that match",
		place: { race: found.race.key, index: found.index }, action: "Open the slot",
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
