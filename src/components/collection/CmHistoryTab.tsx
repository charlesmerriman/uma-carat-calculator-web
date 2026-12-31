/**
 * The Collection's CM history tab (`?tab=history`): every event the player
 * logged in CM Runs, newest first, and each veteran's record across all of
 * them (notes/cm-runs-plan.md, section 3; the team's "have your account keep
 * track of previous CM results").
 *
 * Read only. The runs are written in CM Runs, and each event's line links
 * back there. The counting is CM Runs' own (utils/pvpRuns.ts: summarizeRuns,
 * bestTicketWins), so an event's numbers here match its CM Runs tab: days 1
 * to 4 make the win rate, and the Finals race counts on its own.
 */

import { useMemo, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { useCalculatorData } from "../../services/CalculatorContext"
import { usePvpRunHistory } from "../../services/pvpRunQueries"
import { useTrainedUmas } from "../../services/trainedUmaQueries"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { EmptyBox } from "../EmptyBox"
import { NotSureSquare } from "../pvp/NotSureSquare"
import { FramedUma } from "../FramedUma"
import { formatDate } from "../../utils/dateFormat"
import { raceEventsInOrder } from "../../utils/pvpGuide"
import { pvpEventHref, refForRaceEvent, splitEventName } from "../../utils/pvpEvent"
import {
	bestTicketWins,
	eventHistory,
	finalsDetail,
	formatRate,
	ordinal,
	RUN_RACES,
	ticketCounts,
	umaWins,
	veteranRecords,
	winsUnknown,
	type EventHistory,
	type VeteranRecord,
} from "../../utils/pvpRuns"
import { statsTitle, veteranText } from "../../utils/veteranGrade"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { TrainedUma } from "../../types/trainedUma"
import { hoverCardProps } from "../../utils/hoverCards"

export function CmHistoryTab() {
	const history = usePvpRunHistory(true)
	const veterans = useTrainedUmas(true).data
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	const { championsMeetingData, leagueOfHeroesData } = useCalculatorData()
	const events = useMemo(
		() => raceEventsInOrder(championsMeetingData ?? [], leagueOfHeroesData ?? []),
		[championsMeetingData, leagueOfHeroesData]
	)
	const rows = useMemo(() => eventHistory(history.data ?? [], events), [history.data, events])
	const records = useMemo(() => veteranRecords(history.data ?? []), [history.data])

	const oguri = useOguriLeaves("collection/history", history.data !== undefined && catalogue.status === "ready")

	if (history.isError || catalogue.status === "error") {
		return <Notice>Your CM History didn't load. Reload the page to try again.</Notice>
	}
	if (history.isPending || catalogue.status !== "ready") {
		return (
			<OguriLoading in="page" ref={oguri}>Loading your CM History…</OguriLoading>
		)
	}
	if (rows.length === 0) {
		return (
			<EmptyBox>
				Nothing logged yet. Log your races in the PvP page's{" "}
				<Link to="/app/pvp?view=runs" className="font-semibold text-brand hover:text-brand/75">
					CM Runs
				</Link>{" "}
				tab and every event adds up here.
			</EmptyBox>
		)
	}
	const { umasById } = catalogue
	return (
		<div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
			<section aria-labelledby="history-events" className="flex min-w-0 flex-col gap-3">
				<h2 id="history-events" className="section-heading">
					By Event
				</h2>
				<ol className="flex flex-col gap-3">
					{rows.map((row) => (
						<EventRow key={`${row.event.event_type}-${row.event.id}`} row={row} umasById={umasById} oshiIds={oshiIds} />
					))}
				</ol>
			</section>
			<section aria-labelledby="history-veterans" className="card-panel flex min-w-0 flex-col gap-3.5 p-4">
				<h2 id="history-veterans" className="section-heading">
					By Veteran, Every Event
				</h2>
				{records.length === 0 ? (
					<p className="text-[13px] text-gray-400">
						Pick a veteran for each runner in CM Runs, and who won each race, to see which of yours wins most.
					</p>
				) : (
					<ul className="flex flex-col gap-3.5">
						{records.map((record) => (
							<VeteranRow
								key={record.trained_uma}
								record={record}
								veteran={veterans?.find((each) => each.id === record.trained_uma)}
								uma={umasById.get(record.uma)}
								oshi={oshiIds.has(record.uma)}
							/>
						))}
					</ul>
				)}
			</section>
		</div>
	)
}

/**
 * One event: its name and dates, the win rate, each round's best ticket and
 * the Finals (a CM) or the best ticket and Top 96 (a LoH), and the umas that ran. Links to
 * the event's CM Runs tab.
 */
function EventRow({ row, umasById, oshiIds }: { row: EventHistory; umasById: Map<number, CatalogueUma>; oshiIds: ReadonlySet<number> }) {
	const { event, runs, total, umas, unnamed, final } = row
	const { kicker, title } = splitEventName(event)
	const isCm = event.event_type === "champions_meeting"
	const { used, skipped } = ticketCounts(runs)
	const runsHref = `${pvpEventHref(refForRaceEvent(event))}&view=runs`
	return (
		<li className="card-panel flex flex-col gap-3.5 p-4">
			<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
				<div className="min-w-0">
					{kicker && <p className="text-xs font-semibold text-gray-400">{kicker}</p>}
					<h3 className="card-heading">{title}</h3>
					<p className="text-xs text-gray-400">
						{formatDate(event.start_date)} to {formatDate(event.end_date)}
					</p>
				</div>
				<Link to={runsHref} className="shrink-0 text-sm font-semibold text-brand hover:text-brand/75">
					Open in {isCm ? "CM" : "LoH"} Runs
				</Link>
			</div>
			<div className="flex flex-wrap items-end gap-x-6 gap-y-3">
				<div className="flex items-end gap-3">
					<span className="font-display text-[40px] font-bold leading-[0.9] text-gray-50">{formatRate(total)}</span>
					<span className="flex flex-col gap-0.5 pb-0.5 text-[13px] text-gray-400">
						<span className="text-sm font-semibold text-gray-200">win rate</span>
						<span>{`${total.wins} of ${total.raced} races`}</span>
						<span>{`${used} ${used === 1 ? "ticket" : "tickets"} used${skipped ? `, ${skipped} skipped` : ""}`}</span>
					</span>
				</div>
				{!isCm && (
					// Its own line on a phone, like the CM's below: beside the win rate
					// a LoH placement (up to "1,000,000th") ran out of its box.
					<dl className="grid min-w-0 flex-1 basis-full grid-cols-2 gap-2 sm:max-w-xs sm:basis-auto">
						<Stat label="Best ticket" value={bestText(runs)} />
						<Stat label="Placement" value={final?.placement ? ordinal(final.placement) : "–"} detail={final?.placement ? undefined : "Not logged"} />
					</dl>
				)}
				{isCm && (
					<dl className="grid min-w-0 flex-1 basis-full grid-cols-3 gap-2 sm:max-w-md sm:basis-auto">
						<Stat label="Round 1 best" value={bestText(runs, 1)} />
						<Stat label="Round 2 best" value={bestText(runs, 2)} />
						<Stat
							label="Finals"
							value={final?.placement ? ordinal(final.placement) : "–"}
							detail={finalsDetail(final, "Not logged")}
						/>
					</dl>
				)}
			</div>
			{umas.length > 0 && (
				<ul className="flex flex-wrap gap-x-4 gap-y-2.5" aria-label="Umas that ran">
					{umas.map((tally) => {
						const uma = umasById.get(tally.uma)
						return (
							<li key={`${tally.uma}:${tally.trained_uma ?? ""}`} className="flex items-center gap-2">
								<FramedUma src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshiIds.has(tally.uma)} alt="" className="w-8 shrink-0" hover={hoverCardProps("uma", tally.uma)} />
								<span className="flex flex-col leading-tight">
									<span className="max-w-36 truncate text-[13px] font-semibold text-gray-100" title={uma?.name}>
										{uma?.name ?? "Unknown uma"}
									</span>
									<span className="text-xs text-gray-400">
										{winsUnknown(tally) ? umaWins(tally) : `${formatRate(tally)}, ${tally.wins} of ${tally.raced}`}
									</span>
								</span>
							</li>
						)
					})}
					{unnamed.wins > 0 && (
						<li className="flex items-center gap-2">
							<NotSureSquare className="size-8 rounded-[7px] border-gray-500" />
							<span className="flex flex-col leading-tight">
								<span className="text-[13px] font-semibold text-gray-100">Not sure who</span>
								<span className="text-xs text-gray-400">{`${formatRate(unnamed)}, ${unnamed.wins} of ${unnamed.raced}`}</span>
							</span>
						</li>
					)}
				</ul>
			)}
		</li>
	)
}

