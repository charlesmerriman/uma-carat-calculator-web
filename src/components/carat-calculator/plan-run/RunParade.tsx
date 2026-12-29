import type { CSSProperties, ReactNode } from "react"
import { copiesCame, isScoutRow, type RowPlay } from "../../../utils/planRun"
import { cardsOf } from "../../../utils/planLuck"
import { CardBack } from "../sim-show/CardBack"
import { RunArt } from "./RunArt"
import { NoneBox, ScoutArt } from "./RunCards"
import { faceOf, isUmaRow } from "./planRunView"

/** How far either side of the middle a card is drawn: past the window's edge. */
const SEEN = 5

/**
 * The plan going by while its run plays: a card for every banner, face down,
 * passing the middle one at a time and turning over there. One that came has
 * light round it from the moment it is next up, in the foil's colours for a
 * pull and gold for the exchange.
 *
 * One transition moves the whole string, and each card turns by one animation
 * (simShow.css), both timed off `turnMs`, so a plan of sixty banners only goes
 * by faster.
 */
export function RunParade({ plays, shown, turnMs, children }: {
	plays: RowPlay[]
	/** The banner in the middle. */
	shown: number
	turnMs: number
	/** Its name and place, under it. */
	children: ReactNode
}) {
	return (
		<div className="sim-parade" style={{ "--turn": `${Math.round(turnMs)}ms`, "--middle": shown } as CSSProperties}>
			<div className="sim-string" aria-hidden="true">
				{plays.map((play, index) => {
					if (Math.abs(index - shown) > SEEN) return null
					const uma = isUmaRow(play.row)
					const pulled = cardsOf(play.finish).some((card) => card.pulled > 0) || isScoutRow(play.row)
					const came = pulled || cardsOf(play.finish).some((card) => copiesCame(card) > 0)
					return (
						<div
							key={play.row.index}
							className={`sim-walker ${uma ? "aspect-square" : "aspect-3/4"}`}
							style={{ "--place": index } as CSSProperties}
							data-now={index === shown ? "" : undefined}
							data-turned={index <= shown ? "" : undefined}
							data-came={came ? (pulled ? "pull" : "exchange") : undefined}
						>
							{came && <span className="sim-halo" />}
							<span className="sim-back"><CardBack uma={uma} /></span>
							<span className="sim-face"><WalkerFace play={play} came={came} uma={uma} /></span>
						</div>
					)
				})}
			</div>
			<div className="px-2 text-center">{children}</div>
		</div>
	)
}

function WalkerFace({ play, came, uma }: { play: RowPlay; came: boolean; uma: boolean }) {
	if (isScoutRow(play.row)) return <ScoutArt row={play.row} className="h-full w-full text-3xl" />
	const card = faceOf(play)
	return came && card ? <RunArt row={play.row} id={card.id} /> : <NoneBox uma={uma} className="w-full bg-gray-800 text-base" />
}
