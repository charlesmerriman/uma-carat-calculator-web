/**
 * The schedule board's layout (ScheduleBoard.tsx, notes/admin-mode-plan.md
 * PR 11), pure so it can be tested without a screen: which rows fall in the
 * three months shown, on which server's dates, and where each bar sits.
 *
 * FIRST-FIT LANES. Banner windows overlap (an uma window and a support window
 * run side by side), so each goes on the first lane whose last bar has ended
 * by its start, else on a new lane: the fewest lanes that never overlap,
 * filled top-down in start order. Champions Meetings and League of Heroes get
 * lanes of their own below, the same way.
 *
 * Positions are fractions of the range, from the instants themselves, so the
 * layout never depends on the viewer's time zone; only the month labels do,
 * and they are the viewer's months, as the Timeline's headings are.
 */

import type { TimelineEvent } from "../../../types/calculator"
import { isBannerTimeline } from "../../../types/calculator"

export type Server = "global" | "jp"

export interface BoardRange {
	start: Date
	end: Date
	/** The first day of each month shown, in the viewer's time. */
	months: Date[]
}

export interface BoardBar {
	/** The admin resource the row is ("bannertimeline", "championsmeeting", "leagueofheroes"). */
	resource: string
	id: number
	name: string
	/** The row's own art (a banner window's), or null. */
	image: string | null
	start: string
	end: string
	predicted: boolean
	/** This row's own schedule offset, in days. */
	offset: number
	/** Where the bar sits: fractions of the range, clipped to it. */
	left: number
	width: number
}

export interface BoardLayout {
	banners: BoardBar[][]
	races: BoardBar[][]
}

const MONTHS_SHOWN = 3

/** The first day of `date`'s month, local time. */
export function monthStart(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), 1)
}

/** Three months from the month of `anchor`. */
export function boardRange(anchor: Date): BoardRange {
	const first = monthStart(anchor)
	const months = Array.from({ length: MONTHS_SHOWN }, (_, index) => new Date(first.getFullYear(), first.getMonth() + index, 1))
	return { start: first, end: new Date(first.getFullYear(), first.getMonth() + MONTHS_SHOWN, 1), months }
}

/** `anchor` moved by whole ranges (-1 back, 1 on). */
export function shiftRange(anchor: Date, step: number): Date {
	return new Date(anchor.getFullYear(), anchor.getMonth() + step * MONTHS_SHOWN, 1)
}

/** Where `instant` falls in the range, as a fraction (may be outside 0..1). */
export function fractionOf(range: BoardRange, instant: string | Date): number {
	const at = typeof instant === "string" ? Date.parse(instant) : instant.getTime()
	return (at - range.start.getTime()) / (range.end.getTime() - range.start.getTime())
}

function resourceOf(event: TimelineEvent): string {
	if (isBannerTimeline(event)) return "bannertimeline"
	return event.event_type === "champions_meeting" ? "championsmeeting" : "leagueofheroes"
}

/** A row's dates on one server: Global's effective dates (predicted or not), or JP's own. */
function datesOn(event: TimelineEvent, server: Server): { start: string | null; end: string | null; predicted: boolean } {
	if (server === "jp") return { start: event.jp_start_date, end: event.jp_end_date, predicted: false }
	return { start: event.start_date, end: event.end_date, predicted: event.is_predicted }
}

function pack(bars: BoardBar[]): BoardBar[][] {
	const lanes: BoardBar[][] = []
	const ends: number[] = []
	for (const bar of [...bars].sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.id - b.id)) {
		const start = Date.parse(bar.start)
		const lane = ends.findIndex((end) => end <= start)
		if (lane === -1) {
			lanes.push([bar])
			ends.push(Date.parse(bar.end))
		} else {
			lanes[lane].push(bar)
			ends[lane] = Date.parse(bar.end)
		}
	}
	return lanes
}

/** The bars in the range, on one server's dates, packed into lanes. */
export function layoutBoard(events: readonly TimelineEvent[], server: Server, range: BoardRange): BoardLayout {
	const banners: BoardBar[] = []
	const races: BoardBar[] = []
	for (const event of events) {
		const { start, end, predicted } = datesOn(event, server)
		if (!start || !end) continue
		const left = fractionOf(range, start)
		const right = fractionOf(range, end)
		if (right <= 0 || left >= 1) continue
		const clipped = Math.max(0, left)
		const bar: BoardBar = {
			resource: resourceOf(event),
			id: event.id,
			name: event.name,
			image: event.image ?? null,
			start,
			end,
			predicted,
			offset: event.schedule_offset_days ?? 0,
			left: clipped,
			width: Math.max(Math.min(1, right) - clipped, 0.004),
		}
		;(isBannerTimeline(event) ? banners : races).push(bar)
	}
	return { banners: pack(banners), races: pack(races) }
}
