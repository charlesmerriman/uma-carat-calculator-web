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
import { useCalculatorDataSafe } from "../../../services/CalculatorContext"
import { SiteAdminError, siteAdminFetch } from "../../../services/siteAdminFetchCalls"
import { publish, refreshPageBehind, siteAdminKeys, useImpact } from "../../../services/siteAdminQueries"
import { useNarrowScreen } from "../../../hooks/useNarrowScreen"
import type { AdminRecord, ImpactAnswer } from "../../../types/siteAdmin"
import { formatDate, formatMonthName } from "../../../utils/dateFormat"
import { OguriSpinner } from "../../OguriSpinner"
import PredictedBadge from "../../PredictedBadge"
import { SaveImpact } from "../form/SaveImpact"
import { ADMIN_BUTTON, ADMIN_PRIMARY } from "../form/adminStyles"
import {
	boardRange, fractionOf, layoutBoard, monthStart, ruleWords, shiftRange, signedDays, type BoardBar, type Server,
} from "./scheduleLayout"

const LANE = 30
const PREDICTED = "border border-dashed border-brand/60 bg-brand/10 text-brand"
const CONFIRMED = "border border-gray-600 bg-gray-700 text-gray-100"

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
							style={{ left: `${bar.left * 100}%`, width: `${bar.width * 100}%`, top: 2, height: 20 }}
							className={`@container absolute overflow-hidden rounded px-1.5 text-left text-[11px] leading-[18px] ${bar.predicted ? PREDICTED : CONFIRMED} ${chosen ? "ring-2 ring-admin" : ""}`}
						>
							{/* A bar with no room for a letter or two shows no name: a window ending on
							    the board's first day drew one stray letter, read as part of the next
							    window's label ("SMr. C.B."). The name stays in the label and the tooltip. */}
							<span className="hidden truncate @min-[1.5rem]:block">{bar.name}</span>
						</button>
						{ghostLeft !== null && ghostRight !== null && ghostRight > ghostLeft && (
							<div
								data-testid={`lands-${bar.resource}-${bar.id}`}
								title={`Would start ${formatDate(move?.after.start)}`}
								style={{ left: `${ghostLeft * 100}%`, width: `${(ghostRight - ghostLeft) * 100}%`, top: 24, height: 4 }}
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

	if (!calculator || calculator.isLoading) return <OguriSpinner />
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
				<h2 className="mr-auto text-lg font-semibold text-gray-100">Schedule</h2>
				<div role="group" aria-label="Server" className="flex overflow-hidden rounded-md border border-gray-600 text-sm">
					{(["global", "jp"] as const).map((value) => (
						<button key={value} type="button" aria-pressed={server === value} onClick={() => setServer(value)}
							className={`px-2.5 py-1 ${server === value ? "bg-admin/20 text-gray-100" : "text-gray-400 hover:text-gray-100"}`}>
							{value === "global" ? "Global" : "JP"}
						</button>
					))}
				</div>
				<button type="button" aria-label="Earlier" className={ADMIN_BUTTON} onClick={() => setAnchor(shiftRange(anchor, -1))}>
					<ChevronLeft className="h-4 w-4" />
				</button>
				<span className="text-sm text-gray-300">{formatMonthName(range.months[0].toISOString())} to {formatMonthName(range.months[2].toISOString())}</span>
				<button type="button" aria-label="Later" className={ADMIN_BUTTON} onClick={() => setAnchor(shiftRange(anchor, 1))}>
					<ChevronRight className="h-4 w-4" />
				</button>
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
								<h3 className="mb-1 text-sm font-semibold text-gray-300">{formatMonthName(month.toISOString())}</h3>
								<ul className="flex flex-col gap-1">
									{inMonth.map((bar) => (
										<li key={`${bar.resource}-${bar.id}`}>
											<button type="button" aria-pressed={picked?.resource === bar.resource && picked.id === bar.id} onClick={() => pick(bar)}
												className="flex w-full flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-gray-800 aria-pressed:bg-admin/15">
												<span className="text-gray-100">{bar.name}</span>
												<span className="text-xs text-gray-400">{formatDate(bar.start)} to {formatDate(bar.end)}</span>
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
				<div className="overflow-x-auto rounded-lg border border-gray-700 bg-gray-900 p-2">
					<div className="relative min-w-[48rem]">
						<div className="relative mb-1 h-5 text-xs text-gray-400">
							{range.months.map((month) => (
								<span key={month.getTime()} className="absolute border-l border-gray-700 pl-1" style={{ left: `${fractionOf(range, month) * 100}%` }}>
									{formatMonthName(month.toISOString())}
								</span>
							))}
						</div>
						{today >= 0 && today <= 1 && (
							<div aria-label="Today" className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-admin" style={{ left: `${today * 100}%` }} />
						)}
						<div aria-label="Banner windows">
							{layout.banners.map((lane, index) => (
								<Lane key={index} bars={lane} picked={picked} moves={moves} onPick={pick} range={range} />
							))}
						</div>
						<div aria-label="Champions Meetings and League of Heroes" className="mt-2 border-t border-gray-700 pt-2">
							{layout.races.map((lane, index) => (
								<Lane key={index} bars={lane} picked={picked} moves={moves} onPick={pick} range={range} />
							))}
						</div>
					</div>
				</div>
			)}

			{picked && (
				<section aria-label="Offset" className="sticky bottom-3 flex flex-col gap-2 rounded-xl border border-gray-700 bg-gray-800/95 px-4 py-3 shadow-lg">
					<div className="flex flex-wrap items-center gap-3">
						<span className="mr-auto font-medium text-gray-100">{picked.name}</span>
						{picked.predicted ? (
							<>
								<span className="text-sm text-gray-400">{picked.rule ? "Days" : "Offset (days)"}</span>
								<button type="button" aria-label="One day earlier" className={ADMIN_BUTTON} onClick={() => setOffset(offset - 1)}>
									<Minus className="h-4 w-4" />
								</button>
								<output aria-label={picked.rule ? "Days" : "Offset"} className="w-8 text-center text-gray-100">{offset}</output>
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
							<span className="text-sm text-gray-400">Confirmed dates: an offset here moves nothing</span>
						)}
					</div>
					{picked.rule && picked.predicted && (
						<p className="text-sm text-gray-300">
							{ruleWords({ ...picked.rule, days: offset })}
							{/* The worked-out number is for the saved rule, so it waits for a save. */}
							{!changed && (picked.rule.worked === null
								? <span className="text-amber-300">. This rule can't apply: that banner has no date, or doesn't start earlier.</span>
								: <span className="text-gray-400">. Worked out: {signedDays(picked.rule.worked)} days</span>)}
							{!changed && picked.rule.worked !== null && picked.rule.met === false && (
								<span className="text-amber-300">, but the dates don't match it (another rule on the same day moves this one).</span>
							)}
						</p>
					)}
					{changed && <SaveImpact resource={picked.resource} id={picked.id} body={body} />}
					{error && <p role="alert" className="text-sm text-red-300">{error}</p>}
				</section>
			)}
		</div>
	)
}
