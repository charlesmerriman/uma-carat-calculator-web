/**
 * A plan's affinity with her two parents (utils/affinity.ts): the number, and
 * the game's △ ○ ◎ beside it, never the symbol alone (the owner, 2026-12-17:
 * "one ◎ can provide more of a bonus than another ◎").
 *
 * Drawn beside her Parents heading, once both parents are picked and the
 * tables and any linked veteran's record are in (Daptrius, 2026-12-18:
 * "shown on the main affinity UI showing the change, not down at the
 * bottom"; it sat under the stars her parents pass on until then). A parent
 * picked as a bare outfit (or with typed sparks) has no lineage on the site,
 * so her parts are unknown and the number is what is known so far, with a
 * "+"; the symbol then shows only when more can't change it (the floor is
 * already ◎).
 *
 * The parent window (TrialsPicker's ParentPicker) shows the same figure as it
 * stands, and on every candidate the figure with her in that place and the
 * change she makes (hooks/useCandidateAffinity.ts). With the other place empty a
 * candidate's figure is her own parts, a floor with a "+".
 */

import { useMemo } from "react"
import { useAffinityParent } from "../../hooks/useCandidateAffinity"
import { useTeamTrialsAffinity } from "../../services/teamTrialsQueries"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { TrialsPlannedParent } from "../../types/teamTrials"
import { AFFINITY_SYMBOLS, affinityOf, type Affinity } from "../../utils/affinity"
import type { TrialsBook } from "../../utils/teamTrialsLineup"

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
	return <AffinityLine affinity={affinity} />
}

/** "Affinity 227 ◎": the column's line, and the parent window's figure as it stands. */
export function AffinityLine({ affinity }: { affinity: Affinity }) {
	return (
		<p className="g-affinity" data-band={affinity.firm ? affinity.band : undefined}>
			Affinity
			<AffinityFigure affinity={affinity} />
		</p>
	)
}

/**
 * The number ("+" while it is a floor), the band's mark once it is firm, and
 * the change a candidate makes when it can be told (affinityChange; 0 is not
 * shown). `named`: a screen reader hears "Affinity" first, where no word is
 * drawn beside the figure (a candidate's row).
 */
export function AffinityFigure({ affinity, change = null, named = false }: { affinity: Affinity; change?: number | null; named?: boolean }) {
	const symbol = affinity.firm ? AFFINITY_SYMBOLS[affinity.band] : null
	return (
		<>
			{named && <span className="sr-only">Affinity</span>}
			<b>
				{affinity.total}
				{affinity.complete ? "" : "+"}
			</b>
			{symbol && <span className="g-affinity__mark">{symbol}</span>}
			{change != null && change !== 0 && <small className={change > 0 ? "g-up" : "g-down"}>{change > 0 ? `+${change}` : `-${-change}`}</small>}
		</>
	)
}
