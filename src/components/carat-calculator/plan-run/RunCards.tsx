import type { ReactNode } from "react"
import { oddsLabels } from "../../../utils/oddsDisplay"
import { paidCountText, poolLabel } from "../../../utils/paidBanner"
import { MAX_COPIES } from "../../../utils/probabilityCalculations"
import type { CardFinish } from "../../../utils/pullSimulator"
import { copiesCame, isScoutRow, scoutCards, type RowPlay } from "../../../utils/planRun"
import { breakableName } from "../../../utils/teamPicture"
import { RunArt } from "./RunArt"
import { isUmaRow } from "./planRunView"

/** Where a card that never came would be, in its own shape. */
export function NoneBox({ uma, className }: { uma: boolean; className: string }) {
	return (
		<span className={`flex items-center justify-center rounded-md border border-dashed border-gray-500 font-semibold text-gray-200 ${uma ? "aspect-square" : "aspect-3/4"} ${className}`}>
			None
		</span>
	)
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

function Tile({ art, count, how, name, played }: { art: ReactNode; count: string | null; how: string; name: string; played: boolean }) {
	return (
		// Held its place from the start, so nothing moves as the cards come in.
		<li className={`flex min-w-0 flex-col items-center gap-1 text-center text-[11px] ${played ? "" : "invisible"}`}>
			<span className="flex h-16 w-full items-center justify-center">{art}</span>
			<span className="whitespace-nowrap tabular-nums text-gray-300">
				{count && <span className="font-semibold text-gray-100">{count} </span>}
				{how}
			</span>
			<span title={name} className="line-clamp-2 min-h-7 w-full leading-tight wrap-break-word text-gray-300">{breakableName(name)}</span>
		</li>
	)
}

/** A tile for every card the plan was after, and one for each batch of scouts. */
export function RunCards({ plays, shown = plays.length }: { plays: RowPlay[]; shown?: number }) {
	return (
		<ul className="isolate grid grid-cols-4 gap-x-2 gap-y-5 border-t border-gray-700 pt-6 sm:grid-cols-7">
			{plays.flatMap((play, index) => {
				const { row, finish } = play
				const uma = isUmaRow(row)
				const played = index < shown
				if (isScoutRow(row)) {
					return [
						<Tile
							key={row.index}
							art={<ScoutArt row={row} className="w-16 max-h-16 text-lg" />}
							count={`${scoutCards(play)} ${poolLabel(uma ? "uma" : "support")}`}
							how={`· ${paidCountText(play.pulls.length / 10, row.banner.banner_step_up)}`}
							name={row.banner.banner_step_up?.name ?? ""}
							played={played}
						/>,
					]
				}
				const { first, second } = row.run
				return ([[first, finish?.first], [second, finish?.second]] as const).flatMap(([card, ended]) => {
					if (!card || !ended) return []
					const size = uma ? "w-16" : "w-12"
					const came = copiesCame(ended) > 0
					return [
						<Tile
							key={`${row.index}-${card.id}`}
							art={came ? <RunArt row={row} id={card.id} className={size} /> : <NoneBox uma={uma} className={`${size} text-xs`} />}
							count={came ? oddsLabels(row.banner)[Math.min(ended.total, MAX_COPIES)] : null}
							how={howItCame(play, card.id, ended)}
							name={card.name}
							played={played}
						/>,
					]
				})
			})}
		</ul>
	)
}
