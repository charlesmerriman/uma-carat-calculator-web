/**
 * The schedule board (notes/admin-mode-plan.md, PR 11, extra b): banner
 * windows, Champions Meetings and League of Heroes on one calendar, three
 * months at a time, on Global's dates or JP's. Estimated dates wear the
 * Timeline's "Estimated" colour; today is marked.
 *
 * TRY AN OFFSET BEFORE SAVING IT. Pick a row, step its schedule offset, and
 * the impact route (PR 9) answers where every later row would land: drawn
 * on the board under each row that moves, and listed below, before anything
 * is saved. Save writes the one offset through the engine like any other
 * save. There is no dragging on purpose: a drag that silently writes an
 * offset moving a hundred rows is the mistake this screen exists to prevent.
 *
 * A BANNER PLACED AGAINST ANOTHER (a relative offset,
 * notes/relative-offsets-plan.md) shows its rule as a sentence and the offset
 * the API worked out for it, and the stepper steps the rule's days instead of
 * a plain offset: the save writes `offset_relative_days`, and the impact
 * preview answers the same way. Picking the reference stays in the editor.
 *
 * The rows are the calculator's own catalogue (the Timeline's dates, offsets
 * applied), so the board shows exactly what players see; after a save the
 * catalogue is fetched again and the board redraws. On a phone, the same
 * rows as a list by month.
 */

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight, Minus, Plus, Save } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { useCalculatorDataSafe } from "../../../services/CalculatorContext"
import { SiteAdminError, siteAdminFetch } from "../../../services/siteAdminFetchCalls"
import { publish, refreshPageBehind, siteAdminKeys, useImpact } from "../../../services/siteAdminQueries"
import { useNarrowScreen } from "../../../hooks/useNarrowScreen"
import type { AdminRecord, ImpactAnswer } from "../../../types/siteAdmin"
import { formatDate, formatMonthName } from "../../../utils/dateFormat"
import PredictedBadge from "../../PredictedBadge"
import { SaveImpact } from "../form/SaveImpact"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_ICON, ADMIN_PRIMARY } from "../form/adminStyles"
import {
	boardRange, fractionOf, layoutBoard, monthStart, ruleWords, shiftRange, signedDays, type BoardBar, type Server,
} from "./scheduleLayout"

/** A lane's height, and a bar's inside it: tall enough for a name over its dates (the first build's bars were 20px and cut most names). */
const LANE = 48
const BAR = 38
/** Confirmed is a solid key; predicted is striped with a dashed edge (admin.css). */
const PREDICTED = "admin-sched-bar admin-sched-bar--predicted"
const CONFIRMED = "admin-sched-bar"

type Picked = Pick<BoardBar, "resource" | "id" | "name" | "offset" | "predicted" | "rule">

/** The field the stepper writes: a rule's days, or the plain offset. */
const steppedField = (picked: Picked) => (picked.rule ? "offset_relative_days" : "schedule_offset_days")
/** The stepper's starting value for a row. */
const steppedValue = (bar: Pick<BoardBar, "offset" | "rule">) => (bar.rule ? bar.rule.days : bar.offset)

const barLabel = (bar: BoardBar) =>
	`${bar.name}, ${formatDate(bar.start)} to ${formatDate(bar.end)}${bar.predicted ? ", estimated" : ""}`

