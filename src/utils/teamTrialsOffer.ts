/**
 * Points on offer: what a veteran's own skills can add in ONE race in THE
 * SLOT she is placed in, if every one of them fires, plus the start and
 * position lines every runner can take. It is never a forecast: no placing,
 * no margin, no time (notes/team-trials-plan.md, "The Score check").
 *
 * Worked example (an Ace, 3★, unique level 5, 4 gold skills, 16 white):
 *
 *   Unique Skill Lvl 5 (3★+)   2,500
 *   Rare Skill x4              4,800
 *   Skill x16                  8,000
 *   Strong Start               1,000
 *   Good Positioning, twice    2,000
 *
 * The site counts the skills only (the team, 2026-12-19): `total` is 15,300
 * here, and that is her "If all activate" (`ifAllActivate`) in ANY slot, the
 * Ace's included. The Ace's 10% (1,530) is a bonus like the match's others:
 * `offerBonuses` takes it on the same 15,300, and the race page lists it under
 * "With bonuses" (2026-12-20, a revision to web #696: base figures then read
 * the same way in every column, and the Ace's share is counted on the base
 * the way every other bonus is). Whether the start and position lines count
 * is ONE switch below, and every figure that reads an offer (the race page's
 * "Base score", the picker's order and its "on offer here", the Compare
 * window) follows it through `total`.
 *
 * WHERE THE NUMBERS COME FROM. Every figure is a row of the game's score
 * table, which arrives from the API (`rules.scores`), never a constant here.
 * A "skill fired" row is condition type 8: value 1 is the skill's rarity
 * (1 white, 2 gold, 3 a 1-2★ uma's unique, 4 and 5 a 3★+ uma's, 6 evolved)
 * and, for a unique, value 2 is its level.
 *
 * A NEGATIVE SKILL (the catalogue's `tier` -1) is left out: the game's own
 * line says "negative skills not included".
 *
 * A VETERAN WITH NO SKILLS ON RECORD is "unknown", never 0: a hand entry that
 * lists none has not been told to the site, which is not the same as having none.
 *
 * WHETHER A SKILL CAN FIRE IN A SLOT (`gates`, optional). A slot fixes the
 * distance type, the surface and the strategy for good. When the API sends,
 * per skill, the slots it can fire in and those where it needs the right day
 * (two bit masks, the layout below), a skill that cannot fire here is left
 * out and listed, and one that needs the day's draw is counted and listed.
 * Without the masks every skill on record is counted. Reading skills per slot
 * is the plan's open question 2; this util is ready for either answer.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { CatalogueSkill } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsRaceKey, TrialsStyle } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { TRIALS_STYLES, type TrialsRace } from "./teamTrialsRating"

// The score table's condition types.
const LINE_SKILL = 8
const LINE_START = 7
const LINE_POSITION = 9
// The bonus table's condition types: the Ace, and the Opponent Rating Bonus.
const BONUS_ACE = 1
const BONUS_OPPONENT = 3

const RARITY_WHITE = 1
const RARITY_GOLD = 2
const RARITY_EVOLVED = 6
const isUnique = (rarity: number) => rarity >= 3 && rarity <= 5

/**
 * Per skill id: the slots it can fire in (`can`) and those where it needs
 * the day's course, season or weather to (`day`). Bit
 * `(distance - 1) * 8 + (surface - 1) * 4 + (strategy - 1)`, with the skill
 * conditions' own numbers: distance 1..4 (Sprint, Mile, Medium, Long),
 * surface 1 Turf and 2 Dirt, strategy 1..4 (Front, Pace, Late, End).
 */
export type SkillGates = Map<number, { can: number; day: number }>

/** What a slot fixes, in the skill conditions' numbers: [distance type, surface]. The Dirt race is a Mile. */
const SLOT_GATE: Record<TrialsRaceKey, [number, number]> = {
	sprint: [1, 1], mile: [2, 1], medium: [3, 1], long: [4, 1], dirt: [2, 2],
}
const DISTANCE_WORDS = ["", "Sprint", "Mile", "Medium", "Long"]

