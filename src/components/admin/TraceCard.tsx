/**
 * The trace of a planner row's income (notes/admin-mode-plan.md, PR 16), in
 * the editor card: what the figure is made of, from the engine's own sum
 * (utils/incomeProjection.ts incomeBreakdownTo), never a second calculation.
 *
 * Two kinds of line, because the engine has two kinds of part: RECURRING
 * parts, worked out by formula over the days up to the row's end (daily
 * carats, Team Trials, club rank and the rest), and DATED parts read from
 * the ledger, each listed by its entries (an event's rewards, a race paid at
 * the account's rank, carats paid throughout, a campaign purchase). A line
 * opens the record that set it where there is one: a rank row, an event, a
 * Champions Meeting or a League of Heroes. The constants behind the formulas
 * are behind the code (release 3), so they are named, not opened. A recurring
 * Event rewards open by kind of event first, as in the players' own card
 * (carat-calculator/RowBreakdown.tsx): a year of them is about 190 lines. A recurring
 * line shows its working under it ("24 days x 96.43 carats"), the engine's own
 * counts and rates, only when it adds up to the line (utils/incomeWorking.ts).
 */

import { useId, useState } from "react"
import { ChevronDown } from "lucide-react"
import { formatDate, formatUtcDay } from "../../utils/dateFormat"
import type { IncomeEntry, IncomePart } from "../../utils/incomeProjection"
import { rawSum, type IncomeCurrency, type IncomeWorking } from "../../utils/incomeWorking"
import { openAdminEditor } from "./adminSelection"
import { byEventKind, INCOME_LABELS as LABELS, type EventKindGroup, type EventKindNames } from "../../utils/incomeLabels"
import { adminCount } from "./form/adminStyles"
import { ENTRY_RESOURCE, incomeAmounts as amounts } from "./incomeLines"
import { useIncomeTrace, type IncomeTrace } from "./traceStore"

// The record behind an entry and "what it pays" are incomeLines.ts's, shared
// with the Lab's Ledger.
const round = (value: number) => Math.round(value).toLocaleString("en-US")

const PAYS: Record<IncomeCurrency, [string, string]> = {
	freeCarats: ["carat", "carats"],
	paidCarats: ["paid carat", "paid carats"],
	umaTickets: ["uma ticket", "uma tickets"],
	supportTickets: ["support ticket", "support tickets"],
	ssrShards: ["SSR shard", "SSR shards"],
}

/** Up to two decimals: the daily rate is 96.43, a count is whole. */
const figure = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 })

/**
 * A recurring part's working (utils/incomeWorking.ts): "24 days x 96.43
 * carats = 2,314.29, rounded up to 2,320". Terms that pay nothing are left out.
 */
const Working = ({ working, part }: { working: IncomeWorking; part: IncomePart }) => {
	const terms = working.terms.filter((term) => term.count > 0 && term.each !== 0)
	if (terms.length === 0) return null
	const sums = terms.map((term) => `${figure(term.count)} ${term.unit[term.count === 1 ? 0 : 1]} × ${figure(term.each)} ${PAYS[term.pays][Math.abs(term.each) === 1 ? 0 : 1]}`)
	const raw = rawSum(working, "freeCarats")
	return (
		<div className="flex flex-col pl-3 text-xs text-(--admin-ink-3)">
			<span>
				{sums.join(" + ")}
				{working.roundedUpToTen && raw !== part.freeCarats && ` = ${figure(raw)}, rounded up to ${round(part.freeCarats)}`}
			</span>
			{working.note && <span>{working.note}</span>}
		</div>
	)
}

/** The monthly tiles' own figures, as the tiles show them. SR shards are theirs alone: the engine's parts don't carry them. */
const MonthlyFigures = ({ monthly }: { monthly: NonNullable<IncomeTrace["monthly"]> }) => (
	<p className="text-(--admin-ink)">
		{[
			`${round(monthly.carats)} carats`,
			`${round(monthly.umaTickets)} uma tickets`,
			`${round(monthly.supportTickets)} support tickets`,
			`${round(monthly.ssrShards)} SSR shards`,
			`${round(monthly.srShards)} SR shards`,
		].join(", ")} a month
	</p>
)

/** Dated income line by line, each opening the record that set it where there is one. */
const Entries = ({ entries, id }: { entries: readonly IncomeEntry[]; id?: string }) => (
	<ul id={id} className="flex flex-col gap-0.5 pl-3 text-xs">
		{entries.map((entry, index) => {
			const resource = ENTRY_RESOURCE[entry.kind]
			return (
				<li key={`${entry.kind}-${entry.sourceId}-${index}`} className="flex flex-wrap gap-x-2">
					<span className="text-(--admin-ink-3)">{formatDate(entry.at.toISOString())}</span>
					{resource && entry.sourceId !== null ? (
						<button type="button" className="text-(--admin-ink) hover:text-admin hover:underline" onClick={() => openAdminEditor(resource, String(entry.sourceId))}>
							{entry.name}
						</button>
					) : (
						<span className="text-(--admin-ink)">{entry.name}</span>
					)}
					<span className="text-(--admin-ink-3)">{amounts(entry)}</span>
				</li>
			)
		})}
	</ul>
)

