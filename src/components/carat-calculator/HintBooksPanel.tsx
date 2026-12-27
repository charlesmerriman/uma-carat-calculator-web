/**
 * Hint Books: pick an uma banner to save for, and see per kind how many books
 * are coming by its end and how many of the held ones can be spent now
 * (notes/hint-books-plan.md). The arithmetic is utils/hintBooks.
 *
 * Four answers and never a total: nothing in the game swaps one kind for
 * another, and one total would hide that it is the rare ones to hoard.
 *
 * Shares its place with Uncap Crystals, behind the switch in EstimatePanel,
 * which also owns the `estimate` container these classes measure: with room, the
 * picker and the settings stand left of the table, so it is no taller than the
 * income tiles beside it. There each one is level with a book: the picker with
 * the first, Umas with the second, the shop switch with the third.
 */

import { useMemo } from "react"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useBalanceDateQuestion } from "../../hooks/useBalanceDateQuestion"
import { useEstimateBanner, useVisitChoice } from "../../hooks/useEstimateBanner"
import { ITEM_CHIPS } from "../../utils/countChips"
import { HINT_BOOKS, comingHintBooks, heldHintBooks, hintBookGoal, neededHintBooks } from "../../utils/hintBooks"
import { balanceDate, balancesFromNow, projectionAnchor } from "../../utils/projectionAnchor"
import type { UserStats } from "../../types"
import { NumberField } from "../NumberField"
import { ToggleSwitch } from "../ToggleSwitch"
import { BalanceDatePrompt } from "./BalanceDate"
import { CountStepper } from "./CountStepper"
import { EstimateBannerSelect } from "./EstimateBannerSelect"

const FIELD =
	"rounded-md border border-gray-600 bg-gray-700 px-1 py-1 text-center text-xs text-gray-100 outline-none focus:border-gray-500"

/** One book's row, and the height of whatever stands level with it. */
const BESIDE_ROW = "@min-[28rem]/estimate:h-[2.1875rem]"

/** Past any real plan, and few enough digits for the box. */
const MAX_UMAS = 99

