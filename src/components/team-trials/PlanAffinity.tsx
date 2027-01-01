/**
 * A plan's affinity with her two parents (utils/affinity.ts), drawn beside her
 * Parents heading, once both parents are picked and the tables and any linked
 * veteran's record are in (the team, 2026-12-18: the change belongs on the
 * main affinity display, not at the bottom; it sat under the stars her parents
 * pass on until then). A parent picked as a bare outfit (or with typed sparks)
 * has no lineage on the site, so her parts are unknown and the number is what
 * is known so far, with a "+" (components/parents/AffinityFigure.tsx).
 *
 * The parent window shows the same figure as it stands, and on every candidate
 * the figure with her in that place and the change she makes. With the other
 * place empty a candidate's figure is her own parts, a floor with a "+".
 */

import { useFamilyAffinity } from "../../hooks/useCandidateAffinity"
import { useParentGames } from "../../hooks/useParentGames"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { TrialsPlannedParent } from "../../types/teamTrials"
import type { TrialsBook } from "../../utils/teamTrialsLineup"
import { AffinityLine } from "../parents/AffinityFigure"
import { pairOf } from "../../utils/affinity"

const CLASSES = { affinity: "g-affinity", mark: "g-affinity__mark", up: "g-up", down: "g-down" }

export function PlanAffinity({ runner, parents, book }: { runner: CatalogueUma; parents: TrialsPlannedParent[]; book: TrialsBook }) {
	const games = useParentGames(parents.map((parent) => parent.trained_uma), book)
	const affinity = useFamilyAffinity({ trainee: runner, parents, games, book })
	return affinity && <AffinityLine key={runner.id} affinity={affinity} classes={CLASSES} pair={pairOf(parents)} />
}
