/**
 * A plan's affinity with her two parents (utils/affinity.ts): the number, and
 * the game's △ ○ ◎ beside it, never the symbol alone (the owner, 2026-12-17:
 * "one ◎ can provide more of a bonus than another ◎").
 *
 * Drawn under the stars her parents pass on, once both parents are picked
 * and the tables and any linked veteran's record are in. A parent picked as a
 * bare outfit (or with typed sparks) has no lineage on the site, so her
 * parts are unknown and the number is what is known so far, with a "+"; the
 * symbol then shows only when more can't change it (the floor is already ◎).
 */

import { useMemo } from "react"
import { useTeamTrialsAffinity } from "../../services/teamTrialsQueries"
import { useVeteran } from "../../services/trainedUmaQueries"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { TrialsPlannedParent } from "../../types/teamTrials"
import { AFFINITY_SYMBOLS, affinityOf, affinityParent, type AffinityParent } from "../../utils/affinity"
import type { TrialsBook } from "../../utils/teamTrialsLineup"
import { readVeteranGame } from "../../utils/veteranGameData"

export function PlanAffinity({ runner, parents, book }: { runner: CatalogueUma; parents: TrialsPlannedParent[]; book: TrialsBook }) {
	const both = parents.some((parent) => parent.position === 1) && parents.some((parent) => parent.position === 2)
	const tables = useTeamTrialsAffinity(both)
	// One hook per position, so the count never changes between renders.
	const first = useAffinityParent(parents.find((parent) => parent.position === 1), book)
	const second = useAffinityParent(parents.find((parent) => parent.position === 2), book)
	const affinity = useMemo(
		() => (tables.data && first && second ? affinityOf(tables.data, { trainee: runner.character_id ?? null, parents: [first, second] }) : null),
		[tables.data, first, second, runner.character_id]
	)
	if (!both || !affinity) return null
	const symbol = affinity.firm ? AFFINITY_SYMBOLS[affinity.band] : null
	return (
		<p className="g-affinity" data-band={symbol ? affinity.band : undefined}>
			Affinity
			<b>
				{affinity.total}
				{affinity.complete ? "" : "+"}
			</b>
			{symbol && <span className="g-affinity__mark">{symbol}</span>}
		</p>
	)
}

/**
 * One parent as the sum reads her: her character, and a linked veteran's own
 * wins and parents from her record. Undefined while that record loads (or
 * with no parent), so the line waits rather than showing a floor that jumps.
 */
function useAffinityParent(parent: TrialsPlannedParent | undefined, book: TrialsBook): AffinityParent | undefined {
	const veteran = parent?.trained_uma != null ? book.veteransById.get(parent.trained_uma) : undefined
	const detail = useVeteran(veteran?.has_game_data ? veteran.id : null)
	const chara = parent ? (book.umasById.get(parent.uma)?.character_id ?? null) : null
	return useMemo(() => {
		if (!parent) return undefined
		if (veteran?.has_game_data) {
			if (!detail.data) return undefined
			return affinityParent(chara, readVeteranGame(detail.data.game_data))
		}
		return affinityParent(chara, null)
	}, [parent, veteran?.has_game_data, detail.data, chara])
}
