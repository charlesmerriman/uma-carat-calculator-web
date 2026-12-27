/**
 * A My team uma's family (notes/pvp-parents-plan.md, PR 4): the parents to
 * draw, the stars they pass on, her affinity with them and the letters she
 * would start with.
 *
 * A VETERAN LINKED ON THE UMA HERSELF WINS: her real parents, from her game
 * file, read only. The planned ones stay saved and come back when she is
 * unlinked. A veteran typed by hand has no parents on record, so there is
 * nothing to show (and nothing to plan: she is trained already).
 */

import { useMemo } from "react"
import { useTeamTrialsAffinity, useTeamTrialsSparks } from "../services/teamTrialsQueries"
import type { ParentPosition, PlannedParent } from "../types/parents"
import type { CatalogueUma, PvpTeamMember } from "../types/pvpTeam"
import { affinityOf, lineageOfVeteran, type Affinity } from "../utils/affinity"
import { parentAt, plannedLegacy, type ParentBook, type ParentGames } from "../utils/parents"
import { planStartLetters } from "../utils/teamTrialsLetters"
import { inheritedStars } from "../utils/teamTrialsPlans"
import type { SparkBook } from "../utils/typedSparks"
import { legacyOf, type LegacyTotal, type VeteranGame } from "../utils/veteranGameData"
import { useFamilyAffinity } from "./useCandidateAffinity"
import { useParentGames } from "./useParentGames"

const NO_PARENTS: PlannedParent[] = []
const PLACES: ParentPosition[] = [1, 2]

export interface MemberFamily {
	/** Her linked veteran's file, whose parents are shown read only; null when her parents are the planned ones. */
	real: VeteranGame | null
	/** The planned parents (empty while a veteran is linked). */
	planned: readonly PlannedParent[]
	/** A veteran is linked, so nothing can be planned. */
	linked: boolean
	games: ParentGames
	sparkBook: SparkBook | null
	/** Blue and pink stars, summed over all six. */
	stars: LegacyTotal[]
	affinity: Affinity | null
	/** The letters she starts with. Null: no parent is planned, so hers stand. */
	letters: CatalogueUma["apt"] | null
}

export function useMemberFamily(member: PvpTeamMember | undefined, uma: CatalogueUma | undefined, book: ParentBook): MemberFamily {
	const veteran = member?.trained_uma ?? null
	const linked = veteran !== null
	const planned = linked ? NO_PARENTS : (member?.parents ?? NO_PARENTS)
	const games = useParentGames(linked ? [veteran] : planned.map((parent) => parent.trained_uma), book)
	// The game's spark list names typed sparks: fetched once somebody has some.
	const sparkBook = useTeamTrialsSparks(planned.some((parent) => parent.trained_uma == null && (parent.sparks?.length ?? 0) > 0)).data ?? null

	const game = linked ? (games.get(veteran) ?? null) : null
	const real = game && game.parents.length > 0 ? game : null
	const tables = useTeamTrialsAffinity(real !== null).data
	const chara = uma?.character_id ?? null
	const realAffinity = useMemo(() => {
		const lineage = real ? lineageOfVeteran(chara, real) : null
		return tables && lineage ? affinityOf(tables, lineage) : null
	}, [real, tables, chara])
	const plannedAffinity = useFamilyAffinity({ trainee: { character_id: chara }, parents: planned, games, book })

	return useMemo(() => {
		const legacies = real
			? real.parents.map((parent) => legacyOf({ sparks: parent.sparks, parents: parent.grandparents }))
			: PLACES.flatMap((place) => plannedLegacy(place, planned, games, sparkBook, book) ?? [])
		const hasParent = PLACES.some((place) => parentAt(planned, place))
		return {
			real,
			planned,
			linked,
			games,
			sparkBook,
			stars: inheritedStars(legacies),
			affinity: real ? realAffinity : plannedAffinity,
			letters: uma && hasParent ? planStartLetters(uma.apt, planned, legacies) : null,
		}
	}, [real, planned, linked, games, sparkBook, book, uma, realAffinity, plannedAffinity])
}

/**
 * The aptitude letters an uma on a team is shown with: her linked veteran's
 * (inheritance may have fixed a D), else the ones her planned parents start
 * her on, else her own. My team's grid and Compare teams both read it.
 */
export function memberLetters(member: PvpTeamMember, uma: CatalogueUma, family: Pick<MemberFamily, "letters">, book: ParentBook): CatalogueUma["apt"] {
	const veteran = member.trained_uma != null ? book.veteransById.get(member.trained_uma) : undefined
	return veteran?.apt ?? family.letters ?? uma.apt
}