const gateBit = (distance: number, surface: number, strategy: number) => (distance - 1) * 8 + (surface - 1) * 4 + (strategy - 1)
const styleNumber = (style: TrialsStyle) => TRIALS_STYLES.findIndex((entry) => entry.key === style) + 1
const bitSet = (mask: number, bit: number) => ((mask >>> bit) & 1) === 1

/** "yes", "day" (it needs the day's draw) or "no" (it can never fire in this slot). */
export function firesIn(gate: { can: number; day: number } | undefined, race: TrialsRaceKey, style: TrialsStyle): "yes" | "day" | "no" {
	if (!gate) return "yes"
	const bit = gateBit(...SLOT_GATE[race], styleNumber(style))
	if (!bitSet(gate.can, bit)) return "no"
	return bitSet(gate.day, bit) ? "day" : "yes"
}

/** What a skill asks for, in plain words: "Front only", "Medium only", "Pace or Late, Medium only". */
export function asksFor(gate: { can: number }): string {
	const ok = (distance: number, surface: number, strategy: number) => bitSet(gate.can, gateBit(distance, surface, strategy))
	const four = [1, 2, 3, 4]
	const two = [1, 2]
	const strategies = four.filter((strategy) => four.some((distance) => two.some((surface) => ok(distance, surface, strategy))))
	const distances = four.filter((distance) => four.some((strategy) => two.some((surface) => ok(distance, surface, strategy))))
	const surfaces = two.filter((surface) => four.some((distance) => four.some((strategy) => ok(distance, surface, strategy))))
	const parts: string[] = []
	if (strategies.length < 4) parts.push(strategies.map((strategy) => TRIALS_STYLES[strategy - 1].label).join(" or "))
	if (distances.length < 4) parts.push(distances.map((distance) => DISTANCE_WORDS[distance]).join(" or "))
	if (surfaces.length < 2) parts.push(surfaces[0] === 1 ? "Turf" : "Dirt")
	return `${parts.join(", ")} only`
}

/** The game's line for one skill firing: by rarity, and by level for a unique. 0 when the table has no row. */
export function skillPoints(rules: TeamTrialsRules, rarity: number, level: number): number {
	const lines = rules.scores.filter((line) => line.condition_type === LINE_SKILL && line.condition_value_1 === rarity)
	if (!isUnique(rarity)) return lines[0]?.score ?? 0
	// A level the table doesn't list takes the nearest level under it.
	const byLevel = [...lines].sort((a, b) => b.condition_value_2 - a.condition_value_2)
	return (byLevel.find((line) => line.condition_value_2 <= level) ?? byLevel[byLevel.length - 1])?.score ?? 0
}

/** Strong Start, and the two Good Positioning lines together. */
export function startAndPosition(rules: TeamTrialsRules): { start: number; position: number } {
	const sum = (type: number) => rules.scores.filter((line) => line.condition_type === type).reduce((total, line) => total + line.score, 0)
	return { start: sum(LINE_START), position: sum(LINE_POSITION) }
}

/** The Ace's bonus as a fraction (0.1 for 10%). */
export function aceBonus(rules: TeamTrialsRules): number {
	const row = rules.bonuses.find((bonus) => bonus.condition_type === BONUS_ACE)
	return row ? row.score_rate / 10000 : 0
}

export interface LockedSkill {
	name: string
	points: number
	/** "Front only", "Pace, Medium only". */
	why: string
}

export interface SlotOffer {
	/** Her unique, when it can fire here. */
	unique: { name: string; level: number; points: number } | null
	gold: number
	evolved: number
	white: number
	/** The white skills counted, by name, in her own order. */
	whiteNames: string[]
	/** One gold, evolved or white skill's line, for "4 × 1,200". */
	each: { gold: number; evolved: number; white: number }
	/** Skills counted, and skills on record (negatives aside). */
	counted: number
	owned: number
	/** Her counted skills' points, if all of them fire. */
	skillPoints: number
	/** The start and position lines every runner can take, counted in `total` only when the switch below says. */
	start: number
	position: number
	/** What every figure reads (`baseScore`): `skillPoints`, plus the start and position lines when the switch says; before her placing and every bonus, the Ace's included. */
	total: number
	/** Counted, and needs the right day: names. */
	day: string[]
	/** Cannot fire in this slot: left out of every figure above. */
	locked: LockedSkill[]
	lockedPoints: number
}

