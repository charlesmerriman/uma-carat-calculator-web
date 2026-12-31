import type React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import type { DayAfter, DayLine, DayRewards } from "../../utils/dayRewards"
import { formatUtcDay } from "../../utils/dateFormat"

/**
 * THE DAY VIEW under the forecast: what one day pays, line by line (the "Day by
 * day" layer). The figures are utils/dayRewards.ts's; this only draws them.
 *
 * It sits under the chart rather than floating over it, because people step
 * through days and watch the line move. The heading and arrows are above the
 * table so that they hold still while its length changes.
 *
 * "UTC" is written after the date because the engine counts in UTC days: a
 * reward at 22:00 UTC on the 12th is on the 13th in Japan, where the Timeline
 * shows it (frontend/docs/resource-projection-logic.md).
 */

interface ForecastDayProps {
	day: DayRewards
	/** One day back or forward, or absent at the end of what can be picked. */
	onPrevious?: () => void
	onNext?: () => void
}

/** Nothing in a cell that pays nothing: a column of zeros reads as amounts. */
const figure = (amount: number) => (Math.round(amount) === 0 ? "" : Math.round(amount).toLocaleString("en-US"))

const NUMBER_CELL = "py-0.5 pl-3 text-right align-top tabular-nums sm:pl-5"

const Lines: React.FC<{ heading: string; lines: DayLine[]; balances: DayRewards["balances"] }> = ({ heading, lines, balances }) =>
	lines.length === 0 ? null : (
		<tbody>
			<tr>
				<th scope="rowgroup" colSpan={balances.length + 1} className="pt-2 pb-0.5 text-left font-semibold text-gray-400">
					{heading}
				</th>
			</tr>
			{lines.map((line, position) => (
				<tr key={`${line.key}-${position}`}>
					<th scope="row" className="py-0.5 text-left font-normal text-gray-100">{line.name}</th>
					{balances.map(({ key }) => (
						<td key={key} className={`${NUMBER_CELL} text-gray-100`}>{figure(line.amounts[key])}</td>
					))}
				</tr>
			))}
		</tbody>
	)

/** "After A and B End": in the plan's own words for a row counted to another date, "After A Is Counted". */
function afterHeading(banners: DayAfter["banners"]): string {
	const said = (counted: boolean) => {
		const names = banners.filter((banner) => banner.counted === counted).map((banner) => banner.name)
		if (names.length === 0) return []
		const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
		const one = names.length === 1
		return [`${list} ${counted ? (one ? "Is Counted" : "Are Counted") : one ? "Ends" : "End"}`]
	}
	return `After ${[...said(false), ...said(true)].join(" and ")}`
}

const StepButton: React.FC<{ label: string; onClick?: () => void; children: React.ReactNode }> = ({ label, onClick, children }) => (
	<button
		type="button"
		onClick={onClick}
		disabled={!onClick}
		aria-label={label}
		title={label}
		className="btn btn-icon"
	>
		{children}
	</button>
)

const ForecastDay: React.FC<ForecastDayProps> = ({ day, onPrevious, onNext }) => (
	<div className="border-t border-edge px-4 pt-2.5 pb-3 text-xs" data-forecast-day="">
		<div className="flex items-center gap-2">
			<StepButton label="Previous day" onClick={onPrevious}>
				<ChevronLeft aria-hidden="true" />
			</StepButton>
			<StepButton label="Next day" onClick={onNext}>
				<ChevronRight aria-hidden="true" />
			</StepButton>
			<h3 aria-live="polite" className="card-heading ml-1 tabular-nums">
				{formatUtcDay(day.end)} UTC
			</h3>
		</div>
		{/* No wider than it reads: across the whole card, a name and its figure are a screen apart. */}
		<table className="mt-1 w-full max-w-2xl border-collapse">
			<thead>
				<tr className="align-bottom text-gray-400">
					<td />
					{day.balances.map(({ key, label }) => (
						<th key={key} scope="col" className="col-name w-px pl-3 text-right sm:pl-5 sm:whitespace-nowrap">{label}</th>
					))}
				</tr>
			</thead>
			<Lines heading="On This Day" lines={day.dated} balances={day.balances} />
			<Lines heading="Regular Income" lines={day.regular} balances={day.balances} />
			{/* Last, so that everything over it is in the banner's row. */}
			{day.after.map((later) => (
				<Lines key={later.at} heading={afterHeading(later.banners)} lines={later.lines} balances={day.balances} />
			))}
			<tfoot>
				<tr className="border-t border-edge font-semibold text-gray-100">
					<th scope="row" className="pt-1.5 text-left">Total</th>
					{day.balances.map(({ key }) => (
						// Always written, a zero too: it is the answer.
						<td key={key} className="pt-1.5 pl-3 text-right tabular-nums sm:pl-5">{Math.round(day.total[key]).toLocaleString("en-US")}</td>
					))}
				</tr>
			</tfoot>
		</table>
	</div>
)

export default ForecastDay
