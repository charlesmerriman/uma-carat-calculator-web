/**
 * The Lab's Ledger (notes/data-lab-plan.md, canvas shots 05 and 06): where
 * every banner's income comes from, the source sheet's breakdown brought back.
 *
 * - By banner: one row per banner end still ahead, one column per income
 *   source, then the window's sum and the running total. A cell that events,
 *   races or purchases paid into opens the entries behind it, each one click
 *   from its record.
 * - By day: a bar per day for the next ten weeks, the week around the picked
 *   day as rows, and what paid on that day. "Why does the chart jump on the
 *   29th?" is answered by picking the bar.
 *
 * Every figure is the planner's own engine's (utils/incomeProjection.ts),
 * asked once per end date; a window is the difference between two answers
 * (ledgerRows.ts). Nothing here adds income up a second way, and nothing here
 * is read back by the Calculator.
 *
 * The engine runs on the calculator's catalogue (the same ledger rows, ranks
 * and constants the planner reads), on the editor's own plan or on a sample
 * profile kept on this device (ledgerProfile.ts).
 */

import { useEffect, useMemo, useState } from "react"
import { NavLink } from "react-router-dom"
import { ChartColumn, Download, Pencil, Table2, TriangleAlert } from "lucide-react"
import { useCalculatorData } from "../../../../services/CalculatorContext"
import { formatDate, formatUtcDay } from "../../../../utils/dateFormat"
import { createIncomeProjection } from "../../../../utils/incomeProjection"
import { ADMIN_LAB_PATH } from "../../adminRoutes"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_ICON, ADMIN_SMALL, adminChip, adminCount } from "../../form/adminStyles"
import { INCOME_LABELS } from "../../../../utils/incomeLabels"
import { ENTRY_RESOURCE } from "../../incomeLines"
import { NumberField } from "../../../NumberField"
import { CAREER_FIELDS } from "../../../carat-calculator/careerFields"
import { readSample, sampleStats, writeSample, type SampleProfile } from "./ledgerProfile"
import {
	LEDGER_CURRENCIES, buildLedger, dayEnds, type Ledger, type LedgerCurrency, type LedgerEntry, type LedgerRow,
} from "../../../../utils/incomeWindows"
import { bannerEnds, ledgerCsv, ledgerFigure, ledgerTotals, oddCells, oddDays } from "./ledgerRows"
import { useOpenRecord } from "./openRecord"

/** A column's heading: the part's name, cut to what fits a column. The full name is its tooltip. */
const HEADINGS: Record<string, string> = {
	daily: "Daily carats",
	team_trials: "Team Trials",
	club_rank: "Club rank",
	login_and_gifts: "Login, gifts",
	misc_earnings: "Misc",
	careers: "Careers",
	daily_carat_pack: "Carat pack",
	training_pass: "Training pass",
	shop_tickets: "Shop",
	events: "Events",
	champions_meeting: "CM",
	league_of_heroes: "LoH",
	purchases: "Purchases",
}

/** How many days the day view covers: ten weeks. */
const DAY_COUNT = 70

/** Column widths, in rem (the grid is a fixed layout, like the Sheet's). */
const NUMBER_WIDTH = 2.5
const NAME_WIDTH = 15
const DATE_WIDTH = 6.5
const FIGURE_WIDTH = 6.75
const TOTAL_WIDTH = 7.5

type Settings = "plan" | "sample"

/** A file the browser saves, from text built in the page. */
function download(name: string, text: string): void {
	const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }))
	const link = document.createElement("a")
	link.href = url
	link.download = name
	link.click()
	URL.revokeObjectURL(url)
}

/** A figure in a cell: an en dash for nothing, so a blank reads as "nothing here". */
const cellFigure = (value: number) => (Math.round(value) === 0 ? "–" : ledgerFigure(value))

const dateOf = (row: LedgerRow) => formatDate(row.end.end.toISOString())
/** A day row is a whole UTC day, so its name is the UTC date wherever it is read. */
const dayOf = (row: LedgerRow) => formatUtcDay(row.end.end)