/**
 * THE ONE SWITCH for what an offer counts (the team, 2026-12-19;
 * notes/team-trials-plan-3.md, item 12): Strong Start and Good Positioning
 * are no longer listed on the race page, and while this is false they leave
 * every total too, so a total adds up exactly what is listed, and the Ace's
 * 10% and every bonus are taken on her skills alone. The team confirmed it on
 * 2026-12-20 (they leave the total); true would put them
 * back in every total (and under the Ace's share) without listing them.
 *
 * `slotOffer` applies it once, to `total`, and everything reads `total`
 * (one figure everywhere, decided 2026-12-20), so the race page, the picker
 * and the Compare window never disagree about one runner. The Score check's
 * "What scores in a race" table still lists both lines: it describes the
 * game, not her offer.
 */
const BASE_SCORE_COUNTS_START_AND_POSITION = false

/** An offer's total: her counted skills, and the start and position lines when the switch above says (the parameter is for its test). */
export function baseScore(offer: Pick<SlotOffer, "skillPoints" | "start" | "position">, withStartAndPosition = BASE_SCORE_COUNTS_START_AND_POSITION): number {
	return offer.skillPoints + (withStartAndPosition ? offer.start + offer.position : 0)
}

/**
 * "If all activate": her base with every counted skill activating, before ANY
 * bonus, the Ace's 10% included: the same figure whichever slot she is in, so
 * two runners' base figures compare directly. The one figure the race page's
 * gold band, the picker's "on offer here" and the Compare window all show,
 * read through here so none of them decides alone what it holds. The Ace's
 * share is `offerBonuses().ace`, listed and added under "With bonuses".
 */
export function ifAllActivate(offer: Pick<SlotOffer, "total">): number {
	return offer.total
}

/**
 * Her gold skills and her evolved ones as ONE line (the team: one line for
 * both, with a footnote for the one or two evolved skills, no row of their
 * own). An evolved skill is a gold one trained further, and the game's table
 * prices both at 1,200 today, so the line reads "6 × 1,200". `each` is that
 * one price, or null when the table prices the two apart (the line then
 * names both); `points` adds each at its own price either way.
 */
export function goldLine(offer: SlotOffer): { count: number; evolved: number; points: number; each: number | null } {
	const { gold, evolved, each } = offer
	const one = gold === 0 ? each.evolved : evolved === 0 || each.gold === each.evolved ? each.gold : null
	return { count: gold + evolved, evolved, points: gold * each.gold + evolved * each.evolved, each: one }
}

export function slotOffer(
	rules: TeamTrialsRules,
	veteran: Pick<TrainedUma, "skills">,
	race: TrialsRace,
	style: TrialsStyle,
	skillsById: Map<number, CatalogueSkill>,
	gates?: SkillGates
): SlotOffer | "unknown" {
	if (veteran.skills.length === 0) return "unknown"
	const { start, position } = startAndPosition(rules)
	const offer: SlotOffer = {
		unique: null, gold: 0, evolved: 0, white: 0, whiteNames: [],
		each: { gold: skillPoints(rules, RARITY_GOLD, 1), evolved: skillPoints(rules, RARITY_EVOLVED, 1), white: skillPoints(rules, RARITY_WHITE, 1) },
		counted: 0, owned: 0, skillPoints: 0, start, position, total: 0, day: [], locked: [], lockedPoints: 0,
	}
	for (const owned of veteran.skills) {
		const skill = skillsById.get(owned.skill)
		// A skill the catalogue doesn't have can't be priced; a negative one never scores.
		if (!skill || skill.tier === -1) continue
		offer.owned += 1
		const points = skillPoints(rules, skill.rarity, owned.level)
		const gate = gates?.get(owned.skill)
		const fires = firesIn(gate, race.key, style)
		if (fires === "no" && gate) {
			offer.locked.push({ name: skill.name, points, why: asksFor(gate) })
			offer.lockedPoints += points
			continue
		}
		if (fires === "day") offer.day.push(skill.name)
		if (isUnique(skill.rarity)) offer.unique = { name: skill.name, level: owned.level, points }
		else if (skill.rarity === RARITY_GOLD) offer.gold += 1
		else if (skill.rarity === RARITY_EVOLVED) offer.evolved += 1
		else {
			offer.white += 1
			offer.whiteNames.push(skill.name)
		}
		offer.counted += 1
		offer.skillPoints += points
	}
	offer.total = baseScore(offer)
	return offer
}

