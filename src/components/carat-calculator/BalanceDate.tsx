/**
 * "Balances as of": the day the numbers in Current Resources are from, and the
 * line that asks about it when one of them changes (notes/planner-dates-plan.md,
 * Design 6). What a date does to the numbers is utils/projectionAnchor.ts.
 */

import { useState } from "react"
import { X } from "lucide-react"
import type { UserStats } from "../../types"
import { formatDate, formatSheetsDate } from "../../utils/dateFormat"
import { EARLIEST_BALANCE_DAY, balanceDate, balancesFromDay, balancesFromNow } from "../../utils/projectionAnchor"

type StoredDate = UserStats["balances_at"]

/** A date's day on the player's own clock, as a date input holds one. */
const inputDay = (at: Date | null): string => (at ? formatSheetsDate(at.toISOString()) : "")

/** The label, the day, "Use now" and clear. Empty is the default: the balances are from now. */
export function BalanceDateField({ value, onChange }: { value: StoredDate; onChange: (next: string | null) => void }) {
	const set = balanceDate({ balances_at: value })
	const stored = inputDay(set)
	// What is being typed, until it is a day that can be picked. A date input
	// reports every step of a typed year ("0002", "0020"), and writing the saved
	// day back over one of those would wipe what the player is typing.
	const [draft, setDraft] = useState<string | null>(null)
	const commit = (next: string | null) => {
		setDraft(null)
		onChange(next)
	}
	return (
		<div
			// The width and left edge of the balances under it (IncomeForm).
			className="mx-auto mb-3 flex w-full max-w-[34rem] flex-wrap items-center gap-x-1.5 gap-y-1.5 @3xl:max-w-none"
			title="The day the numbers below are from. Income is added from then on. Leave it empty if they are from right now."
		>
			<label className="flex items-center gap-2">
				<span className="whitespace-nowrap text-[11px] text-gray-400 @income-wide:text-sm">Balances as of</span>
				<input
					type="date"
					value={draft ?? stored}
					min={EARLIEST_BALANCE_DAY}
					max={inputDay(new Date())}
					onChange={(event) => {
						const day = event.target.value
						const next = balancesFromDay(day)
						if (next) commit(next)
						else setDraft(day)
					}}
					// Emptied with the browser's own Clear, and left that way. A
					// half-typed date is empty too, but the input calls that bad input.
					onBlur={(event) => {
						if (draft === "" && !event.target.validity.badInput && stored) commit(null)
						else setDraft(null)
					}}
					className="field w-[7.75rem] px-1.5 text-xs [color-scheme:dark] in-data-[theme-mode=light]:[color-scheme:light]"
				/>
			</label>
			<button type="button" onClick={() => commit(balancesFromNow())} className="btn">
				Use now
			</button>
			{set && (
				<button
					type="button"
					onClick={() => commit(null)}
					aria-label="Clear the balance date"
					title="Clear the date. The numbers count as from right now."
					className="btn btn-icon"
				>
					<X aria-hidden="true" />
				</button>
			)}
		</div>
	)
}

/**
 * Asked after a balance, "Pulled so far" or "Free pulls left" changes while a
 * date is set: the three have to be from one day, or income or pulls are
 * counted twice. Nothing moves until the button is pressed.
 *
 * `besideField`: right under the date's own box (Current Resources), which
 * already shows the day, so only the button is drawn. The day is still in its
 * name, since a screen reader reads out the button and not the box above it.
 */
export function BalanceDatePrompt({ date, onSetNow, besideField = false, className = "" }: {
	date: Date
	onSetNow: () => void
	besideField?: boolean
	className?: string
}) {
	const day = formatDate(date.toISOString())
	const dated = `Balances as of ${day}.`
	return (
		<div role="status" className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-gray-100 ${className}`}>
			{!besideField && <span>{dated}</span>}
			<button type="button" onClick={onSetNow} className="btn">
				{besideField && (
					<>
						<span className="sr-only">{dated}</span>{" "}
					</>
				)}
				{/* A date from earlier today: "today" would change nothing they can see. */}
				{day === formatDate(new Date().toISOString()) ? "Set to now" : "Set to today"}
			</button>
		</div>
	)
}
