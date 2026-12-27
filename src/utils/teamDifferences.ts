/**
 * What differs between two of a player's teams for one event ("Compare teams"
 * on My team, notes/compare-teams-plan.md). Pure, and over two member lists
 * rather than two saved teams, so a gallery post's team fits it too.
 *
 * It says what differs and never which team is better: no totals, no score
 * (the owner's rule for every compare window).
 */

import { familySources, guideSkillsByCategory, type GuideSkillPick } from "./pvpGuide"
import { teamSkillSources } from "./pvpTeams"
import { GRANDPARENTS, parentAt, type ParentGames } from "./parents"
import type { Relative, VeteranGame } from "./veteranGameData"
import type { ParentPosition, PlannedParent } from "../types/parents"
import type { PvpGuide, PvpStyle } from "../types/pvpGuide"
import type { CatalogueSupportCard, CatalogueUma, PvpTeamMember } from "../types/pvpTeam"

/** One row of the window: an uma of the left team beside one of the right. Null: that team has nobody left to pair. */
export interface MemberPair {
	left: PvpTeamMember | null
	right: PvpTeamMember | null
}

const PARENT_PLACES: readonly ParentPosition[] = [1, 2]

const inOrder = (members: readonly PvpTeamMember[]) => [...members].sort((a, b) => a.position - b.position)

/**
 * The umas two by two: the same character first (another outfit is still her),
 * then the same running style, then team order. So a team put in another order
 * doesn't read as changed. In the left team's order, whoever is left over last.
 */
export function pairMembers(
	left: readonly PvpTeamMember[],
	right: readonly PvpTeamMember[],
	umasById: ReadonlyMap<number, Pick<CatalogueUma, "character_id">>
): MemberPair[] {
	const lefts = inOrder(left)
	const spare = inOrder(right)
	const partners = new Map<PvpTeamMember, PvpTeamMember>()
	const pairUp = (matches: (a: PvpTeamMember, b: PvpTeamMember) => boolean) => {
		for (const member of lefts) {
			if (partners.has(member)) continue
			const at = spare.findIndex((other) => matches(member, other))
			if (at !== -1) partners.set(member, spare.splice(at, 1)[0])
		}
	}
	pairUp((a, b) => {
		if (a.uma === b.uma) return true
		// Two umas the game files haven't numbered are not one character.
		const character = umasById.get(a.uma)?.character_id ?? null
		return character !== null && character === umasById.get(b.uma)?.character_id
	})
	pairUp((a, b) => a.style === b.style)
	pairUp(() => true)
	return [...lefts.map((member) => ({ left: member, right: partners.get(member) ?? null })), ...spare.map((member) => ({ left: null, right: member }))]
}

/** What is in `from` and not in `other`, counted: a placeholder card can be in one deck twice. */
function cardsOnlyIn(from: PvpTeamMember | null, other: PvpTeamMember | null): number[] {
	const others = (other?.cards ?? []).map((entry) => entry.support_card)
	return [...(from?.cards ?? [])]
		.sort((a, b) => a.slot - b.slot)
		.map((entry) => entry.support_card)
		.filter((card) => {
			const at = others.indexOf(card)
			if (at === -1) return true
			others.splice(at, 1)
			return false
		})
}

/**
 * The cards only one of two decks has, by card id in slot order. Slots don't
 * count: a card that moved to the borrow slot is the same card.
 */
export function cardDifferences(left: PvpTeamMember | null, right: PvpTeamMember | null): { left: number[]; right: number[] } {
	return { left: cardsOnlyIn(left, right), right: cardsOnlyIn(right, left) }
}

/** Best tier first, a skill with no tier last. */
const tierRank = (tier: number | null) => tier ?? Number.MAX_SAFE_INTEGER

/** A recommended skill one team gets and the other doesn't, and what gives it ("Kitasan Black (hint)"). */
export interface SkillDifference extends GuideSkillPick {
	sources: string[]
}

/**
 * The guide's recommended skills only one of the teams gets, best tier first.
 *
 * Whether a team gets a skill is the Recommended skills panel's rule and no
 * other (teamSkillSources, familySources), so the window and the panel's ticks
 * never disagree. Counted: the guide's skills for everyone, and those for any
 * style either team runs. A runaway reads the Front ones too, as in the pickers.
 */
