/**
 * The app's single user-facing date formatter.
 *
 * Output is `YYYY/M/D` (e.g. "2026/7/5") — no zero padding and no locale
 * dependence, so every user sees the same string. Every date the UI renders
 * goes through here, which means the format only ever has to change in one
 * place. Before this existed the same logic was copy-pasted into BannerRow,
 * StagedBannerRow, UncapCrystalsPanel and the changelog helper, and the four
 * copies had already drifted apart (two locales and two timezone bases).
 */

/**
 * Parse a date string from the API into a Date.
 *
 * Two different shapes arrive from DRF and they must be parsed differently:
 *
 * - **Date-only** — `"2026-07-16"`, e.g. `ChangelogEntry.date` (a DateField).
 *   Handing these to `new Date()` parses them as UTC midnight, which renders as
 *   the *previous* calendar day in any negative-offset timezone. We split the
 *   parts by hand and build a local-midnight Date instead.
 * - **Full instants** — `"2025-06-26T22:00:00Z"`, every banner/event date
 *   (DateTimeFields). These carry a real time and offset, so `new Date()` is
 *   both correct and necessary.
 *
 * Returns null when the string is neither.
 */
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

export function parseApiDate(dateStr: string): Date | null {
	if (typeof dateStr !== "string") return null

	const dateOnly = DATE_ONLY.exec(dateStr.trim())
	if (dateOnly) {
		const [, year, month, day] = dateOnly
		return new Date(Number(year), Number(month) - 1, Number(day))
	}

	const parsed = new Date(dateStr)
	return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * Format an API date string as `YYYY/M/D`.
 *
 * Unparseable input is returned unchanged rather than rendering "Invalid Date"
 * or an empty cell — a visibly odd string is easier to trace back to bad data
 * than a blank one. Null/undefined render as an empty string.
 */
export function formatDate(dateStr: string | null | undefined): string {
	if (dateStr == null) return ""

	const date = parseApiDate(dateStr)
	if (!date) return dateStr

	return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
}

/**
 * An API date as `YYYY-MM-DD` (with `withTime`, `YYYY-MM-DD HH:MM` on a
 * 24-hour clock): the form Google Sheets reads as a date in every locale.
 * Only for text written OUT to a spreadsheet (the Lab's Copy for Sheets and
 * CSV download, the team 2026-12-04); the screen keeps `formatDate`. Same day
 * and zone as `formatDate`, so a paste names the day the grid showed.
 */
export function formatSheetsDate(dateStr: string | null | undefined, withTime = false): string {
	if (dateStr == null) return ""
	const date = parseApiDate(dateStr)
	if (!date) return dateStr
	const pad = (value: number) => String(value).padStart(2, "0")
	const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
	return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}` : day
}

/*
 * Times of day: the one place the site follows the VIEWER'S conventions
 * instead of a fixed format (owner, 2026-10-28). Their time zone, like
 * formatDate's dates, and their locale's clock: "3:00 PM" in the US, "15:00"
 * in Germany or Japan. A fixed 24-hour clock would read wrong to half the
 * players, and a time exists to be acted on at a glance.
 *
 * A formatter is built per call, not kept: one built once would hold the
 * zone it was built in, which a test (or a laptop crossing a border) can
 * change, and the Timeline reveals ten cards at a time, so the cost is small.
 * Nothing here reads the clock, but the output depends on where the code runs,
 * so like formatDate it belongs behind the /app loading gate, never in
 * prerendered text.
 */

/**
 * Format an API instant as the viewer's clock time, e.g. "3:00 PM" or "15:00".
 *
 * Seconds are dropped, never rounded: a banner ending at 21:59:59 UTC reads
 * "2:59 PM" in Los Angeles, which is how the game itself writes an end time.
 * A date-only string has no time and gives "", as does anything unparseable.
 */
export function formatTime(dateStr: string | null | undefined): string {
	if (dateStr == null || DATE_ONLY.test(dateStr.trim())) return ""
	const date = parseApiDate(dateStr)
	if (!date) return ""
	return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date)
}

/**
 * The viewer's time zone as a name that holds across a clock change: "PT",
 * "Japan Time", "United Kingdom Time".
 *
 * Generic on purpose. A line of times is labelled ONCE, and an event can
 * straddle a daylight-saving switch (CM 21 crosses the US one): "PDT" would
 * then be wrong for its last times, while "PT" is right for all of them.
 * `dateStr` picks the instant the name is read at; any of the times shown will
 * do. "" when it can't be read.
 */
export function localZoneName(dateStr: string | null | undefined): string {
	if (dateStr == null) return ""
	const date = parseApiDate(dateStr)
	if (!date) return ""
	return (
		new Intl.DateTimeFormat(undefined, { timeZoneName: "shortGeneric" })
			.formatToParts(date)
			.find((part) => part.type === "timeZoneName")?.value ?? ""
	)
}

const MONTH_NAMES = [
	"January", "February", "March", "April", "May", "June",
	"July", "August", "September", "October", "November", "December",
]

/**
 * A month and its year in words: "December 2026". For a HEADING that groups
 * dated things (the Timeline's month headings), where `2026/12` would read as
 * a fragment of a date.
 *
 * In the viewer's own zone, like `formatDate`, so a card is always under the
 * month its own printed date falls in. English month names, the site's
 * language, and no locale dependence: every user sees the same words.
 * Unparseable or missing input is an empty string (no heading).
 */
export function formatMonthName(dateStr: string | null | undefined): string {
	if (dateStr == null) return ""
	const date = parseApiDate(dateStr)
	if (!date) return ""
	return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`
}

