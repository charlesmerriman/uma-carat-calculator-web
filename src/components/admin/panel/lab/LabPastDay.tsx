/**
 * The Lab's time machine on screen (notes/data-lab-plan.md, PR 15): the day
 * picker in the Lab's nav, the row that says what a past day cannot vouch
 * for, and the Dates tool's "Moved since".
 *
 * A past day is the data at the END of that day in UTC, rebuilt by the API
 * from the change trail (services/labSnapshot.ts reads it; services/labDay.ts
 * holds which day). It is what the trail knows and never a backup, so the
 * gaps row is drawn on every tool while a day is on: imports, migrations and
 * fixes made on the server leave no record to undo.
 */

import { useState } from "react"
import { History, TriangleAlert, Undo2 } from "lucide-react"
import { newestLabDay, setLabDay, useLabDay } from "../../../../services/labDay"
import { useLabAsOf, type LabDates, type LabReplay } from "../../../../services/labSnapshot"
import { useSiteAdminSchema } from "../../../../services/siteAdminQueries"
import { formatDate, formatUtcDay } from "../../../../utils/dateFormat"
import { resourceIcon } from "../../adminIcons"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_FIELD, ADMIN_SMALL, adminCount, capitalize } from "../../form/adminStyles"
import { useOpenRecord } from "./openRecord"
import { gapLines, movedSince } from "./pastDay"

/** How many names an open gap line lists, and how many moved rows, before the count takes over. */
const LISTED = 40

/** "2026/12/2": a day picked as YYYY-MM-DD, written as the site writes a UTC day. */
function dayText(day: string): string {
	return formatUtcDay(new Date(`${day}T00:00:00Z`))
}

/**
 * The nav's control: pick a past day, or go back to now. The picker runs from
 * the first day the history can show to yesterday (UTC); with no history yet
 * it is not drawn.
 */
export const LabDayPicker = () => {
	const day = useLabDay()
	const earliest = useLabAsOf().data?.earliest_day ?? null
	const newest = newestLabDay()
	// Nothing recorded yet, or only today: no past day to pick.
	if (!day && (!earliest || earliest > newest)) return null
	return (
		<span className="lab-asof">
			{day && <span className="lab-asof__on">The end of {dayText(day)}, UTC</span>}
			<label className={day ? "lab-asof__pick" : "lab-asof__pick lab-asof__pick--idle"}>
				<History aria-hidden="true" />
				<span className="sr-only">Show a past day</span>
				<input
					type="date"
					className={ADMIN_FIELD}
					value={day ?? ""}
					min={earliest ?? undefined}
					max={newest}
					onChange={(event) => {
						const picked = event.target.value
						// The browser's own picker keeps to min and max; a typed date may not.
						setLabDay(picked && (!earliest || picked >= earliest) && picked <= newest ? picked : null)
					}}
				/>
			</label>
			{day && (
				<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} onClick={() => setLabDay(null)}>
					<Undo2 aria-hidden="true" />
					Back to now
				</button>
			)}
		</span>
	)
}

/** What the day on screen cannot vouch for. One row, opening to the records. */
export const PastDayGaps = ({ replay }: { replay: LabReplay }) => {
	const schema = useSiteAdminSchema()
	const nameOf = (resource: string) => capitalize(schema.data?.resources.find((item) => item.name === resource)?.label_plural ?? resource)
	const lines = gapLines(replay, nameOf)
	const [open, setOpen] = useState<string | null>(null)
	return (
		<section className={`${ADMIN_CARD} lab-card`} aria-label="About this day">
			<div className="lab-row lab-row--short">
				<span className="lab-row__fig lab-row__fig--count"><History aria-hidden="true" /></span>
				<div className="lab-row__main">
					<span className="lab-row__title">Read only. Rebuilt from the edit history</span>
					<span className="lab-row__sub">
						{replay.undone === 1 ? "1 recorded edit undone" : `${replay.undone} recorded edits undone`}. An import, a migration or a fix made on the server leaves no record to undo
					</span>
				</div>
			</div>
			{lines.map((line) => {
				const isOpen = open === line.key
				return (
					<div key={line.key} className="lab-row lab-row--short">
						<span className="lab-row__fig lab-row__fig--count lab-warn"><TriangleAlert aria-hidden="true" /></span>
						<div className="lab-row__main">
							<span className="lab-row__title lab-row__title--plain">{line.text}</span>
							{isOpen && line.names.slice(0, LISTED).map((name, index) => <span key={index} className="lab-row__sub">{name}</span>)}
							{isOpen && line.names.length > LISTED && <span className="lab-row__sub">and {line.names.length - LISTED} more</span>}
						</div>
						{line.names.length > 0 && (
							<button
								type="button"
								className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}
								aria-expanded={isOpen}
								aria-label={`${isOpen ? "Close" : "Show"}: ${line.text}`}
								onClick={() => setOpen(isOpen ? null : line.key)}
							>
								{isOpen ? "Close" : "Show"}
							</button>
						)}
					</div>
				)
			})}
		</section>
	)
}

const span = (when: { starts: string | null; ends: string | null } | null) =>
	(when?.starts ? `${formatDate(when.starts)}${when.ends ? ` to ${formatDate(when.ends)}` : ""}` : "–")

/** The dated rows whose dates differ between the day on screen and now. */
export const MovedSince = ({ then, now }: { then: LabDates; now: LabDates | undefined }) => {
	const openRecord = useOpenRecord()
	if (!now) return null
	const moves = movedSince(then.rows, now.rows)
	return (
		<section className={`${ADMIN_CARD} lab-card`} aria-label="Moved since">
			<div className="lab-card__head">
				Moved since
				<span className={adminCount(moves.length > 0 ? "warn" : undefined)}>{moves.length}</span>
			</div>
			{moves.length === 0 && <p className="admin-help px-3.5 py-3">Every date is where it was</p>}
			{moves.slice(0, LISTED).map((move) => {
				const Icon = resourceIcon(move.resource)
				return (
					<div key={`${move.resource}:${move.id}`} className="lab-row lab-row--short">
						<span className="lab-kind"><Icon aria-hidden="true" /></span>
						<div className="lab-row__main">
							<span className="lab-row__title">{move.label}</span>
							<span className="lab-row__sub">
								{move.kind === "added" && `Added since. Now ${span(move.now)}`}
								{move.kind === "removed" && `Removed since. Then ${span(move.then)}`}
								{move.kind === "moved" && `Then ${span(move.then)}. Now ${span(move.now)}`}
							</span>
						</div>
						{move.kind !== "removed" && (
							<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} aria-label={`Open ${move.label}`} onClick={() => openRecord(move.resource, move.id)}>
								Open
							</button>
						)}
					</div>
				)
			})}
			{moves.length > LISTED && <p className="admin-help px-3.5 py-2">and {moves.length - LISTED} more</p>}
		</section>
	)
}