export const HintBooksPanel = () => {
	const { userStatsData, setUserStatsData, incomeLedger, hintBookStock, umaBannerData, calculationConstants } = useCalculatorData()
	const { options, selected, select } = useEstimateBanner("hintBooks.selectedBannerId", umaBannerData, projectionAnchor(userStatsData).now)
	const [umasChoice, setUmasChoice] = useVisitChoice("hintBooks.umas")

	const balancesAt = balanceDate(userStatsData)
	const balanceQuestion = useBalanceDateQuestion(balancesAt)

	const endDate = selected?.banner.banner_timeline.end_date ?? null
	const coming = useMemo(() => {
		if (!userStatsData || endDate === null) return null
		const { now } = projectionAnchor(userStatsData)
		return comingHintBooks(now, new Date(endDate), incomeLedger, hintBookStock, userStatsData, calculationConstants)
	}, [userStatsData, endDate, incomeLedger, hintBookStock, calculationConstants])

	if (!userStatsData) return null

	const umas = umasChoice !== null && /^\d{1,2}$/.test(umasChoice) ? Number(umasChoice) : 1
	const setUmas = (next: number) => setUmasChoice(String(Math.min(next, MAX_UMAS)))
	const held = heldHintBooks(userStatsData)
	const needed = neededHintBooks(umas, calculationConstants)

	const setStats = (change: Partial<UserStats>) => setUserStatsData({ ...userStatsData, ...change })
	// Books held are a balance like the ones in Current Resources, so changing
	// one under a set date asks the same question.
	const setHeld = (change: Partial<UserStats>) => {
		setStats(change)
		balanceQuestion.ask()
	}

	return (
		<div className="grid flex-1 content-start gap-3 @min-[28rem]/estimate:grid-cols-[minmax(0,1fr)_19.5rem] @min-[28rem]/estimate:grid-rows-[auto_1fr] @min-[32rem]/estimate:grid-cols-[minmax(0,1fr)_21rem] @min-[28rem]/estimate:gap-x-4 @min-[28rem]/estimate:gap-y-0">
			{/* The top padding is the table's heading row, so the picker starts at the first book. */}
			<div className="grid min-w-0 grid-cols-1 content-start gap-3 @min-[28rem]/estimate:gap-0 @min-[28rem]/estimate:pt-[1.375rem]">
				<div className="flex items-center gap-3 @min-[28rem]/estimate:flex-col @min-[28rem]/estimate:items-stretch @min-[28rem]/estimate:gap-0">
					<div className={`min-w-0 flex-1 @min-[28rem]/estimate:flex @min-[28rem]/estimate:flex-none @min-[28rem]/estimate:items-center @min-[28rem]/estimate:*:w-full ${BESIDE_ROW}`}>
						<EstimateBannerSelect type="Uma" options={options} selected={selected} onSelect={select} />
					</div>
					<div className={`flex shrink-0 items-center gap-1.5 @min-[28rem]/estimate:justify-between ${BESIDE_ROW}`}>
						<span className="text-xs text-gray-300" title="How many umas to save for">Umas</span>
						<CountStepper value={umas} onChange={setUmas} chips={ITEM_CHIPS} label="Umas">
							<NumberField value={umas} onChange={setUmas} mediumStep={1} ariaLabel="Umas to save for" className={`${FIELD} w-10`} />
						</CountStepper>
					</div>
				</div>

				{balanceQuestion.asked && balancesAt && (
					<BalanceDatePrompt date={balancesAt} onSetNow={() => setStats({ balances_at: balancesFromNow() })} />
				)}
			</div>

			<table className="w-full self-start text-xs tabular-nums @min-[28rem]/estimate:col-start-2 @min-[28rem]/estimate:row-span-2 @min-[28rem]/estimate:row-start-1">
				<thead>
					<tr className="text-right text-gray-400 [&>th]:pb-1.5 [&>th]:pl-2 [&>th]:text-xs [&>th]:font-semibold">
						<td />
						<th scope="col" className="w-14 !text-center">Have</th>
						<th scope="col" title="From events, the monthly shop and the Training Pass, by the end of the banner">Coming</th>
						<th scope="col" title="To raise every hint of each uma all the way">Needed</th>
						<th scope="col" className="whitespace-nowrap">Spend now</th>
					</tr>
				</thead>
				<tbody>
					{HINT_BOOKS.map((kind, index) => {
						const answer = coming && hintBookGoal(held[index], coming[index], needed[index])
						return (
							<tr key={kind.held} className="border-t border-gray-700 text-right text-gray-100 [&>td]:py-1 [&>td]:pl-2">
								<th scope="row" className="text-left font-normal leading-tight text-gray-300">
									<span className="flex items-center gap-1.5">
										{/* Empty alt: the label beside it already names the book. */}
										<img src={kind.icon} alt="" className="h-6 w-6 shrink-0 object-contain" />
										{kind.label}
									</span>
								</th>
								<td>
									<CountStepper value={held[index]} onChange={(next) => setHeld({ [kind.held]: next })} chips={ITEM_CHIPS} label={kind.label}>
										<NumberField value={held[index]} onChange={(next) => setHeld({ [kind.held]: next })} ariaLabel={`${kind.label}, have`} className={`${FIELD} w-12`} />
									</CountStepper>
								</td>
								<td>{coming ? coming[index].toLocaleString() : "–"}</td>
								<td>{coming ? needed[index].toLocaleString() : "–"}</td>
								<td className={`whitespace-nowrap font-bold ${answer ? (answer.short > 0 ? "text-pull-over" : "text-pull-ok") : ""}`}>
									{!answer ? "–" : answer.short > 0 ? `Short ${answer.short.toLocaleString()}` : answer.spendNow.toLocaleString()}
								</td>
							</tr>
						)
					})}
				</tbody>
			</table>

			<label className={`flex items-center gap-3 self-start border-t border-gray-700 pt-3 @min-[28rem]/estimate:justify-between @min-[28rem]/estimate:gap-2 @min-[28rem]/estimate:border-t-0 @min-[28rem]/estimate:pt-0 ${BESIDE_ROW}`}>
				<ToggleSwitch
					ariaLabel="Monthly shop books"
					// ON by default, so a field the API didn't send reads as on.
					checked={userStatsData.monthly_shop_books !== false}
					onChange={(checked) => setStats({ monthly_shop_books: checked })}
				/>
				<span className="text-sm text-gray-300 @min-[28rem]/estimate:-order-1 @min-[28rem]/estimate:text-xs">Monthly shop books</span>
			</label>
		</div>
	)
}
