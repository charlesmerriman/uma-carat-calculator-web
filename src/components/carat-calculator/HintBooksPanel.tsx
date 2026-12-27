/**
 * Hint Books: pick an uma banner to save for, and see per kind how many books
 * are coming by its end and how many of the held ones can be spent now
 * (notes/hint-books-plan.md). The arithmetic is utils/hintBooks.
 *
 * Four answers and never a total: nothing in the game swaps one kind for
 * another, and one total would hide that it is the rare ones to hoard.
 *
 * Under Uncap Crystals and closed until opened (owner, 2026-12-26): the income
 * panel is long already. Opened, it stays open until a reload.
 */

import { useId, useMemo } from "react"
import { BookText, Book as BookIcon, ChevronDown, Library } from "lucide-react"
import { motion, useReducedMotion } from "framer-motion"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useBalanceDateQuestion } from "../../hooks/useBalanceDateQuestion"
import { useEstimateBanner, useVisitChoice } from "../../hooks/useEstimateBanner"
import { useRememberedOpen } from "../../hooks/useRememberedOpen"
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
	"rounded-md border border-gray-600 bg-gray-700 px-1 py-1 text-center text-xs text-gray-100 outline-none focus:border-gray-500 @income-wide:text-sm"

/** The books' own colours in the game: green for white skills, gold for the rare ones. */
const TINT = {
	common: "text-emerald-400 in-data-[theme-mode=light]:text-emerald-700",
	rare: "text-amber-400 in-data-[theme-mode=light]:text-amber-700",
}

/** Past any real plan, and few enough digits for the box. */
const MAX_UMAS = 99

export const HintBooksPanel = () => {
	const { userStatsData, setUserStatsData, incomeLedger, hintBookStock, umaBannerData, calculationConstants } = useCalculatorData()
	const [open, setOpen] = useRememberedOpen("hint-books", false)
	const { options, selected, select } = useEstimateBanner("hintBooks.selectedBannerId", umaBannerData, projectionAnchor(userStatsData).now)
	const [umasChoice, setUmasChoice] = useVisitChoice("hintBooks.umas")
	// MotionConfig's reducedMotion="user" stops transforms, not a height animation.
	const reducedMotion = useReducedMotion()
	const bodyId = useId()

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
		<div className="border-t border-gray-700">
			<button
				type="button"
				onClick={() => setOpen((previous) => !previous)}
				aria-expanded={open}
				aria-controls={bodyId}
				className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-gray-700/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand @income-wide:px-5"
			>
				<Library className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
				<span className="font-display text-sm font-semibold text-gray-100">Hint Books</span>
				<span className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-brand/40 bg-brand/10">
					<ChevronDown className={`h-4 w-4 shrink-0 text-brand transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
				</span>
			</button>

			{/* The same closing box as Projection settings: `inert` keeps what is
			    hidden out of the tab order. */}
			<motion.div
				id={bodyId}
				initial={false}
				animate={{ height: open ? "auto" : 0, opacity: open ? 1 : 0 }}
				transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeInOut" }}
				style={{ overflow: "hidden" }}
			>
				<div inert={!open} aria-hidden={!open} className="mx-auto max-w-[34rem] px-4 pb-4 pt-1 @income-wide:max-w-none @income-wide:px-5 @income-wide:pb-5">
					<div className="flex items-center gap-3">
						<div className="min-w-0 flex-1">
							<EstimateBannerSelect type="Uma" options={options} selected={selected} onSelect={select} />
						</div>
						<div className="flex shrink-0 items-center gap-1.5">
							<span className="text-xs text-gray-300" title="How many umas to save for">Umas</span>
							<CountStepper value={umas} onChange={setUmas} chips={ITEM_CHIPS} label="Umas">
								<NumberField value={umas} onChange={setUmas} mediumStep={1} ariaLabel="Umas to save for" className={`${FIELD} w-10`} />
							</CountStepper>
						</div>
					</div>

					{balanceQuestion.asked && balancesAt && (
						<BalanceDatePrompt date={balancesAt} onSetNow={() => setStats({ balances_at: balancesFromNow() })} className="mt-3" />
					)}

					<table className="mt-3 w-full text-xs tabular-nums @income-wide:text-sm">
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
								const Icon = kind.text ? BookText : BookIcon
								return (
									<tr key={kind.held} className="border-t border-gray-700 text-right text-gray-100 [&>td]:py-1.5 [&>td]:pl-2">
										<th scope="row" className="text-left font-normal leading-tight text-gray-300">
											<span className="flex items-center gap-1.5">
												<Icon className={`h-4 w-4 shrink-0 ${kind.rare ? TINT.rare : TINT.common}`} aria-hidden="true" />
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

					<label className="mt-2 flex items-center gap-3 border-t border-gray-700 pt-3">
						<ToggleSwitch
							ariaLabel="Monthly shop books"
							// ON by default, so a field the API didn't send reads as on.
							checked={userStatsData.monthly_shop_books !== false}
							onChange={(checked) => setStats({ monthly_shop_books: checked })}
						/>
						<span className="text-sm text-gray-300">Monthly shop books</span>
					</label>
				</div>
			</motion.div>
		</div>
	)
}
