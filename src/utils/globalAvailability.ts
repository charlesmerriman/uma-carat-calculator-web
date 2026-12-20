/**
 * Where an uma outfit or a support card stands on Global TODAY, for the lists
 * that plan ahead. Daptrius (board "TT UI changes needed", 2026-12-18): the
 * Team Trials uma list showed every uma "with no filters for Global only, or
 * characters that are releasing in the next ~6 months", and the default
 * should leave JP-only umas out. One rule for every list with that filter:
 * the Team Trials uma picker, its support card picker and Train next.
 *
 *   global  out on Global now
 *   soon    not out yet, and its first Global date is within
 *           COMING_SOON_MONTHS of now
 *   jp      not out, and no Global date that close (one further off, or none)
 *
 * THE DATE is the one utils/cardRelease.ts reads (`cardReleases`): the start
 * of its first Global banner, or of the story event that gives it. Those
 * dates may be predicted from JP's calendar, the site's best answer and the
 * one the Timeline shows.
 *
 * IN ORDER, first match wins:
 *   1. `on_global` true: out. That is the API's rule (global_release.py: a
 *      confirmed Global banner has started, or the game's own date has
 *      passed). It wins over a future date, so a launch-roster outfit that
 *      reruns on a later banner never reads as coming.
 *   2. a date on or before the window's end: soon. A date already past with
 *      `on_global` false is a predicted banner that has not come yet, so it
 *      is still "soon", never "out". With `on_global` unknown (an API older
 *      than the field, a hand-built test row), a past date reads as out, the
 *      way releaseStatus reads it.
 *   3. a date past the window: jp.
 *   4. no date: jp when `on_global` is false, out when it is unknown (the
 *      same reading as releaseStatus). Nothing is guessed.
 *
 * This is about TODAY, so it is not the PvP event check (`releaseStatus`),
 * which asks whether a card is out by an event's last day.
 *
 * Pure: the clock is a parameter. Components read it through
 * hooks/useGlobalAvailability.ts; a pure caller passes its own `now`.
 */

import { formatDate } from "./dateFormat"

/** How far ahead "coming soon" reaches, in calendar months (Daptrius's "next ~6 months"). */
export const COMING_SOON_MONTHS = 6

export type GlobalAvailability = "global" | "soon" | "jp"

/**
 * @param firstGlobal the first Global date in ms (`cardReleases(...).umas` or
 *   `.supports`), undefined when it has none
 * @param onGlobal the catalogue's `on_global`, undefined from an older API
 * @param now the clock in ms
 */
export function globalAvailability(
	firstGlobal: number | undefined,
	onGlobal: boolean | undefined,
	now: number,
	months: number = COMING_SOON_MONTHS
): GlobalAvailability {
	if (onGlobal === true) return "global"
	if (firstGlobal === undefined) return onGlobal === false ? "jp" : "global"
	if (onGlobal === undefined && firstGlobal <= now) return "global"
	// Calendar months, in UTC like every banner date: 6 months from 31 Aug is 3 Mar
	// (Date rolls the missing 31 Feb over), near enough for "about six months".
	const end = new Date(now)
	end.setUTCMonth(end.getUTCMonth() + months)
	return firstGlobal <= end.getTime() ? "soon" : "jp"
}

/** A list's Global filter: each choice holds the one before it. */
export type GlobalFilter = "global" | "soon" | "all"

/** Daptrius: the default leaves JP-only out and keeps what is coming soon. */
export const DEFAULT_GLOBAL_FILTER: GlobalFilter = "soon"

/** The choices as a list shows them, narrowest first. */
export const GLOBAL_FILTER_OPTIONS: { value: GlobalFilter; label: string }[] = [
	{ value: "global", label: "Global only" },
	{ value: "soon", label: `Global and next ${COMING_SOON_MONTHS} months` },
	{ value: "all", label: "All" },
]

/** Does an entry with this standing pass the filter? */
export function passesGlobalFilter(filter: GlobalFilter, availability: GlobalAvailability): boolean {
	if (filter === "all") return true
	if (filter === "soon") return availability !== "jp"
	return availability === "global"
}

/**
 * The tag a list puts on an entry not out on Global, the same words on the
 * uma list, the card picker and Train next: when it is due ("Out <date>", its first
 * Global banner, maybe predicted), "Not on global yet" for a predicted date
 * already past (a guess is not a release: global_release.py), and "JP only"
 * with no date at all. Null for one out now.
 */
export function availabilityTag(availability: GlobalAvailability, firstGlobal: number | undefined, now: number): string | null {
	if (availability === "global") return null
	if (firstGlobal === undefined) return "JP only"
	return firstGlobal > now ? `Out ${formatDate(new Date(firstGlobal).toISOString())}` : "Not on global yet"
}