const PAID_FIELDS = ["freeCarats", "paidCarats", "umaTickets", "supportTickets", "ssrShards"] as const
type Paid = Record<(typeof PAID_FIELDS)[number], number>

/** One kind of event, which opens to its events. */
const KindLine = ({ group, paid }: { group: EventKindGroup<IncomeEntry>; paid: Paid }) => {
	const [open, setOpen] = useState(false)
	const entriesId = useId()
	return (
		<li className="flex flex-col gap-0.5">
			<button type="button" aria-expanded={open} aria-controls={entriesId} className="flex flex-wrap items-center gap-x-2 text-left hover:text-admin" onClick={() => setOpen((was) => !was)}>
				<span className="font-medium text-(--admin-ink)">{group.name}</span>
				<span className={adminCount()}>{group.entries.length}</span>
				<ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
				<span className="text-(--admin-ink-2)">{amounts(paid)}</span>
			</button>
			{open && <Entries id={entriesId} entries={group.entries} />}
		</li>
	)
}

/** Event rewards by kind, the most free carats first, the kinds adding up to the part. */
const Kinds = ({ entries, names }: { entries: readonly IncomeEntry[]; names: EventKindNames | undefined }) => {
	const groups = byEventKind(entries, names)
		.map((group) => ({
			group,
			paid: Object.fromEntries(PAID_FIELDS.map((field) => [field, group.entries.reduce((sum, entry) => sum + entry[field], 0)])) as Paid,
		}))
		.sort((a, b) => b.paid.freeCarats - a.paid.freeCarats)
	return (
		<ul className="flex flex-col gap-1 pl-3 text-xs">
			{groups.map(({ group, paid }) => <KindLine key={group.key} group={group} paid={paid} />)}
		</ul>
	)
}

export const TraceCard = ({ id }: { id: string | null }) => {
	const trace = useIncomeTrace()
	if (!trace || trace.id !== id) return <p className="text-sm text-(--admin-ink-3)">Pick a row on the Calculator to see where its income comes from.</p>
	const { breakdown, monthly } = trace
	// The monthly window ends on a UTC midnight: read locally it would name the day before, west of Greenwich.
	const end = trace.utcDay ? formatUtcDay(new Date(trace.end)) : formatDate(trace.end)
	if (monthly && !monthly.agrees) {
		return (
			<div className="flex flex-col gap-3 text-sm">
				<MonthlyFigures monthly={monthly} />
				<p role="alert" className="admin-error">
					The tiles add their income up themselves, and the engine's breakdown to {end} comes to something else ({amounts(breakdown.totals)} over {monthly.months} months), so the parts are not listed.
				</p>
			</div>
		)
	}
	const shown = breakdown.parts.filter((part) => amounts(part) !== "")
	const recordOf = (part: IncomePart): [string, number] | null => {
		if (part.key === "club_rank" && trace.clubRankId) return ["clubrank", trace.clubRankId]
		if (part.key === "team_trials" && trace.teamTrialsRankId) return ["teamtrialsrank", trace.teamTrialsRankId]
		return null
	}
	return (
		<div className="flex flex-col gap-3 text-sm">
			{monthly && <MonthlyFigures monthly={monthly} />}
			<p className="text-(--admin-ink-2)">
				Income up to {end}, before any spending{monthly ? " and with no campaign purchases" : ""}: <span className="text-(--admin-ink)">{amounts(breakdown.totals)}</span>
				{monthly && `. The tiles are this over ${monthly.months} months.`}
			</p>
			{/* A kind with nothing in it (no dated income before this end) gets no heading. */}
			{(["recurring", "dated"] as const).filter((kind) => shown.some((part) => part.kind === kind)).map((kind) => (
				<section key={kind} aria-label={kind === "recurring" ? "Every Day" : "On Their Dates"} className="flex flex-col gap-1.5">
					<h3 className="text-xs font-semibold text-(--admin-ink-3)">{kind === "recurring" ? "Every Day" : "On Their Dates"}</h3>
					<ul className="flex flex-col gap-1.5">
						{shown.filter((part) => part.kind === kind).map((part) => {
							const record = recordOf(part)
							return (
								<li key={part.key} className="flex flex-col gap-0.5">
									<div className="flex flex-wrap items-baseline gap-x-2">
										{record ? (
											<button type="button" className="font-medium text-(--admin-ink) hover:text-admin hover:underline" onClick={() => openAdminEditor(record[0], String(record[1]))}>
												{LABELS[part.key] ?? part.key}
											</button>
										) : (
											<span className="font-medium text-(--admin-ink)">{LABELS[part.key] ?? part.key}</span>
										)}
										<span className="text-(--admin-ink-2)">{amounts(part)}</span>
									</div>
									{part.working && <Working working={part.working} part={part} />}
									{part.entries && part.entries.length > 0 && (
										part.key === "events"
											? <Kinds entries={part.entries} names={trace.eventKinds} />
											: <Entries entries={part.entries} />
									)}
								</li>
							)
						})}
					</ul>
				</section>
			))}
		</div>
	)
}
