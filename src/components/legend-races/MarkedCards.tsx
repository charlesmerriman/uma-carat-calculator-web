import type { MarkedLine, StarPieceActions } from "../../hooks/useStarPieces"
import { Face, Ready, UmaName } from "./parts"
import { Mover, PiecesField } from "./PiecesField"

/** The marked umas on a phone: a card each in the player's order, in one row to swipe. */
export const MarkedCards = ({ lines, oshiIds, now, actions }: {
	lines: MarkedLine[]
	oshiIds: ReadonlySet<number>
	now: Date
	actions: StarPieceActions | null
}) => (
	<section aria-label="Marked" className="card-panel overflow-hidden">
		<ol className="flex snap-x overflow-x-auto [scrollbar-width:thin]">
			{lines.map((line, index) => (
				<li key={line.uma.id} data-marked={line.uma.id} className="flex min-w-[14.4rem] flex-1 snap-start items-center gap-2 border-l border-edge px-2.5 pt-2.5 pb-2 first:border-l-0">
					<Face uma={line.uma} oshiIds={oshiIds} className="w-12 shrink-0" />
					<div className="min-w-0 flex-1">
						<UmaName uma={line.uma} oshi={oshiIds.has(line.uma.id)} look="card" />
						{actions && <div className="my-0.5"><PiecesField line={line} actions={actions} /></div>}
						<div className="flex h-5 items-center justify-between text-[0.8125rem] whitespace-nowrap">
							<Ready line={line} now={now} />
							{actions && <Mover line={line} actions={actions} first={index === 0} last={index === lines.length - 1} sideways />}
						</div>
					</div>
				</li>
			))}
		</ol>
	</section>
)
