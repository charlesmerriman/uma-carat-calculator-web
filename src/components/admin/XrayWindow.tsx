/**
 * The X-ray window (notes/data-lab-plan.md, PR 7): what a click in Admin view
 * opens while the bar's X-ray switch is on. The editor's own side window
 * (EditorCard.tsx draws the frame and passes its header buttons), holding what
 * the record is made of. It reads and never edits:
 *
 *   Why this date   the working behind its start, step by step: the Lab's own
 *                   steps (DateSteps), from the same answer (`useLabDates`).
 *                   Only a dated record has it: a banner window, a Champions
 *                   Meeting, a League of Heroes.
 *   Record          every stored field as the API sends it, what the admin
 *                   works out beside them, and what hangs off the record
 *   History         the record's changes, each with its Undo (ChangeList)
 *
 * A planner row's income ("Made of") is the trace card, which EditorCard
 * already opens for a row's figures with or without X-ray.
 *
 * "Edit" swaps the window for the ordinary editor (`openAdminEditor`). A name
 * inside a step is another dated record: picking it X-rays that one.
 *
 * THE DATE WORKING IS THE LAB'S ROUTE, behind the Lab's gate. An account that
 * may edit a record but not open the Lab gets a 404 there, drawn as a
 * sentence; the other tabs still work.
 */

import { useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ChevronDown, ChevronUp, Copy, FlaskConical, Pencil } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import { useLabDates } from "../../services/labSnapshot"
import { SiteAdminError } from "../../services/siteAdminFetchCalls"
import { useRecord, useSiteAdminSchema } from "../../services/siteAdminQueries"
import type { AdminRecord, DisplayValue, WireValue } from "../../types/siteAdmin"
import { formatDate, formatTime, localZoneName } from "../../utils/dateFormat"
import { DateSteps } from "./DateSteps"
import { ADMIN_LAB_PATH } from "./adminRoutes"
import { closeAdminEditor, openAdminEditor, openAdminXray, type AdminSelection } from "./adminSelection"
import { adminNeighbour, stepAdminTarget } from "./adminTargets"
import { ADMIN_BUTTON, ADMIN_ICON, ADMIN_SMALL, adminChip, capitalize } from "./form/adminStyles"
import { ChangeList } from "./panel/ChangeList"
import { dateKey, dateSteps } from "./panel/lab/datesModel"
import { STEP_FORMAT } from "./stepFormat"

/** The records the site works a date out for: the rows `GET /site-admin/lab/dates` answers. */
const DATED: ReadonlySet<string> = new Set(["bannertimeline", "championsmeeting", "leagueofheroes"])

/** UmaTL's English, wherever it is stored (the API's `lab.TRANSLATED_PREFIX`). */
const TRANSLATED_PREFIX = "translated_"

type Tab = "date" | "record" | "history"

const WhyThisDate = ({ resource, id }: { resource: string; id: string }) => {
	// Read again on every open: no Lab page is mounted here to notice a change (useLabDates).
	const dates = useLabDates({ alwaysFresh: true })
	if (dates.isPending) return <OguriLoading in="panel">Loading the dates</OguriLoading>
	if (dates.isError) {
		const hidden = dates.error instanceof SiteAdminError && dates.error.status === 404
		return <p role="alert" className="admin-error text-sm">{hidden ? "The date working is part of the Lab, which this account can't open." : dates.error.message}</p>
	}
	const row = dates.data.rows.find((item) => item.resource === resource && String(item.id) === id)
	if (!row) return <p className="text-sm text-(--admin-ink-2)">The site works out no date for this record.</p>
	return (
		<>
			<div className="flex flex-wrap items-center gap-2">
				<span className={adminChip(row.starts === null ? undefined : row.predicted ? "warn" : "ok")}>
					{row.starts === null ? "No date" : row.predicted ? "Predicted" : "Confirmed"}
				</span>
				{row.ends !== null && <span className="text-sm text-(--admin-ink-2)">Ends {STEP_FORMAT.day(row.ends)}</span>}
				<span className="flex-1" />
				{/* The Lab opens on this row, where "Show them" lists what its offset moves. */}
				<Link to={`${ADMIN_LAB_PATH}/dates?row=${dateKey(row)}`} className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} onClick={() => closeAdminEditor()}>
					<FlaskConical aria-hidden="true" />
					Open in the Lab
				</Link>
			</div>
			{/* The steps bring their own side padding for the Lab's card; here the window's body already has it. */}
			<div className="-mx-3.5">
				<DateSteps steps={dateSteps(row, STEP_FORMAT)} follow={(next, nextId) => openAdminXray(next, String(nextId))} />
			</div>
		</>
	)
}

