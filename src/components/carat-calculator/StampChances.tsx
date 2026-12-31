import type { CalculationConstants } from "../../types/constants"
import type { PaidPool } from "../../utils/paidBanner"
import { poolLabel } from "../../utils/paidBanner"
import { STAMP_SHEETS, averageStampCost, stampChances, stampChanceText } from "../../utils/stampBanner"

/**
 * What stands in the odds' place on a Stamp Banner: the chance of each
 * guaranteed SSR, and what the pulls cost on average. The frame is
 * MLBChanceDisplay's (a band of the phone card, a box in the table). These are
 * "at least" chances, which don't add up to a whole.
 */
export const StampChances = ({ pulls, pool, constants }: {
	/** The pulls that are charged, so the chances and the cost agree. */
	pulls: number
	pool: PaidPool
	constants: CalculationConstants
}) => {
	const card = poolLabel(pool)
	const cells: { label: string; value: string; title?: string }[] = [
		...stampChances(pulls, constants).map((chance, index) => ({
			label: index + 1 === STAMP_SHEETS ? `All ${STAMP_SHEETS} ${card}` : `${index + 1} ${card}`,
			value: stampChanceText(chance),
		})),
		// To the ten, as every carat estimate here: luck decides the rest.
		{
			label: "Avg. spent",
			value: (Math.round(averageStampCost(pulls, constants) / 10) * 10).toLocaleString(),
			// It moves with the pulls, which a cost wouldn't: they are only the most the player would go to.
			title: `What you'd spend on average. The banner closes once you have all ${STAMP_SHEETS}`,
		},
	]
	return (
		<div
			title={`The chance of at least this many guaranteed ${card}. Any from ordinary pulls are extra`}
			className="grid w-full grid-cols-4 overflow-hidden border-gray-600 bg-gray-700 @banner-table:rounded-lg @banner-table:border"
		>
			{cells.map(({ label, value, title }, index) => (
				<div
					key={label}
					title={title}
					className={`flex flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-center text-[10px] leading-tight ${index < cells.length - 1 ? "border-r border-gray-600" : ""}`}
				>
					<div className="mlb-label whitespace-nowrap">{label}</div>
					<div data-figure="" className="mlb-value text-xs tabular-nums">{value}{null}</div>
				</div>
			))}
		</div>
	)
}