/** A veteran's record: her portrait, her name linked to her card, the rate. */
function VeteranRow({ record, veteran, uma, oshi }: { record: VeteranRecord; veteran: TrainedUma | undefined; uma: CatalogueUma | undefined; oshi: boolean }) {
	return (
		<li className="flex items-center gap-3">
			<FramedUma src={uma?.portrait ?? uma?.image ?? null} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshi} alt="" className="w-10 shrink-0" hover={hoverCardProps("uma", uma?.id)} />
			<div className="flex min-w-0 flex-1 flex-col gap-1.5">
				<div className="flex items-baseline justify-between gap-2">
					<span className="flex min-w-0 flex-col">
						<span className="truncate text-[13px] font-semibold text-gray-100" title={uma?.name}>
							{uma?.name ?? "Unknown uma"}
						</span>
						{veteran ? (
							<Link
								to={`/app/collection?veteran=${veteran.id}`}
								className="truncate text-xs font-bold text-brand hover:text-brand/75"
								title={statsTitle(veteran)}
							>
								{veteranText(veteran)}
							</Link>
						) : (
							<span className="truncate text-xs text-gray-500">(a deleted veteran)</span>
						)}
					</span>
					<span className="font-display text-base font-bold text-gray-50">{formatRate(record)}</span>
				</div>
				<span className="text-[11px] text-gray-400">
					{`${record.wins} of ${record.raced} races in ${record.events} ${record.events === 1 ? "event" : "events"}`}
				</span>
			</div>
		</li>
	)
}

/** "4 of 5", or an en dash when the round has nothing raced. */
function bestText(runs: EventHistory["runs"], round?: number): string {
	const best = bestTicketWins(runs, round)
	return best === null ? "–" : `${best} of ${RUN_RACES}`
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
	return (
		<div className="num-tile px-2.5">
			<dt className="num-label">{label}</dt>
			<dd className="num-value">{value}</dd>
			{detail && <dd className="text-xs text-gray-400">{detail}</dd>}
		</div>
	)
}

function Notice({ children }: { children: ReactNode }) {
	return (
		<p className="rounded-xl border border-edge bg-gray-800/60 p-4 text-sm text-gray-300">{children}</p>
	)
}
