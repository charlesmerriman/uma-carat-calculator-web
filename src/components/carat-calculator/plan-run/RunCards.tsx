import type { ReactNode } from "react"
import { oddsLabels } from "../../../utils/oddsDisplay"
import { paidCountText, poolLabel } from "../../../utils/paidBanner"
import { MAX_COPIES } from "../../../utils/probabilityCalculations"
import type { CardFinish } from "../../../utils/pullSimulator"
import { copiesCame, isScoutRow, scoutCards, type RowPlay } from "../../../utils/planRun"
import { breakableName } from "../../../utils/teamPicture"
import { CardBack } from "../sim-show/CardBack"
import { RunArt } from "./RunArt"
import { faceOf, isUmaRow, type FinishedRun } from "./planRunView"

/** Where a card that never came would be, in its own shape. */
export function NoneBox({ uma, className }: { uma: boolean; className: string }) {
	return (
		<span className={`flex items-center justify-center rounded-md border border-dashed border-gray-500 font-semibold text-gray-200 ${uma ? "aspect-square" : "aspect-3/4"} ${className}`}>
			None
		</span>
	)
}

/** The luckiest card that came, or the box of one that didn't when nothing did. `sizes`: her width by the shape of her card. */
export function ResultArt({ run, best, sizes, className }: {
	run: FinishedRun
	best: number | null
	sizes: { uma: string; support: string }
	/** The "None" box's own text size. */
	className: string
}) {
	const led = best === null ? null : run.plays[best]
	const card = led && faceOf(led)
	if (card) return <RunArt row={led.row} id={card.id} className={isUmaRow(led.row) ? sizes.uma : sizes.support} />
	const uma = isUmaRow(run.plays.find(({ row }) => row.worth > 0)!.row)
	return <NoneBox uma={uma} className={`${className} ${uma ? sizes.uma : sizes.support}`} />
}

/** A batch of scouts names no card, so its own picture stands for it, or what it gives until one is uploaded. */
export function ScoutArt({ row, className }: { row: RowPlay["row"]; className: string }) {
	const banner = row.banner.banner_step_up
	if (banner?.image) return <img src={banner.image} alt={banner.name} className={`object-contain ${className}`} />
	return (
		<span className={`step-up-pool-chip flex aspect-square items-center justify-center rounded-md border border-gray-600 bg-gray-900 font-bold text-step-up ${className}`}>
			{poolLabel(isUmaRow(row) ? "uma" : "support")}
		</span>
	)
}

/** How a card came: "Pull 34" for one copy, "Exchange", "5 steps", or the pulls that were made. */
function howItCame(play: RowPlay, id: number, card: CardFinish): string {
	const { row, pulls } = play
	if (row.run.rules.exchanges === false) return paidCountText(pulls.length / 10, row.banner.banner_step_up)
	if (card.pulled === 0 && card.fromExchange > 0) return "Exchange"
	if (card.pulled === 1 && card.fromExchange === 0) return `Pull ${pulls.indexOf(id) + 1}`
	return `${pulls.length} pulls`
}

const IN_WINDOW = {
	list: "grid-cols-4 gap-x-2 gap-y-5 border-t border-gray-700 pt-6 sm:grid-cols-7",
	tile: "text-[11px]", art: "h-16", uma: "w-16", support: "w-12", none: "text-xs", scout: "w-16 max-h-16 text-lg", name: "line-clamp-2 min-h-7",
}
// No `sm:` here: a picture made on a phone is the desktop's. No clamp either: nobody can hover a picture for the rest of a name.
const IN_PICTURE: typeof IN_WINDOW = {
	list: "grid-cols-7 gap-x-3 gap-y-6",
	tile: "text-[15px]", art: "h-23", uma: "w-23", support: "w-[69px]", none: "text-[15px]", scout: "w-23 max-h-23 text-[26px]", name: "min-h-[38px]",
}

function Tile({ art, back, count, how, name, played, sizes }: {
	art: ReactNode
	/** Its card's back, for a run that is shown: there until its turn. */
	back?: ReactNode
	count: string | null
	how: string
	name: string
	played: boolean
	sizes: typeof IN_WINDOW
}) {
	return (
		// Held its place from the start, so nothing moves as the cards come in.
		<li className={`flex min-w-0 flex-col items-center gap-1 text-center ${sizes.tile} ${played ? "" : "invisible"}`}>
			{!played && back
				? <span className={`visible flex w-full items-center justify-center ${sizes.art}`}>{back}</span>
				: <span className={`flex w-full items-center justify-center ${sizes.art} ${back ? "sim-turn-in" : ""}`}>{art}</span>}
			<span className="whitespace-nowrap tabular-nums text-gray-300">
				{count && <span className="font-semibold text-gray-100">{count} </span>}
				{how}
			</span>
			<span title={name} className={`w-full leading-tight wrap-break-word text-gray-300 ${sizes.name}`}>{breakableName(name)}</span>
		</li>
	)
}

/** A tile for every card the plan was after, and one for each batch of scouts. */
export function RunCards({ plays, shown = plays.length, big = false, faceDown = false }: {
	plays: RowPlay[]
	/** Rows played so far. */
	shown?: number
	/** Drawn for the share picture. */
	big?: boolean
	/** A card whose turn hasn't come lies there face down, and turns over at it. */
	faceDown?: boolean
}) {
	const sizes = big ? IN_PICTURE : IN_WINDOW
	return (
		<ul className={`isolate grid ${sizes.list}`}>
			{plays.flatMap((play, index) => {
				const { row, finish } = play
				const uma = isUmaRow(row)
				const played = index < shown
				const back = faceDown && <span className={uma ? sizes.uma : sizes.support}><CardBack uma={uma} /></span>
				if (isScoutRow(row)) {
					return [
						<Tile
							key={row.index}
							art={<ScoutArt row={row} className={sizes.scout} />}
							back={back}
							count={`${scoutCards(play)} ${poolLabel(uma ? "uma" : "support")}`}
							how={`· ${paidCountText(play.pulls.length / 10, row.banner.banner_step_up)}`}
							name={row.banner.banner_step_up?.name ?? ""}
							played={played}
							sizes={sizes}
						/>,
					]
				}
				const { first, second } = row.run
				return ([[first, finish?.first], [second, finish?.second]] as const).flatMap(([card, ended]) => {
					if (!card || !ended) return []
					const size = uma ? sizes.uma : sizes.support
					const came = copiesCame(ended) > 0
					return [
						<Tile
							key={`${row.index}-${card.id}`}
							art={came ? <RunArt row={row} id={card.id} className={size} /> : <NoneBox uma={uma} className={`${size} ${sizes.none}`} />}
							back={back}
							count={came ? oddsLabels(row.banner)[Math.min(ended.total, MAX_COPIES)] : null}
							how={howItCame(play, card.id, ended)}
							name={card.name}
							played={played}
							sizes={sizes}
						/>,
					]
				})
			})}
		</ul>
	)
}