/**
 * A quarter in words, for a HEADING over a run of dated things that months
 * would cut too thin (the Encyclopedia lists sorted by release date):
 * `{ label: "Q3 2025", months: "Jul to Sep", year: 2025 }`. In the viewer's
 * own zone like `formatDate`, so a tile always sits under the quarter its own
 * printed date falls in. Null for unparseable or missing input.
 */
export function formatQuarterName(dateStr: string | null | undefined): { label: string; months: string; year: number } | null {
	if (dateStr == null) return null
	const date = parseApiDate(dateStr)
	if (!date) return null
	const first = Math.floor(date.getMonth() / 3) * 3
	const short = (month: number) => MONTH_NAMES[month].slice(0, 3)
	return {
		label: `Q${first / 3 + 1} ${date.getFullYear()}`,
		months: `${short(first)} to ${short(first + 2)}`,
		year: date.getFullYear(),
	}
}

/**
 * Format a UTC month as `YYYY/M`, the month-only sibling of `formatDate`.
 *
 * For chart axes, whose ticks are UTC month starts produced by the projection
 * (utils/utcDates). Read in UTC on purpose: a tick at 2026-11-01T00:00Z is
 * November everywhere, where a local reading would call it October west of
 * Greenwich.
 */
export function formatMonth(date: Date): string {
	return `${date.getUTCFullYear()}/${date.getUTCMonth() + 1}`
}

/**
 * Format a UTC calendar day as `YYYY/M/D`, the day-level sibling of
 * `formatMonth`.
 *
 * For instants that ARE a UTC day rather than a moment in one: the forecast
 * chart's daily points (the end of a UTC day, holding everything it pays).
 * `formatDate` would read the end of 2029-11-02 as Nov 3 anywhere east of
 * Greenwich. A real event or banner instant still goes through `formatDate`.
 */
export function formatUtcDay(date: Date): string {
	return `${date.getUTCFullYear()}/${date.getUTCMonth() + 1}/${date.getUTCDate()}`
}

/**
 * A record's `jp_start_date` or `jp_end_date` as the JP calendar day it stands
 * for, `YYYY-MM-DD`: the same day for every viewer.
 *
 * These columns hold a DAY, not a moment. The day is the UTC date of the stored
 * value, whichever hour it carries: a banner's 2021-03-02 is stored as
 * 2021-03-02T22:00:00Z and its last day as ...T21:59:59Z (the backend's
 * `jp_day_instant`), and the early Champions Meetings are at 00:00:00Z. So
 * neither `formatDate` nor a conversion to Japan's own time can read them: at
 * 22:00 UTC it is already the 3rd in Tokyo.
 *
 * Zero-padded with dashes, unlike `formatDate`: the way the team's sheet writes
 * these days, and set apart from the Global dates they are shown beside.
 * Admin mode only (components/admin/JpDatesLine.tsx).
 */
export function formatJpDay(dateStr: string | null | undefined): string {
	if (dateStr == null) return ""
	// A date-only string is already the day; parseApiDate would make it a LOCAL
	// midnight, which UTC reads as the day before east of Greenwich.
	const dateOnly = dateStr.trim()
	if (DATE_ONLY.test(dateOnly)) return dateOnly
	return parseApiDate(dateStr)?.toISOString().slice(0, 10) ?? dateStr
}