/**
 * The bonuses a slot's offer would take in a match (owner, 2026-12-16:
 * "add both", notes/team-trials-plan-2.md, "Bonuses on On offer").
 *
 * The rule the match files proved (notes/team-trials-plan.md, "What a real
 * match says"): every bonus is a share of a line's base, rounded UP, and
 * the bonuses add. They are taken here on the offer's total in one go, so a
 * figure can sit a few points off the game's line-by-line sum, which is
 * within what "about" already says.
 *
 *   Ace             the bonus table's own rate (10%), only in an Ace slot
 *   Support Bonus   the account's support card bonus, as a match file gives
 *                   it in hundredths of a percent (2941 is 29.41%). Null
 *                   when no match has been read: the line shows nothing.
 *   Opponent Rating the first-hand formula is opponent / (yours + 200,000 -
 *                   opponent). Against an opponent rated the same as you
 *                   that is yours / 200,000, which needs no figure about any
 *                   opponent: only the player's own Team Rank. The 200,000 is
 *                   the bonus table's `score_rate`, never a constant here.
 *
 * Streak bonuses (2% to 5%) are left out: they depend on the order of a
 * match's wins.
 *
 * Worked example, a tester's Ace from the release screenshot (19,200 base,
 * support 2941, Team Rank 323,170):
 *
 *   base                     19,200
 *   Ace, 10%                 +1,920
 *   Support Bonus, 29.41%    +5,647   (19,200 x 0.2941 = 5,646.72, up)
 *   Opponent, 161.585%      +31,025   (19,200 x 1.61585 = 31,024.32, up)
 *   with bonuses             57,792
 */
export interface OfferBonuses {
	ace: number
	/** As a fraction (0.2941), and its points; both null without a match read. */
	supportRate: number | null
	support: number | null
	/** As a fraction (1.61585), and its points; both null without a Team Rank. */
	opponentRate: number | null
	opponent: number | null
	/** The base plus every bonus that is known. */
	total: number
}

export function offerBonuses(rules: TeamTrialsRules, base: number, { ace, support, teamRank }: {
	ace: boolean
	/** The match file's `support_card_bonus`, hundredths of a percent; null when none was read. */
	support: number | null
	/** The player's own Team Rank; null or 0 when the lineup counts nothing yet. */
	teamRank: number | null
}): OfferBonuses {
	// Each share as a ratio of whole numbers, divided once. Multiplying by a
	// rate first can land a hair over a whole number (10,000 x 0.0061 is
	// 61.00000000000001), and rounding that UP gives one point too many. An
	// integer over an integer comes out exact whenever it divides.
	const share = (over: number, under: number) => Math.ceil((base * over) / under)
	const aceRow = rules.bonuses.find((bonus) => bonus.condition_type === BONUS_ACE)
	const acePoints = ace && aceRow ? share(aceRow.score_rate, 10000) : 0
	const hasSupport = support != null && support > 0
	const opponentRow = rules.bonuses.find((bonus) => bonus.condition_type === BONUS_OPPONENT)
	const hasOpponent = teamRank != null && teamRank > 0 && opponentRow != null && opponentRow.score_rate > 0
	const supportRate = hasSupport ? support / 10000 : null
	const opponentRate = hasOpponent ? teamRank / opponentRow.score_rate : null
	const supportPoints = hasSupport ? share(support, 10000) : null
	const opponentPoints = hasOpponent ? share(teamRank, opponentRow.score_rate) : null
	return {
		ace: acePoints,
		supportRate,
		support: supportPoints,
		opponentRate,
		opponent: opponentPoints,
		total: base + acePoints + (supportPoints ?? 0) + (opponentPoints ?? 0),
	}
}
