/**
 * Things side by side: a column each, a row per effect, and ready words in the
 * cells (notes/card-compare-plan.md). It knows nothing about cards: what is
 * compared, what a column's head holds and its colour are the page's.
 *
 * WHERE THEY DIFFER. A row whose numbers aren't all the same draws a thin bar
 * under each one, in its column's colour, so the bars point at the differences
 * and their lengths say how big they are. An "up to" value's bar is solid only
 * as far as the card always gives, and an outline from there. The bars repeat
 * the numbers, so a screen reader isn't told of them.
 *
 * TWO LAYOUTS, ONE MARKUP (compare.css). From 48rem the row names are a column
 * at the left and there are always five places, so adding one moves nothing
 * (from 75rem one or two columns get three wide ones, the head's picture beside
 * its controls: `data-roomy`). On a phone five columns leave no room for that: each name sits on a line of its
 * own over its numbers, and nothing scrolls sideways (a pinned row can't stick
 * to the page from inside a sideways scroller). ARIA roles, not a <table>:
 * the phone's layout needs `display: grid`, and Safari drops a table's own.
 *
 * THE PINNED ROW. Once the heads have scrolled up under the screen's bar, a
 * short copy of them (`pin`) shows there, so a number down the list still has
 * its owner over it. A second copy in a zero-tall sticky anchor, and not the
 * heads shrinking: a sticky box that changes height as it sticks moves the
 * page under it and flickers (components/ScreenHeader.tsx, the same reason).
 * It is a picture of the heads, hidden from a screen reader, with nothing in
 * it to press.
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import type { CompareCell, CompareRow } from "../../utils/compareCards"

export interface CompareColumn {
	/** Its place: a column keeps its controls, and the keyboard its place, when what it shows changes. */
	key: number
	/** A CSS colour: a fill and an edge, never text. */
	accent?: string
	head: ReactNode
	pin: ReactNode
}

export function CompareTable({ label, columns, rows, add }: {
	label: string
	columns: CompareColumn[]
	rows: CompareRow[]
	/** The next free place's "add" tile; null when there is none. */
	add: ReactNode
}) {
	const { tableRef, anchorRef, pinRef, headsRef, past } = usePastHeads()
	const places = columns.length + (add ? 1 : 0)
	const accents = columns.map(({ accent }) => (accent ? ({ "--fx": accent } as CSSProperties) : undefined))
	return (
		<div ref={tableRef} role="table" aria-label={label} className="cmp" data-roomy={places <= 3} data-alone={columns.length === 1} style={{ "--places": places } as CSSProperties}>
			<div ref={anchorRef} className="cmp-anchor" aria-hidden="true">
				<div ref={pinRef} className="cmp-grid cmp-pin" data-shown={past}>
					<span className="cmp-corner" />
					{columns.map((column, index) => <span key={column.key} className="cmp-fx cmp-pin__col" style={accents[index]}>{column.pin}</span>)}
				</div>
			</div>
			<div ref={headsRef} role="row" className="cmp-grid cmp-heads">
				<span role="columnheader" className="cmp-corner"><span className="sr-only">Effect</span></span>
				{columns.map((column, index) => <div key={column.key} role="columnheader" className="cmp-fx cmp-head" style={accents[index]}>{column.head}</div>)}
				{add && <div role="cell" className="cmp-next">{add}</div>}
			</div>
			{rows.map((row) => (
				<div key={row.key} role="row" className="cmp-grid cmp-row">
					<span role="rowheader" className="cmp-row__name">{row.label}</span>
					{row.cells.map((cell, index) => <Cell key={index} cell={cell} accent={accents[index]} bar={row.differs} />)}
				</div>
			))}
		</div>
	)
}

function Cell({ cell, accent, bar }: { cell: CompareCell | null; accent: CSSProperties | undefined; bar: boolean }) {
	return (
		<span role="cell" className="cmp-fx cmp-cell" style={accent}>
			{cell === null ? "–" : (
				<>
					{cell.upTo && <span className="cmp-cell__upto">up to </span>}
					<b>
						{cell.text}
						{cell.unsure && <abbr title="Its unique effect has a part we can't read yet, so it may give more.">+?</abbr>}
					</b>
					{bar && (
						<span className="cmp-bar" aria-hidden="true" style={{ "--share": cell.share } as CSSProperties}>
							<span style={{ width: `${100 * cell.sure}%` }} />
						</span>
					)}
				</>
			)}
		</span>
	)
}

/** Whether the heads have gone up under the pinned line while rows are still showing below it. */
function usePastHeads() {
	const tableRef = useRef<HTMLDivElement>(null)
	const anchorRef = useRef<HTMLDivElement>(null)
	const pinRef = useRef<HTMLDivElement>(null)
	const headsRef = useRef<HTMLDivElement>(null)
	const [past, setPast] = useState(false)
	useEffect(() => {
		let frame = 0
		const measure = () => {
			frame = 0
			const [table, anchor, pin, heads] = [tableRef.current, anchorRef.current, pinRef.current, headsRef.current]
			if (!table || !anchor || !pin || !heads) return
			const box = heads.getBoundingClientRect()
			// The anchor sticks on the line the pinned row hangs from. Once less of the table is
			// left than the row is tall, it would hang out over what comes after.
			const line = anchor.getBoundingClientRect().top
			setPast(box.height > 0 && box.bottom <= line + 0.5 && table.getBoundingClientRect().bottom > line + pin.offsetHeight)
		}
		const later = () => {
			if (!frame) frame = requestAnimationFrame(measure)
		}
		// Capture: the desktop shell scrolls an inner box, and a scroll doesn't bubble.
		window.addEventListener("scroll", later, { capture: true, passive: true })
		window.addEventListener("resize", later)
		measure()
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener("scroll", later, { capture: true })
			window.removeEventListener("resize", later)
		}
	}, [])
	return { tableRef, anchorRef, pinRef, headsRef, past }
}