export function skillDifferences(
	guide: PvpGuide,
	left: PvpTeamMember[],
	right: PvpTeamMember[],
	index: { umasById: Map<number, Pick<CatalogueUma, "name" | "skills">>; cardsById: Map<number, Pick<CatalogueSupportCard, "name" | "skills">> }
): { left: SkillDifference[]; right: SkillDifference[] } {
	const styles = new Set<PvpStyle>(["everyone"])
	for (const member of [...left, ...right]) {
		styles.add(member.style)
		if (member.style === "runaway") styles.add("front")
	}
	// The rows first, then the merge: a skill's tier is the best one the guide
	// gives it for these styles, never for a style nobody here runs.
	const picks = guideSkillsByCategory({ ...guide, skill_recommendations: guide.skill_recommendations.filter((row) => styles.has(row.style)) })
		.flatMap((group) => group.skills)
		.sort((a, b) => tierRank(a.tier) - tierRank(b.tier))
	const leftSources = teamSkillSources(left, index.umasById, index.cardsById)
	const rightSources = teamSkillSources(right, index.umasById, index.cardsById)
	const found: { left: SkillDifference[]; right: SkillDifference[] } = { left: [], right: [] }
	for (const pick of picks) {
		const onLeft = familySources(leftSources, pick.skill)
		const onRight = familySources(rightSources, pick.skill)
		if (onLeft && !onRight) found.left.push({ ...pick, sources: onLeft })
		if (onRight && !onLeft) found.right.push({ ...pick, sources: onRight })
	}
	return found
}

const sorted = (values: readonly number[]) => [...values].sort((a, b) => a - b)

/**
 * A family as one string, in any order: parent 1 and parent 2 pass on the same
 * things, so two who traded places are the same two. "" for nobody.
 */
const familyKey = (parents: readonly unknown[]) => parents.map((parent) => JSON.stringify(parent)).sort().join("|")

/** The parents planned for her, and the two planned under each. */
function plannedKey(member: PvpTeamMember): string {
	const parents = member.parents ?? []
	const one = (parent: PlannedParent) => [parent.uma, parent.trained_uma ?? null, sorted(parent.sparks ?? [])]
	return familyKey(
		PARENT_PLACES.flatMap((place) => {
			const parent = parentAt(parents, place)
			if (!parent) return []
			return [[...one(parent), familyKey(GRANDPARENTS[place].flatMap((under) => parentAt(parents, under) ?? []).map(one))]]
		})
	)
}

/** A veteran's own parents, and theirs, as her game file has them. */
function fileKey(game: VeteranGame): string {
	const one = (relative: Relative) => [relative.cardId, sorted(relative.sparks.map((spark) => spark.id))]
	return familyKey(game.parents.map((parent) => [...one(parent), familyKey(parent.grandparents.map(one))]))
}

/** Which outfits her two parents are, as the game's ids; null when one has none on record. */
function parentOutfits(ids: readonly (number | null | undefined)[]): string | null {
	const known = ids.filter((id) => id != null)
	return known.length === ids.length ? sorted(known).join() : null
}

/**
 * Whether the two umas of a pair have different parents, by the ones My team
 * shows for each: a linked veteran's own, from her game file, else the planned
 * ones (hooks/useMemberFamily.ts). Said only when it is known: never while a file
 * loads, nor of a veteran typed by hand, whose parents nobody wrote down.
 *
 * A file names umas by the game's ids and lists every spark, where a plan has
 * the site's ids and only the sparks somebody typed. So of one against the
 * other only the two outfits are compared: her plan, once she is trained from
 * it, is no difference.
 */
export function differentParents(
	{ left, right }: MemberPair,
	games: ParentGames,
	umasById: ReadonlyMap<number, Pick<CatalogueUma, "game_id">>
): boolean {
	if (!left || !right) return false
	const [a, b] = [left, right].map((member) => {
		const game = member.trained_uma == null ? null : games.get(member.trained_uma)
		if (member.trained_uma != null && !game?.parents.length) return null
		return game
			? { key: fileKey(game), file: true, outfits: parentOutfits(game.parents.map((parent) => parent.cardId)) }
			: {
					key: plannedKey(member),
					file: false,
					outfits: parentOutfits(PARENT_PLACES.flatMap((place) => parentAt(member.parents ?? [], place) ?? []).map((parent) => umasById.get(parent.uma)?.game_id)),
				}
	})
	if (!a || !b) return false
	if (a.file === b.file) return a.key !== b.key
	return a.outfits !== null && b.outfits !== null && a.outfits !== b.outfits
}

/**
 * Whether the two teams are one team, as a fresh duplicate is. Order and slots
 * don't count, as above. A linked veteran and planned parents do: "No
 * differences" has to be true. The planned ones aren't read while a veteran is
 * linked, whose own are shown then.
 */
export function sameTeam(pairs: readonly MemberPair[]): boolean {
	return pairs.every(({ left, right }) => {
		if (!left || !right) return false
		const cards = cardDifferences(left, right)
		return (
			left.uma === right.uma &&
			left.style === right.style &&
			(left.is_debuffer ?? false) === (right.is_debuffer ?? false) &&
			(left.trained_uma ?? null) === (right.trained_uma ?? null) &&
			(left.trained_uma != null || plannedKey(left) === plannedKey(right)) &&
			cards.left.length === 0 &&
			cards.right.length === 0
		)
	})
}
