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
 * line shows its working under it ("24 days x 96.43 carats"), the engine's own
 * counts and rates, only when it adds up to the line (utils/incomeWorking.ts).
 */

import { formatDate } from "../../utils/dateFormat"
import type { IncomePart } from "../../utils/incomeProjection"
import { rawSum, type IncomeCurrency, type IncomeWorking } from "../../utils/incomeWorking"
import { openAdminEditor } from "./adminSelection"
import { useIncomeTrace } from "./traceStore"

const LABELS: Record<string, string> = {
	daily: "Daily carats",
	team_trials: "Team Trials",
	club_rank: "Club rank",
	login_and_gifts: "Login and gifts",
	misc_earnings: "Misc earnings",
	daily_carat_pack: "Daily carat pack",
	training_pass: "Training pass",
	shop_tickets: "Shop tickets",
	events: "Event rewards",
	throughout: "Carats paid throughout events",
	champions_meeting: "Champions Meetings, at your rank",
	league_of_heroes: "League of Heroes, at your rank",
	purchases: "Campaign purchases",
}

/** Where a ledger entry's record is opened. */
const ENTRY_RESOURCE: Record<string, string> = {
	event: "gameevent",
	champions_meeting: "championsmeeting",
	league_of_heroes: "leagueofheroes",
}

const round = (value: number) => Math.round(value).toLocaleString("en-US")

function amounts(part: Pick<IncomePart, "freeCarats" | "paidCarats" | "umaTickets" | "supportTickets" | "ssrShards">): string {
	const out: string[] = []
	if (part.freeCarats) out.push(`${round(part.freeCarats)} carats`)
	if (part.paidCarats) out.push(`${round(part.paidCarats)} paid carats`)
	if (part.umaTickets) out.push(`${round(part.umaTickets)} uma tickets`)
	if (part.supportTickets) out.push(`${round(part.supportTickets)} support tickets`)
	if (part.ssrShards) out.push(`${round(part.ssrShards)} SSR shards`)
	return out.join(", ")
}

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
	const terms = working.terms.filter((term) => term.count > 0 && term.each > 0)
	if (terms.length === 0) return null
	const sums = terms.map((term) => `${figure(term.count)} ${term.unit[term.count === 1 ? 0 : 1]} × ${figure(term.each)} ${PAYS[term.pays][term.each === 1 ? 0 : 1]}`)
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

export const TraceCard = ({ id }: { id: string | null }) => {
	const trace = useIncomeTrace()
	if (!trace || trace.id !== id) return <p className="text-sm text-(--admin-ink-3)">Pick a row on the Calculator to see where its income comes from.</p>
	const { breakdown } = trace
	const shown = breakdown.parts.filter((part) => amounts(part) !== "")
	const recordOf = (part: IncomePart): [string, number] | null => {
		if (part.key === "club_rank" && trace.clubRankId) return ["clubrank", trace.clubRankId]
		if (part.key === "team_trials" && trace.teamTrialsRankId) return ["teamtrialsrank", trace.teamTrialsRankId]
		return null
	}
	return (
		<div className="flex flex-col gap-3 text-sm">
			<p className="text-(--admin-ink-2)">
				Income up to {formatDate(trace.end)}, before any spending: <span className="text-(--admin-ink)">{amounts(breakdown.totals)}</span>
			</p>
			{(["recurring", "dated"] as const).map((kind) => (
				<section key={kind} aria-label={kind === "recurring" ? "Every day" : "On their dates"} className="flex flex-col gap-1.5">
					<h3 className="text-xs font-semibold text-(--admin-ink-3)">{kind === "recurring" ? "Every day" : "On their dates"}</h3>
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
										<ul className="flex flex-col gap-0.5 pl-3 text-xs">
											{part.entries.map((entry, index) => {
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
														<span className="text-(--admin-ink-3)">{amounts({ ...entry, paidCarats: 0 })}</span>
													</li>
												)
											})}
										</ul>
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