/** One lane of bars, with the impact's "would land here" strip under each row that moves. */
function Lane({ bars, picked, moves, onPick, range }: {
	bars: BoardBar[]
	picked: Picked | null
	moves: Map<string, ImpactAnswer["dates"][number]>
	onPick: (bar: BoardBar) => void
	range: ReturnType<typeof boardRange>
}) {
	return (
		<div className="relative" style={{ height: LANE }}>
			{bars.map((bar) => {
				const chosen = picked?.resource === bar.resource && picked.id === bar.id
				const move = moves.get(`${bar.resource}:${bar.id}`)
				const ghostLeft = move?.after.start ? Math.max(0, fractionOf(range, move.after.start)) : null
				const ghostRight = move?.after.end ? Math.min(1, fractionOf(range, move.after.end)) : null
				return (
					<div key={`${bar.resource}-${bar.id}`}>
						<button
							type="button"
							aria-label={barLabel(bar)}
							title={barLabel(bar)}
							aria-pressed={chosen}
							onClick={() => onPick(bar)}
							style={{ left: `calc(${bar.left * 100}% + 1px)`, width: `calc(${bar.width * 100}% - 3px)`, top: 2, height: BAR }}
							className={`@container ${bar.predicted ? PREDICTED : CONFIRMED}`}
						>
							{/* What a bar shows grows with its room. With none for a letter or two it
							    shows no name: a window ending on the board's first day drew one stray
							    letter, read as part of the next window's label ("SMr. C.B."). The name
							    stays in the label and the tooltip. Its art needs a wider bar still. */}
							{bar.image && <img src={bar.image} alt="" loading="lazy" className="hidden @min-[10rem]:block" />}
							<span className="hidden min-w-0 @min-[1.5rem]:block">
								<span className="block truncate">{bar.name}</span>
								<small className="hidden truncate @min-[6rem]:block">{formatDate(bar.start)} to {formatDate(bar.end)}</small>
							</span>
						</button>
						{ghostLeft !== null && ghostRight !== null && ghostRight > ghostLeft && (
							<div
								data-testid={`lands-${bar.resource}-${bar.id}`}
								title={`Would start ${formatDate(move?.after.start)}`}
								style={{ left: `${ghostLeft * 100}%`, width: `${(ghostRight - ghostLeft) * 100}%`, top: BAR + 4, height: 4 }}
								className="absolute rounded-full bg-admin"
							/>
						)}
					</div>
				)
			})}
		</div>
	)
}