export const LabLedger = ({ view }: { view: "banner" | "day" }) => {
	const {
		userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
		anniversaryEventData, userPlannedPurchaseData, incomeLedger, fullIncomeLedger, careerPeriods, calculationConstants,
		umaBannerData, supportBannerData, stepUpBannerData,
	} = useCalculatorData()
	const [settings, setSettings] = useState<Settings>(userStatsData ? "plan" : "sample")
	const [sample, setSample] = useState<SampleProfile>(readSample)
	const [currency, setCurrency] = useState<LedgerCurrency>("freeCarats")

	const changeSample = (change: Partial<SampleProfile>) => {
		const next = { ...sample, ...change }
		setSample(next)
		writeSample(next)
	}

	// ONE projection for the whole screen, so every row shares one "now" and one
	// "today" (the engine's two anchors) and a window is a fair subtraction.
	const projection = useMemo(() => {
		const mine = settings === "plan" && userStatsData
		return createIncomeProjection({
			userStatsData: mine ? userStatsData : sampleStats(sample),
			clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData, anniversaryEventData,
			// My plan is fed exactly what the planner's rows are: the editor's
			// purchases, and the ledger without the races they skip. A sample
			// buys nothing and enters every race.
			userPlannedPurchaseData: mine ? userPlannedPurchaseData : [],
			incomeLedger: mine ? incomeLedger : fullIncomeLedger,
			careerPeriods,
			constants: calculationConstants,
		})
	}, [
		settings, sample, userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
		anniversaryEventData, userPlannedPurchaseData, incomeLedger, fullIncomeLedger, careerPeriods, calculationConstants,
	])

	const ledger = useMemo(() => {
		const ends = view === "day"
			? dayEnds(projection.now, DAY_COUNT)
			: bannerEnds([...umaBannerData, ...supportBannerData, ...stepUpBannerData].map((banner) => banner.banner_timeline), projection.now)
		return buildLedger(projection, ends, currency)
	}, [view, projection, currency, umaBannerData, supportBannerData, stepUpBannerData])

	const csv = () => {
		const first = view === "day"
			? { heading: "Day", text: dayOf }
			: { heading: "Banner", text: (row: LedgerRow) => [row.end.label, ...row.end.others].join(" + ") }
		download(view === "day" ? "ledger-by-day.csv" : "ledger-by-banner.csv", ledgerCsv(ledger, INCOME_LABELS, first, view === "day" ? null : dateOf))
	}

	const ranks: ReadonlyArray<{ key: "club_rank" | "team_trials_rank" | "champions_meeting_rank" | "league_of_heroes_rank"; label: string; options: ReadonlyArray<{ id: number; name: string }> }> = [
		{ key: "club_rank", label: "Club rank", options: clubRankData },
		{ key: "team_trials_rank", label: "Team Trials", options: teamTrialsRankData },
		{ key: "champions_meeting_rank", label: "CM", options: championsMeetingRankData },
		{ key: "league_of_heroes_rank", label: "LoH", options: leagueOfHeroesRankData },
	]
	const switches: ReadonlyArray<{ key: "daily_carat" | "training_pass" | "misc_earnings" | "monthly_shop_tickets" | "careers_enabled" | "reroll_pack"; label: string }> = [
		{ key: "daily_carat", label: "Daily carat pack" },
		{ key: "training_pass", label: "Training pass" },
		{ key: "misc_earnings", label: "Misc earnings" },
		{ key: "monthly_shop_tickets", label: "Shop tickets" },
		{ key: "careers_enabled", label: "Careers" },
		// It changes nothing but careers.
		...(sample.careers_enabled ? [{ key: "reroll_pack", label: "Reroll pack" } as const] : []),
	]

	return (
		<>
			<div className="lab-head">
				<label className="lab-pick">
					<span>Settings</span>
					<select aria-label="Settings" value={settings} onChange={(event) => setSettings(event.target.value as Settings)}>
						{userStatsData && <option value="plan">My plan</option>}
						<option value="sample">Sample profile</option>
					</select>
				</label>
				<div className="admin-seg" role="group" aria-label="Balance">
					{LEDGER_CURRENCIES.map((item) => (
						<button key={item.key} type="button" aria-pressed={currency === item.key} onClick={() => setCurrency(item.key)}>
							{item.label}
						</button>
					))}
				</div>
				<span className="lab-spacer" />
				<nav className="admin-seg" aria-label="Ledger view">
					<NavLink to={`${ADMIN_LAB_PATH}/ledger`} end>
						<Table2 aria-hidden="true" />
						By banner
					</NavLink>
					<NavLink to={`${ADMIN_LAB_PATH}/ledger/days`}>
						<ChartColumn aria-hidden="true" />
						By day
					</NavLink>
				</nav>
				<button type="button" className={ADMIN_BUTTON} onClick={csv}>
					<Download aria-hidden="true" />
					Download CSV
				</button>
			</div>

			{settings === "sample" && (
				<div className="lab-head lab-sample" role="group" aria-label="Sample profile">
					{ranks.map((rank) => (
						<label key={rank.key} className="lab-pick">
							<span>{rank.label}</span>
							<select
								aria-label={rank.label}
								value={sample[rank.key] ?? ""}
								onChange={(event) => changeSample({ [rank.key]: event.target.value === "" ? null : Number(event.target.value) })}
							>
								<option value="">None</option>
								{rank.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
							</select>
						</label>
					))}
					{switches.map((item) => (
						<label key={item.key} className="lab-check">
							<input type="checkbox" checked={sample[item.key]} onChange={(event) => changeSample({ [item.key]: event.target.checked })} />
							{item.label}
						</label>
					))}
					{sample.careers_enabled && CAREER_FIELDS.map(({ key, label, max }) => (
						<label key={key} className="lab-pick">
							<span>{label}</span>
							<NumberField
								value={Math.min(sample[key], max(calculationConstants, careerPeriods ?? []))}
								onChange={(next) => changeSample({ [key]: Math.min(next, max(calculationConstants, careerPeriods ?? [])) })}
								ariaLabel={label}
								className="w-8 bg-transparent text-center"
							/>
						</label>
					))}
				</div>
			)}

			{ledger.columns.length === 0
				? <p className="admin-help">Nothing pays {LEDGER_CURRENCIES.find((item) => item.key === currency)?.label.toLowerCase()} on these settings</p>
				// Keyed by what the rows are, so a picked cell or day never points at another view's row.
				: view === "day"
					? <LedgerDays key={`${settings}-${currency}`} ledger={ledger} balance={LEDGER_CURRENCIES.find((item) => item.key === currency)?.label ?? ""} />
					: <LedgerBanners key={`${settings}-${currency}`} ledger={ledger} />}
		</>
	)
}

/** One entry: what paid, when, how much, and the way to its record. */
const EntryRow = ({ entry, sub, open }: { entry: LedgerEntry; sub: string; open: (resource: string, id: number) => void }) => {
	const resource = ENTRY_RESOURCE[entry.kind]
	return (
		<div className="lab-row">
			<div className="lab-row__main">
				<span className="lab-row__title">{entry.name}</span>
				<span className="lab-row__sub">{sub}</span>
			</div>
			{entry.amount !== null && <span className="lab-row__fig lab-row__fig--sm">{ledgerFigure(entry.amount)}</span>}
			{resource && entry.sourceId !== null && (
				<button
					type="button"
					aria-label={`Open ${entry.name}`}
					title="Open the record"
					className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`}
					onClick={() => open(resource, Number(entry.sourceId))}
				>
					<Pencil aria-hidden="true" />
				</button>
			)}
		</div>
	)
}

interface OpenCell {
	row: string
	column: string
	/** Where the cell is on the screen, so its entries open under it. */
	top: number
	left: number
}

/** The entries card's width, in px (lab.css `.lab-pop`: 27rem). */
const POP_WIDTH = 432

const LedgerBanners = ({ ledger }: { ledger: Ledger }) => {
	const openRecord = useOpenRecord()
	const [open, setOpen] = useState<OpenCell | null>(null)
	const odd = useMemo(() => oddCells(ledger), [ledger])
	const totals = useMemo(() => ledgerTotals(ledger), [ledger])

	// The card is placed against the screen, so anything that moves the cell closes it.
	// Its own list scrolling moves nothing: before this was skipped, a long list's
	// scroll bar closed the card on the first drag (a tester, 2026-12-04).
	useEffect(() => {
		if (!open) return
		const close = () => setOpen(null)
		const onScroll = (event: Event) => {
			if (event.target instanceof Element && event.target.closest(".lab-pop")) return
			close()
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") close()
		}
		const onPointer = (event: PointerEvent) => {
			if (event.target instanceof Element && event.target.closest(".lab-pop, .lab-cell")) return
			close()
		}
		window.addEventListener("scroll", onScroll, true)
		window.addEventListener("resize", close)
		window.addEventListener("keydown", onKey)
		window.addEventListener("pointerdown", onPointer)
		return () => {
			window.removeEventListener("scroll", onScroll, true)
			window.removeEventListener("resize", close)
			window.removeEventListener("keydown", onKey)
			window.removeEventListener("pointerdown", onPointer)
		}
	}, [open])

	const toggle = (row: LedgerRow, column: string, cell: HTMLElement) => {
		if (open?.row === row.end.key && open.column === column) return setOpen(null)
		const box = cell.getBoundingClientRect()
		const left = Math.max(8, Math.min(box.right - POP_WIDTH, window.innerWidth - POP_WIDTH - 8))
		setOpen({ row: row.end.key, column, top: box.bottom + 6, left })
	}

	const opened = open ? ledger.rows.find((row) => row.end.key === open.row) : undefined
	const openedCell = open && opened ? opened.cells[open.column] : undefined
	const width = NUMBER_WIDTH + NAME_WIDTH + DATE_WIDTH + ledger.columns.length * FIGURE_WIDTH + TOTAL_WIDTH * 2

	return (
		<div className="lab-sheet">
			<div className="lab-sheet__scroll">
				<table className="lab-grid" aria-label="Income by banner" style={{ width: `${width}rem` }}>
					<colgroup>
						<col style={{ width: `${NUMBER_WIDTH}rem` }} />
						<col style={{ width: `${NAME_WIDTH}rem` }} />
						<col style={{ width: `${DATE_WIDTH}rem` }} />
						{ledger.columns.map((column) => <col key={column.key} style={{ width: `${FIGURE_WIDTH}rem` }} />)}
						<col style={{ width: `${TOTAL_WIDTH}rem` }} />
						<col style={{ width: `${TOTAL_WIDTH}rem` }} />
					</colgroup>
					<thead>
						<tr>
							<th className="lab-n" aria-label="Row" />
							<th className="lab-frozen">Banner</th>
							<th>Ends</th>
							{ledger.columns.map((column) => (
								<th key={column.key} className="num" title={INCOME_LABELS[column.key]}>{HEADINGS[column.key] ?? column.key}</th>
							))}
							<th className="num lab-frozen-end" style={{ right: `${TOTAL_WIDTH}rem` }}>This window</th>
							<th className="num is-worked lab-frozen-end" title="The planner's total for a banner that ends then">To this date</th>
						</tr>
					</thead>
					<tbody>
						{ledger.rows.map((row, index) => (
							<tr key={row.end.key}>
								<td className="lab-n">{index + 1}</td>
								<td className="lab-frozen">
									<div className="lab-name">
										{row.end.picture && <img src={row.end.picture} alt="" loading="lazy" className="admin-thumb" />}
										<span title={[row.end.label, ...row.end.others].join(" + ")}>
											{row.end.label}
											{row.end.others.length > 0 && ` + ${row.end.others.length}`}
										</span>
									</div>
								</td>
								<td>{dateOf(row)}</td>
								{ledger.columns.map((column) => {
									const cell = row.cells[column.key]
									const isOpen = open?.row === row.end.key && open.column === column.key
									const classes = `num ${odd.has(`${row.end.key}|${column.key}`) ? "is-odd" : ""} ${isOpen ? "is-sel" : ""}`
									if (cell.entries.length === 0) return <td key={column.key} className={classes}>{cellFigure(cell.amount)}</td>
									return (
										<td key={column.key} className={classes}>
											<button
												type="button"
												className="lab-cell"
												aria-expanded={isOpen}
												aria-label={`${INCOME_LABELS[column.key]}, ${row.end.label}: ${ledgerFigure(cell.amount)}`}
												onClick={(event) => toggle(row, column.key, event.currentTarget)}
											>
												{cellFigure(cell.amount)}
											</button>
										</td>
									)
								})}
								<td className="num is-total lab-frozen-end" style={{ right: `${TOTAL_WIDTH}rem` }}>{ledgerFigure(row.window)}</td>
								<td className="num is-worked is-total lab-frozen-end">{ledgerFigure(row.toDate)}</td>
							</tr>
						))}
					</tbody>
					<tfoot>
						<tr>
							<td className="lab-n" />
							<td className="lab-frozen">Total</td>
							<td />
							{ledger.columns.map((column) => <td key={column.key} className="num">{ledgerFigure(totals.cells[column.key])}</td>)}
							<td className="num is-total lab-frozen-end" style={{ right: `${TOTAL_WIDTH}rem` }}>{ledgerFigure(totals.window)}</td>
							<td className="lab-frozen-end" />
						</tr>
					</tfoot>
				</table>
			</div>
			<div className="lab-sheet__foot">
				<span>{ledger.rows.length} banner ends ahead</span>
				<span className="lab-spacer" />
				{odd.size > 0 && (
					<span className={adminChip("warn")}>
						<TriangleAlert aria-hidden="true" />
						{odd.size} far from {odd.size === 1 ? "its" : "their"} column's usual
					</span>
				)}
			</div>
			{open && opened && openedCell && (
				<section className={`${ADMIN_CARD} lab-card lab-pop`} style={{ top: open.top, left: open.left }} aria-label={`${INCOME_LABELS[open.column]}, ${opened.end.label}`}>
					<div className="lab-card__head">
						{INCOME_LABELS[open.column]}
						<span className={adminCount()}>{openedCell.entries.length}</span>
						<span className="lab-spacer" />
						<span>{ledgerFigure(openedCell.amount)}</span>
					</div>
					<div className="lab-pop__list">
						{openedCell.entries.map((entry) => (
							<EntryRow key={entry.key} entry={entry} sub={formatDate(entry.at.toISOString())} open={openRecord} />
						))}
					</div>
				</section>
			)}
		</div>
	)
}

/** A round figure at or above the tallest bar, for the chart's top line. */
function axisTop(tallest: number): number {
	if (tallest <= 0) return 1
	const step = 10 ** Math.floor(Math.log10(tallest))
	return Math.ceil(tallest / step) * step
}

const LedgerDays = ({ ledger, balance }: { ledger: Ledger; balance: string }) => {
	const openRecord = useOpenRecord()
	const odd = useMemo(() => oddDays(ledger), [ledger])
	// Opens on the day that pays most: that is the one somebody came to ask about.
	const [picked, setPicked] = useState(() => ledger.rows.reduce((best, row, index) => (row.window > ledger.rows[best].window ? index : best), 0))
	const at = Math.min(picked, ledger.rows.length - 1)
	const day = ledger.rows[at]
	const top = axisTop(Math.max(...ledger.rows.map((row) => row.window)))
	// The week around the picked day, kept inside the days there are.
	const first = Math.max(0, Math.min(at - 3, ledger.rows.length - 7))
	const week = ledger.rows.slice(first, first + 7)
	const paying = ledger.columns.filter((column) => Math.round(day.cells[column.key].amount) !== 0)

	return (
		<>
			<section className={`${ADMIN_CARD} lab-card`} aria-label="Each day">
				<div className="lab-card__head">
					{balance} a day, the next {ledger.rows.length} days
					<span className="lab-spacer" />
					{odd.size > 0 && (
						<span className={adminChip("warn")}>
							<TriangleAlert aria-hidden="true" />
							{odd.size} {odd.size === 1 ? "day" : "days"} over four times the usual
						</span>
					)}
				</div>
				<div className="lab-days">
					<div className="lab-days__axis" aria-hidden="true">
						<span>{ledgerFigure(top)}</span>
						<span>{ledgerFigure(top / 2)}</span>
						<span>0</span>
					</div>
					<div className="lab-days__bars">
						{ledger.rows.map((row, index) => (
							<button
								key={row.end.key}
								type="button"
								aria-pressed={index === at}
								aria-label={`${dayOf(row)}: ${ledgerFigure(row.window)}`}
								title={`${dayOf(row)}: ${ledgerFigure(row.window)}`}
								className={`lab-day ${index === at ? "lab-day--sel" : odd.has(row.end.key) ? "lab-day--odd" : ""}`}
								style={{ height: `${Math.max(1.5, (row.window / top) * 100)}%` }}
								onClick={() => setPicked(index)}
							/>
						))}
					</div>
					<div className="lab-days__ticks" aria-hidden="true">
						{ledger.rows.filter((_, index) => index % 7 === 0).map((row) => <span key={row.end.key}>{dayOf(row)}</span>)}
					</div>
				</div>
			</section>

			<div className="lab-cols lab-cols--side">
				<div className="lab-sheet">
					<div className="lab-sheet__scroll">
						<table
							className="lab-grid"
							aria-label="Income by day"
							style={{ width: `${NUMBER_WIDTH + DATE_WIDTH + 1.5 + ledger.columns.length * FIGURE_WIDTH + TOTAL_WIDTH}rem` }}
						>
							<colgroup>
								<col style={{ width: `${NUMBER_WIDTH}rem` }} />
								<col style={{ width: `${DATE_WIDTH + 1.5}rem` }} />
								{ledger.columns.map((column) => <col key={column.key} style={{ width: `${FIGURE_WIDTH}rem` }} />)}
								<col style={{ width: `${TOTAL_WIDTH}rem` }} />
							</colgroup>
							<thead>
								<tr>
									<th className="lab-n" aria-label="Row" />
									<th className="lab-frozen">Day</th>
									{ledger.columns.map((column) => (
										<th key={column.key} className="num" title={INCOME_LABELS[column.key]}>{HEADINGS[column.key] ?? column.key}</th>
									))}
									<th className="num lab-frozen-end">That day</th>
								</tr>
							</thead>
							<tbody>
								{week.map((row, offset) => (
									<tr key={row.end.key} className={row === day ? "is-row-sel" : ""}>
										<td className="lab-n">{first + offset + 1}</td>
										<td className="lab-frozen">
											<button type="button" className="lab-cell lab-cell--start" aria-pressed={row === day} onClick={() => setPicked(first + offset)}>
												{dayOf(row)}
											</button>
										</td>
										{ledger.columns.map((column) => <td key={column.key} className="num">{cellFigure(row.cells[column.key].amount)}</td>)}
										<td className="num is-total lab-frozen-end">{ledgerFigure(row.window)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>

				<section className={`${ADMIN_CARD} lab-card lab-card--picked`} aria-label={`What paid on ${dayOf(day)}`}>
					<div className="lab-card__head">
						{dayOf(day)}
						<span className="lab-spacer" />
						<span>{ledgerFigure(day.window)}</span>
					</div>
					{paying.map((column) => {
						const cell = day.cells[column.key]
						// A source with entries is listed by them; one without (a recurring source) as itself.
						if (cell.entries.length > 0) {
							return cell.entries.map((entry) => <EntryRow key={`${column.key}-${entry.key}`} entry={entry} sub={INCOME_LABELS[column.key]} open={openRecord} />)
						}
						return (
							<div key={column.key} className="lab-row">
								<div className="lab-row__main">
									<span className="lab-row__title">{INCOME_LABELS[column.key]}</span>
								</div>
								<span className="lab-row__fig lab-row__fig--sm">{ledgerFigure(cell.amount)}</span>
							</div>
						)
					})}
					{paying.length === 0 && <p className="admin-help px-3.5 py-3">Nothing pays on this day</p>}
				</section>
			</div>
		</>
	)
}
