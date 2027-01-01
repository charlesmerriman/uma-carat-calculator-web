import type { AdminTargetProps } from "../../hooks/useAdminTarget"
import { useRef, type ReactNode } from "react"
import { Clock3, type LucideIcon } from "lucide-react"
import { FOCUS_SCROLL_MARGIN } from "../../hooks/useFocusScroll"
import { CollapseRow } from "./CollapseRow"
import { useIsOpenedRow, useToggleRoom } from "./rowCollapseContext"
import { useMinute } from "../../hooks/useMinute"
import { useRollingFigure } from "../../motion/useRollingFigure"
import { TIMELINE_FOCUS_HIGHLIGHT, endsToday, getCountdownLabel, getCountdownState, timeLeft, type CountdownState, type TimelineFocusProps } from "./timelineShared"

/**
 * THE SHELL EVERY TIMELINE CARD SITS IN: banner windows, race events and
 * markers, alone or paired.
 *
 * Two boxes, and they are not styling choices; they are what lines the
 * panel edges up down the list:
 *
 *   - the outer wrapper carries the gutter (`tl-gutter`), the ref and the
 *     scroll margin. A deep link scrolls to IT, so anything attached above the panel (`before`:
 *     a campaign strip) is on screen too. It is `tl-anchor`: timeline.css
 *     (section 5) widens its scroll margin so the card lands BELOW the sticky
 *     control bar, and below its month heading when it has one.
 *   - the panel carries the padding, the `@container` the art's width is
 *     measured against, and the focus ring: it is the box a reader recognises
 *     as "the card", and the only one with the right rounding.
 *
 * `before` and `after` sit flush against the panel, outside it, so nothing in
 * them can make the art row inside grow. A card that has one squares off the
 * panel's corners on that side through `panelClassName`.
 *
 * Opened from a compact row, the wrapper keeps that row's margins
 * (`tl-mini-anchor`) and holds the arrow that folds it (CollapseRow).
 */
export function TimelineCard({
	focusRef,
	isFocused = false,
	panelClassName = "",
	before,
	after,
	children,
	adminTarget,
}: TimelineFocusProps & {
	/** Extra classes for the panel: squared corners, a tinted edge. */
	panelClassName?: string
	/** Flush above the panel (the campaign strip). */
	before?: ReactNode
	/** Flush beneath the panel (the story events). */
	after?: ReactNode
	children: ReactNode
	/** Admin view's mark for the record this card draws (hooks/useAdminTarget.ts): nothing while it is off. */
	adminTarget?: AdminTargetProps
}) {
	const margins = useIsOpenedRow() ? "tl-mini-anchor" : "my-3"
	return (
		<div ref={focusRef} className={`tl-anchor ${margins} w-full tl-gutter ${FOCUS_SCROLL_MARGIN}`}>
			<CollapseRow />
			{before}
			<div
				{...adminTarget}
				className={`tl-card card-panel @container w-full overflow-hidden p-2 sm:p-3 ${panelClassName} ${
					isFocused ? TIMELINE_FOCUS_HIGHLIGHT : ""
				}`}
			>
				{children}
			</div>
			{after}
		</div>
	)
}

/**
 * A card's header row: the icon square and the title block on the left, the
 * pills on the right. Stacked on a phone, one line from sm.
 *
 * The banner and race cards share it. The title block is the caller's
 * (`children`), because the two differ there on purpose: a race is an `h2` a
 * size larger than a banner's `h3`. A marker card has no header row at all;
 * its chip and name sit inline (EventMarkerCard).
 */
export function TimelineCardHeader({
	icon: Icon,
	children,
	actions,
}: {
	icon: LucideIcon
	/** The title block: the name, the dates, the Estimated badge. */
	children: ReactNode
	/** The pills on the right, in order. The countdown goes last. */
	actions: ReactNode
}) {
	const toggleRoom = useToggleRoom("head")
	return (
		<div {...toggleRoom} className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div className="flex min-w-0 items-center gap-3">
				<div className="tl-icon-box flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-600 bg-gray-700 text-brand">
					<Icon className="h-5 w-5" />
				</div>
				{children}
			</div>
			<div className="flex flex-wrap items-center gap-2">
				{actions}
			</div>
		</div>
	)
}

/**
 * "December 2026", before the first card of each month.
 *
 * 190 cards with nothing between them is a long way to scroll for one month,
 * and a month is how people look for a banner. A real element on every theme:
 * its box is `.tl-month` in timeline.css (the same on all of them), its
 * default paint is the utilities below, and a theme may repaint it through
 * the hooks. It sits INSIDE its row, above the card, so the list still has
 * exactly one child per row (the keys, the scroll tripwire and the deep-link
 * anchor all count on that).
 */
export function TimelineMonthHeading({ label }: { label: string }) {
	return (
		<h2 className="tl-month">
			<span className="tl-month-label bg-gray-700 text-gray-100">{label}</span>
			<span aria-hidden="true" className="tl-month-rule bg-gray-700" />
		</h2>
	)
}

/**
 * The countdown pill ("Ends in 7 Days"), last in a card's header. Where the
 * window stands (getCountdownState) is written as `data-state` for a theme to
 * colour; the default themes draw every state the same. `size="xs"` is the
 * compact row's.
 */
export function TimelineCountdown({ start, end, today, size = "md" }: {
	start: string
	end: string
	today: Date
	size?: "md" | "xs"
}) {
	const last = endsToday(start, end, today)
	if (last) return <LastDayCountdown end={last} size={size} />
	return (
		<CountdownPill state={getCountdownState(start, end, today)} size={size} clock={<Clock3 />}>
			{getCountdownLabel(start, end, today)}
		</CountdownPill>
	)
}

function CountdownPill({ state, size, clock, children }: { state: CountdownState | null; size: "md" | "xs"; clock: ReactNode; children: ReactNode }) {
	return (
		<div
			data-size={size}
			data-state={state ?? undefined}
			className={`tl-pill tl-countdown border-gray-600 bg-gray-700 font-semibold text-gray-100 [&>svg]:text-brand ${
				size === "xs" ? "inline-flex items-center gap-1 whitespace-nowrap [&>svg]:size-3" : "gap-2 [&>svg]:size-4"
			}`}
		>
			<span>{children}</span>
			{clock}
		</div>
	)
}

/**
 * The last day, to the minute: the digits that change roll (motion/roll.ts), and
 * the pill's own clock tells the time, its hand moving one mark on. The one kind
 * of pill that is drawn again every minute.
 */
function LastDayCountdown({ end, size }: { end: Date; size: "md" | "xs" }) {
	const minute = useMinute()
	const left = timeLeft(end, minute)
	const figure = useRef<HTMLSpanElement>(null)
	useRollingFigure(figure, minute)
	// Once it is over the clock stands at the end.
	const shown = new Date(Math.min(minute, end.getTime()))
	const minutes = shown.getHours() * 60 + shown.getMinutes()
	return (
		<CountdownPill
			state={left ? "closing" : "ended"}
			size={size}
			clock={
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="tl-clock">
					<circle cx={12} cy={12} r={10} />
					<path d="M12 12V8" style={{ rotate: `${minutes / 2}deg` }} />
					<path d="M12 12V5.5" style={{ rotate: `${minutes * 6}deg` }} />
				</svg>
			}
		>
			{left === null ? "Ended" : <>Ends in <span ref={figure} data-figure="end" className="tabular-nums">{left}{null}</span></>}
		</CountdownPill>
	)
}