/** A stored value as text. A date and time also reads on the viewer's clock, the stored instant kept beside it. */
function stored(record: AdminRecord, name: string): string {
	const value: WireValue | undefined = record.values[name]
	if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) return "–"
	const field = record.fields[name]
	if (field?.type === "datetime" && typeof value === "string") return `${formatDate(value)} ${formatTime(value)} ${localZoneName(value)}`.trim()
	if (field?.type === "date" && typeof value === "string") return formatDate(value)
	if (field?.type === "one" && (typeof value === "number" || typeof value === "string")) {
		const label = record.refs[name]?.[String(value)]?.label
		return label ? `${label} (#${value})` : `#${value}`
	}
	if (field?.type === "choice") {
		const label = field.choices?.find(([choice]) => choice === value)?.[1]
		if (label) return label
	}
	if (typeof value === "boolean") return value ? "Yes" : "No"
	return typeof value === "string" ? value : JSON.stringify(value)
}

function shown(value: DisplayValue): string {
	if (value === null || value === "") return "–"
	if (typeof value === "object") return value.image
	if (typeof value === "boolean") return value ? "Yes" : "No"
	return String(value)
}

const Lines = ({ title, lines }: { title: string; lines: Array<[string, string, string?]> }) => (
	<section aria-label={title} className="flex flex-col gap-1">
		<h3 className="text-xs font-semibold text-(--admin-ink-3)">{title}</h3>
		<dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1 text-sm">
			{lines.map(([label, value, raw]) => (
				<div key={label} className="contents">
					<dt className="text-(--admin-ink-2)">{label}</dt>
					<dd className="min-w-0 break-words text-(--admin-ink)" title={raw}>{value}</dd>
				</div>
			))}
		</dl>
	</section>
)

const RecordFacts = ({ record }: { record: AdminRecord }) => {
	const [copied, setCopied] = useState(false)
	// The form's own order first (its sections), then any field no section lists.
	const ordered = [...new Set([...record.layout.flatMap((section) => section.fields), ...Object.keys(record.fields)])]
		.filter((name) => name in record.values)
	const fields = ordered.map((name): [string, string, string?] => {
		const raw = record.values[name]
		// The stored instant under the pointer: what a script or the Sheet would see.
		return [record.fields[name]?.label ?? name, stored(record, name), record.fields[name]?.type === "datetime" && typeof raw === "string" ? raw : undefined]
	})
	const worked = Object.entries(record.display)
		.filter(([name, value]) => !(name in record.values) && !(value !== null && typeof value === "object"))
		.map(([name, value]): [string, string] => [record.fields[name]?.label ?? capitalize(name.replace(/_/g, " ")), shown(value)])
	const hanging = record.inlines.map((inline): [string, string] => [capitalize(inline.label), String(record.rows[inline.prefix]?.length ?? 0)])
	const copy = async () => {
		try {
			// This JSON is what gets pasted into an AI tool, and UmaTL's text must
			// never reach one (backend-models.md): its columns are left out by the
			// snapshot's own rule, the `translated_` prefix (site_admin/lab.py).
			const values = Object.fromEntries(Object.entries(record.values).filter(([name]) => !name.startsWith(TRANSLATED_PREFIX)))
			await navigator.clipboard.writeText(JSON.stringify({ resource: record.resource, id: record.id, label: record.label, values }, null, 2))
			setCopied(true)
		} catch {
			// No clipboard here (an insecure page, a refusal): the button stays as it was.
		}
	}
	return (
		<>
			<div className="flex items-center gap-2">
				<span className="text-sm text-(--admin-ink-2)">#{record.id}</span>
				<span className="flex-1" />
				<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} onClick={() => void copy()}>
					<Copy aria-hidden="true" />
					{copied ? "Copied" : "Copy as JSON"}
				</button>
			</div>
			<Lines title="Stored" lines={fields} />
			{worked.length > 0 && <Lines title="Worked Out" lines={worked} />}
			{hanging.length > 0 && <Lines title="Hangs Off It" lines={hanging} />}
		</>
	)
}

