/**
 * "What this save changes" (notes/admin-mode-plan.md, PR 9, extras f and v),
 * under the editor while it holds unsaved edits: the windows and events whose
 * dates would move, the Discord bot's posts that would move, the rows a
 * removal takes with it, and the server's fixed notes. The server works it
 * out in memory and writes nothing (POST .../impact, site_admin/impact.py).
 *
 * Asked once the edits settle (SETTLE_MS without a change), and only shown
 * for the edits as they are now: the query is keyed by the edits, so an
 * answer to an older draft never appears under a newer one.
 *
 * Dates read in the viewer's own time, as the Timeline behind the card does
 * (formatDate); the form's inputs above are UTC, so the zone is named once.
 */

import { useEffect, useState } from "react"
import { useImpact } from "../../../services/siteAdminQueries"
import type { ImpactAnswer, ImpactDates, SaveBody } from "../../../types/siteAdmin"
import { formatDate, formatTime, localZoneName } from "../../../utils/dateFormat"

const SETTLE_MS = 500
/** Rows shown per list; one offset can move every later row on three calendars. */
const SHOWN = 8

const MILESTONES: Record<string, string> = {
	tomorrow: "tomorrow",
	live: "live now",
	registration_opens: "registration opens",
	round_one: "round one",
	finals_registration_closing: "finals registration closing",
	finals: "finals",
}

const at = (iso: string) => `${formatDate(iso)} ${formatTime(iso)}`

/** Two instants as dates, or with their times when they fall on the same day. */
function pair(before: string | null, after: string | null): [string, string] {
	if (before && after && formatDate(before) === formatDate(after)) return [at(before), at(after)]
	return [before ? formatDate(before) : "no date", after ? formatDate(after) : "no date"]
}

/** One row's move, by what actually differs: its start, else its end, and a status flip. */
function moveText(before: ImpactDates, after: ImpactDates): string {
	const parts: string[] = []
	if (before.start !== after.start) {
		const [from, to] = pair(before.start, after.start)
		parts.push(`starts ${from} → ${to}`)
	} else if (before.end !== after.end) {
		const [from, to] = pair(before.end, after.end)
		parts.push(`ends ${from} → ${to}`)
	}
	if (before.predicted !== after.predicted) parts.push(after.predicted ? "now predicted" : "now confirmed")
	return parts.join(", ")
}

function botText(moment: ImpactAnswer["bot"][number]): string {
	const what = `"${MILESTONES[moment.milestone] ?? moment.milestone}" for ${moment.name}`
	if (moment.claimed && moment.before) return `Already announced ${what} (${at(moment.before)}): the bot won't post it again.`
	if (moment.before && moment.after) return `The bot's ${what} post moves from ${at(moment.before)} to ${at(moment.after)}.`
	if (moment.after) return `The bot will post ${what} on ${at(moment.after)}.`
	if (moment.before) return `The bot's ${what} post on ${at(moment.before)} no longer happens.`
	return ""
}

function More({ total }: { total: number }) {
	return total > SHOWN ? <li className="text-gray-500">and {total - SHOWN} more</li> : null
}

interface SaveImpactProps {
	resource: string
	id: number
	/** The save body the edits would send, or null while there are none. */
	body: SaveBody | null
}

export const SaveImpact = ({ resource, id, body }: SaveImpactProps) => {
	const key = body ? JSON.stringify({ fields: body.fields ?? {}, inlines: body.inlines ?? {} }) : ""
	const [settled, setSettled] = useState("")
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(key), SETTLE_MS)
		return () => window.clearTimeout(timer)
	}, [key])
	// Asked only for the edits as they stand: while typing, nothing is shown.
	const impact = useImpact(resource, id, key && settled === key ? (JSON.parse(settled) as SaveBody) : null)

	const answer = impact.data
	if (!key || settled !== key || !answer) return null
	const { dates, bot, removes, notes } = answer
	if (dates.length === 0 && bot.length === 0 && !removes && notes.length === 0) return null
	const zone = localZoneName(dates[0]?.after.start ?? bot[0]?.after ?? bot[0]?.before ?? null)

	return (
		<section aria-label="What this save changes" className="flex max-h-48 flex-col gap-2 overflow-y-auto text-xs text-gray-300">
			{dates.length > 0 && (
				<div>
					<h3 className="font-semibold text-gray-100">
						{dates.length === 1 ? "1 window or event moves" : `${dates.length} windows and events move`}
					</h3>
					<ul className="flex flex-col gap-0.5">
						{dates.slice(0, SHOWN).map((row) => (
							<li key={`${row.resource}-${row.id}`}>
								{row.label}: {moveText(row.before, row.after)}
							</li>
						))}
						<More total={dates.length} />
					</ul>
				</div>
			)}
			{bot.length > 0 && (
				<div>
					<h3 className="font-semibold text-gray-100">The Discord bot</h3>
					<ul className="flex flex-col gap-0.5">
						{bot.slice(0, SHOWN).map((moment) => <li key={moment.key}>{botText(moment)}</li>)}
						<More total={bot.length} />
					</ul>
				</div>
			)}
			{removes && (
				<div>
					<h3 className="font-semibold text-gray-100">Also removed</h3>
					<ul className="flex flex-col gap-0.5">
						{removes.counts.map((count) => <li key={count.label}>{count.count} {count.label}</li>)}
					</ul>
					{removes.players > 0 && <p>Planned by {removes.players} player{removes.players === 1 ? "" : "s"}.</p>}
				</div>
			)}
			{notes.map((note) => <p key={note}>{note}</p>)}
			{zone && (dates.length > 0 || bot.length > 0) && <p className="text-gray-500">Times in {zone}</p>}
		</section>
	)
}
