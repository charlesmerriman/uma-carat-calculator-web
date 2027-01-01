/**
 * An affinity as every page with parents draws it: the number, and the game's
 * △ ○ ◎ beside it, never the symbol alone (the owner, 2026-12-17: "one ◎ can
 * provide more of a bonus than another ◎"). The number carries a "+" while it
 * is a floor (some wins or grandparents aren't on record), and the symbol then
 * shows only when more can't change it.
 */

import { useRef, type RefObject } from "react"
import { AFFINITY_SYMBOLS, type Affinity } from "../../utils/affinity"
import type { ParentSkin } from "./parentSkin"
import { useAffinityStamp } from "./useAffinityStamp"

export type AffinityClasses = Pick<ParentSkin["classes"], "affinity" | "mark" | "up" | "down">

/** "Affinity 227 ◎": the figure as it stands. */
export function AffinityLine({ affinity, classes, pair }: { affinity: Affinity; classes: AffinityClasses; pair?: string }) {
	return (
		<p className={classes.affinity} data-band={affinity.firm ? affinity.band : undefined}>
			Affinity
			<AffinityFigure affinity={affinity} classes={classes} pair={pair} />
		</p>
	)
}

/**
 * The number, the band's mark once it is firm, and the change a candidate
 * makes when it can be told (affinityChange; 0 is not shown). `named`: a
 * screen reader hears "Affinity" first, where no word is drawn beside the
 * figure (a candidate's tile, My team's closed row).
 * `pair`: whose affinity it is, for the chosen pair's own figure. Another pair rolls it
 * (useAffinityStamp.ts). Give the figure the trainee's id as its key.
 */
export function AffinityFigure({ affinity, classes, change = null, named = false, pair }: { affinity: Affinity; classes: AffinityClasses; change?: number | null; named?: boolean; pair?: string }) {
	const number = useRef<HTMLElement>(null)
	const mark = useRef<HTMLSpanElement>(null)
	const symbol = affinity.firm ? AFFINITY_SYMBOLS[affinity.band] : null
	return (
		<>
			{named && <span className="sr-only">Affinity</span>}
			<b ref={number} data-figure="">{textOf(affinity)}{null}</b>
			{symbol && <span ref={mark} className={classes.mark}><span>{symbol}</span></span>}
			{change != null && change !== 0 && <small className={change > 0 ? classes.up : classes.down}>{change > 0 ? `+${change}` : `-${-change}`}</small>}
			{/* Last, so the two are on the page before it looks. */}
			{pair !== undefined && <PlaysStamp affinity={affinity} symbol={symbol} pair={pair} number={number} mark={mark} />}
		</>
	)
}

const textOf = ({ total, complete }: Affinity) => `${total}${complete ? "" : "+"}`

/** Apart, so the figures on the tiles to pick from fetch and watch nothing. */
function PlaysStamp({ affinity, symbol, pair, number, mark }: { affinity: Affinity; symbol: string | null; pair: string; number: RefObject<HTMLElement | null>; mark: RefObject<HTMLElement | null> }) {
	useAffinityStamp(number, mark, { pair, text: textOf(affinity), mark: symbol ?? "", band: affinity.band })
	return null
}