interface Props {
	selection: Extract<AdminSelection, { kind: "record" }> & { id: string }
	/** The window's own header buttons (move it across, close), drawn by EditorCard. */
	controls: ReactNode
}

export const XrayWindow = ({ selection, controls }: Props) => {
	const { resource, id } = selection
	const record = useRecord(resource, id)
	const schema = useSiteAdminSchema()
	const meta = schema.data?.resources.find((item) => item.name === resource)
	const dated = DATED.has(resource)
	const [tab, setTab] = useState<Tab>(dated ? "date" : "record")
	const changes = record.data?.changes ?? []
	const tabs: Array<{ id: Tab; label: string; count?: number }> = [
		...(dated ? [{ id: "date" as const, label: "Why This Date" }] : []),
		{ id: "record", label: "Record" },
		{ id: "history", label: "History", count: changes.length || undefined },
	]
	// Previous and Next: only for a record picked on the page (a step's link has no place there).
	const steps = selection.rect !== null
	return (
		<>
			<div className="admin-editor__head">
				<div className="min-w-0 flex-1">
					<div className="admin-heading">X-ray · {capitalize(meta?.label ?? resource)}</div>
					<div className="admin-editor__title">{record.data?.label ?? `#${id}`}</div>
				</div>
				{steps && (
					<>
						<button type="button" aria-label="Previous" title="Previous (K)" disabled={!adminNeighbour(-1)} onClick={() => stepAdminTarget(-1)} className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`}>
							<ChevronUp aria-hidden="true" />
						</button>
						<button type="button" aria-label="Next" title="Next (J)" disabled={!adminNeighbour(1)} onClick={() => stepAdminTarget(1)} className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`}>
							<ChevronDown aria-hidden="true" />
						</button>
					</>
				)}
				<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} title="Open the record's editor" onClick={() => openAdminEditor(resource, id)}>
					<Pencil aria-hidden="true" />
					Edit
				</button>
				{controls}
			</div>
			<div role="tablist" aria-label="What this record is made of" className="admin-tabs">
				{tabs.map((item) => (
					<button key={item.id} type="button" role="tab" id={`admin-xray-tab-${item.id}`} aria-selected={tab === item.id} className="admin-tab" onClick={() => setTab(item.id)}>
						{item.label}
						{item.count !== undefined && <span className="text-(--admin-ink-3)">{item.count}</span>}
					</button>
				))}
			</div>
			<div role="tabpanel" aria-labelledby={`admin-xray-tab-${tab}`} className="admin-editor__body">
				{tab === "date" ? (
					<WhyThisDate resource={resource} id={id} />
				) : record.isPending ? (
					<OguriLoading in="panel">Loading the record</OguriLoading>
				) : record.isError ? (
					<p role="alert" className="admin-error text-sm">{record.error.message}</p>
				) : tab === "record" ? (
					<RecordFacts record={record.data} />
				) : changes.length > 0 ? (
					<ChangeList changes={changes} />
				) : (
					<p className="text-sm text-(--admin-ink-2)">No changes on record</p>
				)}
			</div>
		</>
	)
}
