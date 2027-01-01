import { useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Face } from "../../components/legend-races/parts"
import type { MarkedLine } from "../../hooks/useStarPieces"
import { splitOutfit } from "../../utils/umaName"
import { isNew, remember } from "./onceEver"
import { PIECES, gatherPieces } from "./gatherPieces"
import { useCard } from "./useCard"
import "./starPiecesReady.css"

/**
 * A MARKED UMA HAS HER STAR PIECES. On the first visit to Legend Races after the
 * day she is ready, she grows out of her place among the marked, the last pieces
 * fly in to her and the count gets there.
 *
 * One card a visit and one for each uma, ever: the latest to be ready gets it, and
 * every other one ready by then counts as shown, so nobody has to sit through a
 * list of them. useCard.ts is why it holds nothing up.
 */

/** The umas whose card has been shown on this device. */
const KEY = "uma-planner-pieces-cards"
const STAY_MS = 4_500

const isReady = ({ estimate, goal }: MarkedLine, now: Date) => goal !== null && estimate.now !== null && estimate.done !== null && estimate.done <= now

/** Whose card it is, or null. */
function latestReady(lines: readonly MarkedLine[], now: Date): MarkedLine | null {
	const [latest] = lines
		.filter((line) => isReady(line, now) && isNew(KEY, String(line.uma.id)))
		.sort((one, other) => other.estimate.done!.getTime() - one.estimate.done!.getTime())
	return latest ?? null
}

interface Props {
	lines: readonly MarkedLine[]
	now: Date
	oshiIds: ReadonlySet<number>
}

/** Looked up once, as the page opens: a count typed later is the player's own doing and plays nothing. */
export function StarPiecesReady({ lines, now, oshiIds }: Props) {
	const [line, setLine] = useState(() => latestReady(lines, now))
	if (!line) return null
	const ready = lines.filter((one) => isReady(one, now)).map(({ uma }) => String(uma.id))
	return <Card line={line} oshiIds={oshiIds} onStart={() => remember(KEY, ready)} onGone={() => setLine(null)} />
}

function Card({ line: { uma, goal, estimate }, oshiIds, onStart, onGone }: {
	line: MarkedLine
	oshiIds: ReadonlySet<number>
	onStart: () => void
	onGone: () => void
}) {
	const box = useRef<HTMLDivElement>(null)
	const sky = useRef<HTMLDivElement>(null)
	const has = estimate.now ?? goal ?? 0
	const { leave } = useCard(box, {
		stay: STAY_MS,
		yields: true,
		start: (card) => {
			onStart()
			const place = document.querySelector<HTMLElement>(`[data-marked="${uma.id}"] .uma-frame`)
			return gatherPieces(card, sky.current!, place, Math.min(PIECES, has), has)
		},
		gone: onGone,
	})
	const { base, outfit } = splitOutfit(uma.name)
	return createPortal(
		<>
			<div ref={box} className="pieces-ready popup" role="status" onClick={leave}>
				<div className="pieces-ready__uma">
					<Face uma={uma} oshiIds={oshiIds} className="w-42" />
					<span className="pieces-ready__ring" />
					<span className="pieces-ready__shine"><i /></span>
				</div>
				<p className="font-display text-xl leading-tight font-extrabold text-gray-50">{base}</p>
				{outfit && <p className="text-sm text-gray-400">{outfit}</p>}
				<p className="mt-0.5 font-bold text-gray-100 tabular-nums"><span className="pieces-ready__count">{has}</span> / {goal}</p>
				<p className="pieces-ready__word font-bold text-brand">Ready</p>
			</div>
			<div ref={sky} className="pieces-ready__sky" aria-hidden="true" />
		</>,
		document.body
	)
}
