/**
 * An affinity as every page with parents draws it: the number, and the game's
 * △ ○ ◎ beside it, never the symbol alone (the owner, 2026-12-17: "one ◎ can
 * provide more of a bonus than another ◎"). The number carries a "+" while it
 * is a floor (some wins or grandparents aren't on record), and the symbol then
 * shows only when more can't change it.
 */

import { AFFINITY_SYMBOLS, type Affinity } from "../../utils/affinity"
import type { ParentSkin } from "./parentSkin"

export type AffinityClasses = Pick<ParentSkin["classes"], "affinity" | "mark" | "up" | "down">

/** "Affinity 227 ◎": the figure as it stands. */
export function AffinityLine({ affinity, classes }: { affinity: Affinity; classes: AffinityClasses }) {
	return (
		<p className={classes.affinity} data-band={affinity.firm ? affinity.band : undefined}>
			Affinity
			<AffinityFigure affinity={affinity} classes={classes} />
		</p>
	)
}

/**
 * The number, the band's mark once it is firm, and the change a candidate
 * makes when it can be told (affinityChange; 0 is not shown). `named`: a
 * screen reader hears "Affinity" first, where no word is drawn beside the
 * figure (a candidate's tile, My team's closed row).
 */
export function AffinityFigure({ affinity, classes, change = null, named = false }: { affinity: Affinity; classes: AffinityClasses; change?: number | null; named?: boolean }) {
	const symbol = affinity.firm ? AFFINITY_SYMBOLS[affinity.band] : null
	return (
		<>
			{named && <span className="sr-only">Affinity</span>}
			<b>
				{affinity.total}
				{affinity.complete ? "" : "+"}
			</b>
			{symbol && <span className={classes.mark}>{symbol}</span>}
			{change != null && change !== 0 && <small className={change > 0 ? classes.up : classes.down}>{change > 0 ? `+${change}` : `-${-change}`}</small>}
		</>
	)
}