export const ScheduleBoard = () => {
	const calculator = useCalculatorDataSafe()
	const narrow = useNarrowScreen()
	const queryClient = useQueryClient()
	const [server, setServer] = useState<Server>("global")
	// Now, read once when the board opens: today's line and the first months shown.
	const [now] = useState(() => new Date())
	const [anchor, setAnchor] = useState(() => monthStart(now))
	const [picked, setPicked] = useState<Picked | null>(null)
	const [offset, setOffset] = useState(0)
	const [saving, setSaving] = useState(false)
	const [error, setError] = useState("")
	const changed = picked !== null && offset !== steppedValue(picked)
	const body = changed && picked ? { fields: { [steppedField(picked)]: offset } } : null
	const impact = useImpact(picked?.resource ?? "", picked?.id ?? null, body)

	if (!calculator || calculator.isLoading) return <OguriLoading in="page">Loading the schedule</OguriLoading>
	const range = boardRange(anchor)
	const layout = layoutBoard(calculator.organizedTimelineData, server, range)
	const today = fractionOf(range, now)
	// Where each moving row would land; drawn on Global's dates only (an offset moves Global's).
	const moves = new Map((server === "global" && changed && impact.data ? impact.data.dates : []).map((row) => [`${row.resource}:${row.id}`, row]))

	const pick = (bar: BoardBar) => {
		setPicked({ resource: bar.resource, id: bar.id, name: bar.name, offset: bar.offset, predicted: bar.predicted, rule: bar.rule })
		setOffset(steppedValue(bar))
		setError("")
	}
	const save = async () => {
		if (!picked) return
		setSaving(true)
		setError("")
		try {
			// The board's rows carry no version: read the record first, as the Library's in-place cells do.
			const record = await queryClient.fetchQuery({
				queryKey: siteAdminKeys.record(picked.resource, picked.id),
				queryFn: () => siteAdminFetch<AdminRecord>(`${picked.resource}/${picked.id}`),
				staleTime: 0,
			})
			await publish(queryClient, { resource: picked.resource, id: picked.id, body: { version: record.version, fields: { [steppedField(picked)]: offset } } })
			refreshPageBehind(queryClient)
			// The board redraws from the refetched catalogue; until then the
			// panel keeps the saved value as the row's own.
			setPicked(picked.rule ? { ...picked, rule: { ...picked.rule, days: offset } } : { ...picked, offset })
		} catch (failure) {
			setError(failure instanceof SiteAdminError ? failure.message : "The save failed.")
		} finally {
			setSaving(false)
		}
	}

	const bars = [...layout.banners.flat(), ...layout.races.flat()]
	return (
		<div className="flex min-w-0 flex-col gap-3">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="sr-only">Schedule</h2>
				<div role="group" aria-label="Server" className="admin-seg">
					{(["global", "jp"] as const).map((value) => (
						<button key={value} type="button" aria-pressed={server === value} onClick={() => setServer(value)}>
							{value === "global" ? "Global" : "JP"}
						</button>
					))}
				</div>
				<button type="button" aria-label="Earlier" title="Earlier" className={`${ADMIN_BUTTON} ${ADMIN_ICON}`} onClick={() => setAnchor(shiftRange(anchor, -1))}>
					<ChevronLeft aria-hidden="true" />
				</button>
				<button type="button" className={ADMIN_BUTTON} onClick={() => setAnchor(monthStart(now))}>Today</button>
				<button type="button" aria-label="Later" title="Later" className={`${ADMIN_BUTTON} ${ADMIN_ICON}`} onClick={() => setAnchor(shiftRange(anchor, 1))}>
					<ChevronRight aria-hidden="true" />
				</button>
				<span className="mr-auto text-sm font-semibold text-(--admin-ink-2)">{formatMonthName(range.months[0].toISOString())} to {formatMonthName(range.months[2].toISOString())}</span>
				{/* The key: which bar is which, drawn with the bars' own classes. */}
				<span className="flex items-center gap-1.5 text-xs text-(--admin-ink-2)"><span className={`${CONFIRMED} admin-sched-key`} aria-hidden="true" />Confirmed</span>
				<span className="flex items-center gap-1.5 text-xs text-(--admin-ink-2)"><span className={`${PREDICTED} admin-sched-key`} aria-hidden="true" />Estimated</span>
			</div>

			{narrow ? (
				<div className="flex flex-col gap-3">
					{range.months.map((month, index) => {
						const next = range.months[index + 1] ?? range.end
						const inMonth = bars
							.filter((bar) => Date.parse(bar.start) >= month.getTime() && Date.parse(bar.start) < next.getTime())
							.sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
						return (
							<section key={month.getTime()} aria-label={formatMonthName(month.toISOString())}>
								<h3 className="mb-1 text-sm font-semibold text-(--admin-ink-2)">{formatMonthName(month.toISOString())}</h3>
								<ul className="flex flex-col gap-1">
									{inMonth.map((bar) => (
										<li key={`${bar.resource}-${bar.id}`}>
											<button type="button" aria-pressed={picked?.resource === bar.resource && picked.id === bar.id} onClick={() => pick(bar)}
												className="flex w-full flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-(--admin-face) aria-pressed:bg-(--admin-tint)">
												<span className="text-(--admin-ink)">{bar.name}</span>
												<span className="text-xs text-(--admin-ink-3)">{formatDate(bar.start)} to {formatDate(bar.end)}</span>
												{bar.predicted && <PredictedBadge />}
											</button>
										</li>
									))}
								</ul>
							</section>
						)
					})}
				</div>
			) : (
				<div className={`${ADMIN_CARD} overflow-x-auto p-3`}>
					<div className="relative min-w-[48rem]">
						<div className="relative mb-2 h-6 text-xs font-semibold text-(--admin-ink-2)">
							{range.months.map((month) => (
								<span key={month.getTime()} className="absolute top-0 bottom-0 flex items-center border-l border-(--admin-line-strong) pl-1.5" style={{ left: `${fractionOf(range, month) * 100}%` }}>
									{formatMonthName(month.toISOString())}
								</span>
							))}
						</div>
						{/* Each month's first day, down the whole board. */}
						{range.months.slice(1).map((month) => (
							<div key={month.getTime()} aria-hidden="true" className="pointer-events-none absolute top-6 bottom-0 w-px bg-(--admin-line)" style={{ left: `${fractionOf(range, month) * 100}%` }} />
						))}
						{today >= 0 && today <= 1 && (
							<div aria-label="Today" className="pointer-events-none absolute top-6 bottom-0 z-10 w-0.5" style={{ left: `${today * 100}%`, background: "var(--admin-bad)" }} />
						)}
						<h3 className="admin-heading admin-sched-heading pb-1">Banner Windows</h3>
						<div aria-label="Banner Windows">
							{layout.banners.map((lane, index) => (
								<Lane key={index} bars={lane} picked={picked} moves={moves} onPick={pick} range={range} />
							))}
						</div>
						<div className="mt-2 border-t border-(--admin-line) pt-2">
							<h3 className="admin-heading admin-sched-heading pb-1">Champions Meetings and League of Heroes</h3>
						</div>
						<div aria-label="Champions Meetings and League of Heroes">
							{layout.races.map((lane, index) => (
								<Lane key={index} bars={lane} picked={picked} moves={moves} onPick={pick} range={range} />
							))}
						</div>
					</div>
				</div>
			)}

			{picked && (
				<section aria-label="Offset" className="admin-savebar">
					<div className="flex flex-wrap items-center gap-3">
						<span className="mr-auto font-medium text-(--admin-ink)">{picked.name}</span>
						{picked.predicted ? (
							<>
								<span className="text-sm text-(--admin-ink-3)">{picked.rule ? "Days" : "Offset (days)"}</span>
								<button type="button" aria-label="One day earlier" className={ADMIN_BUTTON} onClick={() => setOffset(offset - 1)}>
									<Minus className="h-4 w-4" />
								</button>
								<output aria-label={picked.rule ? "Days" : "Offset"} className="w-8 text-center text-(--admin-ink)">{offset}</output>
								<button type="button" aria-label="One day later" className={ADMIN_BUTTON} onClick={() => setOffset(offset + 1)}>
									<Plus className="h-4 w-4" />
								</button>
								{changed && (
									<button type="button" className={ADMIN_BUTTON} onClick={() => setOffset(steppedValue(picked))}>
										Reset
									</button>
								)}
								<button type="button" className={ADMIN_PRIMARY} disabled={!changed || saving} onClick={() => void save()}>
									<Save className="h-4 w-4" aria-hidden="true" />
									{saving ? "Saving" : "Save"}
								</button>
							</>
						) : (
							<span className="text-sm text-(--admin-ink-3)">Confirmed dates: an offset here moves nothing</span>
						)}
					</div>
					{picked.rule && picked.predicted && (
						<p className="text-sm text-(--admin-ink-2)">
							{ruleWords({ ...picked.rule, days: offset })}
							{/* The worked-out number is for the saved rule, so it waits for a save. */}
							{!changed && (picked.rule.worked === null
								? <span className="text-(--admin-warn)">. This rule can't apply: that banner has no date, or doesn't start earlier.</span>
								: <span className="text-(--admin-ink-3)">. Worked out: {signedDays(picked.rule.worked)} days</span>)}
							{!changed && picked.rule.worked !== null && picked.rule.met === false && (
								<span className="text-(--admin-warn)">, but the dates don't match it (another rule on the same day moves this one).</span>
							)}
						</p>
					)}
					{changed && <SaveImpact resource={picked.resource} id={picked.id} body={body} />}
					{error && <p role="alert" className="text-sm text-(--admin-bad)">{error}</p>}
				</section>
			)}
		</div>
	)
}
