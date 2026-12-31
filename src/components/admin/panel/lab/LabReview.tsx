/**
 * The Lab's Review (notes/data-lab-plan.md, PR 9, Design 3 "Review is the one
 * door"): every change staged in the Lab, checked by the server WITHOUT
 * saving, then published from here and nowhere else.
 *
 * - The check is one `POST /site-admin/lab/dry-run` of the staged records: the
 *   admin form's own verdict on each, the dates and bot posts that would
 *   move, the warnings. It runs when the screen opens and again whenever the
 *   staged set changes (a Drop here; nothing else can change it while this
 *   screen is up). Never per keystroke.
 * - PUBLISH SENDS EXACTLY WHAT WAS CHECKED: the same writes, each update
 *   carrying the version its check answered. It is offered only while the
 *   staged set is the checked one, every write passed, and no staged record
 *   also waits in the changes tray.
 * - The server caps a set (its `cap`, read from its answers, never written
 *   here). A bigger one goes in parts: this screen checks and publishes the
 *   first `cap` records, and the rest wait for the next part.
 * - A set that ADDS records (a script's `add`) goes in one piece: a later part
 *   could not point at a record an earlier part made. Over the cap, it is
 *   not checked or published until some of it is dropped.
 * - A record someone changed between the check and the publish refuses the
 *   whole part (409): nothing is saved, and the check runs again.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowRight, Check, Pencil, RefreshCw, TriangleAlert, Upload, X } from "lucide-react"
import { toast } from "sonner"
import { OguriLoading } from "../../../OguriLoading"
import { useTray } from "../../../../services/adminTray"
import {
	dropLabRecords, labRecordKey, oldestAsOf, recordsOf, useLabChanges, writesOf,
	type LabCheckedWrite, type LabDryRun, type LabRecordChange, type LabWrite,
} from "../../../../services/labChanges"
import type { LabDateRow, LabSnapshot, LabValue } from "../../../../services/labSnapshot"
import { SiteAdminError } from "../../../../services/siteAdminFetchCalls"
import { checkLab, publishLab, useSiteAdminSchema } from "../../../../services/siteAdminQueries"
import { formatDate } from "../../../../utils/dateFormat"
import { resourceIcon } from "../../adminIcons"
import { ADMIN_LAB_PATH } from "../../adminRoutes"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_DANGER, ADMIN_FIELD, ADMIN_PRIMARY, ADMIN_SMALL, adminChip, adminCount, capitalize } from "../../form/adminStyles"
import { runChecks, type CheckData, type CheckItem, type CheckResult } from "./checks"
import { useOpenRecord } from "./openRecord"
import { withStaged } from "./reviewModel"
import { cellText, columnsOf, type LabelLookup, type SheetColumn } from "./sheetModel"

interface Props {
	snapshot: LabSnapshot
	/** The calendar as it is, for the checks' "before". */
	dates: readonly LabDateRow[] | undefined
	/** The checks on the data as it is. */
	checks: readonly CheckResult[] | undefined
	format: CheckData["format"]
}

interface Checked {
	/** The writes this answer is about, as sent. */
	signature: string
	records: LabRecordChange[]
	answer: LabDryRun
}

/** How many moved dates are listed before "Show all": one offset can move every window after it. */
const MOVES_SHOWN = 8

const signatureOf = (writes: readonly LabWrite[]) => JSON.stringify(writes)
const itemKey = (key: string, item: CheckItem) => `${key}|${item.resource}|${item.id}|${item.note}`

export const LabReview = ({ snapshot, dates, checks, format }: Props) => {
	const queryClient = useQueryClient()
	const schema = useSiteAdminSchema()
	const openRecord = useOpenRecord()
	const edits = useLabChanges()
	const tray = useTray()
	const all = useMemo(() => recordsOf(edits), [edits])
	// The server's cap, once an answer or a refusal has said it.
	const [cap, setCap] = useState<number | null>(null)
	const adds = all.some((record) => record.id < 0)
	const tooBig = cap !== null && all.length > cap && adds
	const part = useMemo(() => (cap !== null && all.length > cap && !adds ? all.slice(0, cap) : all), [all, cap, adds])
	const writes = useMemo(() => writesOf(part), [part])
	const signature = signatureOf(writes)

	const [checked, setChecked] = useState<Checked | null>(null)
	const [checking, setChecking] = useState(false)
	const [publishing, setPublishing] = useState(false)
	const [message, setMessage] = useState("")
	const [note, setNote] = useState("")
	const [again, setAgain] = useState(0)
	const [allMoves, setAllMoves] = useState(false)
	const latest = useRef(0)

	useEffect(() => {
		if (part.length === 0 || tooBig) {
			latest.current += 1
			// eslint-disable-next-line react-hooks/set-state-in-effect -- cleared together with the check it cancels
			setChecked(null)
			setChecking(false)
			return
		}
		const run = ++latest.current
		const stop = new AbortController()
		setChecking(true)
		checkLab(writes, oldestAsOf(part.flatMap((record) => record.cells)), stop.signal)
			.then((answer) => {
				if (run !== latest.current) return
				setCap(answer.cap)
				setChecked({ signature, records: part, answer })
				setChecking(false)
			})
			.catch((failure: unknown) => {
				if (run !== latest.current || stop.signal.aborted) return
				const body = failure instanceof SiteAdminError ? failure.body : null
				// Over the cap: the refusal names it, and the next pass checks the first part.
				if (body?.code === "cap" && typeof body.cap === "number") {
					setCap(body.cap)
					return
				}
				setChecked(null)
				setChecking(false)
				setMessage(failure instanceof SiteAdminError ? failure.message : "The check didn't finish. Try it again.")
			})
		return () => stop.abort()
		// `signature` stands for `writes` and `part`: the same records and values are the same check.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [signature, again, tooBig])

	const nameOf = useCallback((resource: string) => {
		const found = schema.data?.resources.find((item) => item.name === resource)?.label
			?? snapshot.tables.find((table) => table.resource === resource)?.label
		return capitalize(found ?? resource)
	}, [schema.data, snapshot])

	// A cell is written as the Sheet writes it: by its column, with a linked row's name.
	const labels = useMemo<LabelLookup>(() => {
		const names = new Map<string, Map<number, string>>()
		for (const table of snapshot.tables) names.set(table.resource, new Map(table.rows.map((row) => [row.id, row.label])))
		return (name, id) => names.get(name)?.get(id)
	}, [snapshot])
	const columns = useMemo(() => {
		const found = new Map<string, SheetColumn>()
		for (const table of snapshot.tables) for (const column of columnsOf(table)) if (!column.worked) found.set(`${table.resource}.${column.name}`, column)
		return found
	}, [snapshot])
	const say = (resource: string, field: string, value: LabValue, ref = false) => {
		// A link to a record this set adds: that record's name.
		if (ref) return all.find((record) => record.id === value)?.label ?? "A new record"
		const column = columns.get(`${resource}.${field}`)
		const text = column ? cellText(value, column, labels) : value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value)
		return text === "" ? "–" : text
	}

	const current = checked !== null && checked.signature === signature
	const answer = current ? checked.answer : null
	const inTray = part.filter((record) => tray.some((edit) => edit.resource === record.resource && edit.id === record.id))

	// The checks on the data with these changes laid over it, against the checks on the data as it is.
	const findings = useMemo(() => {
		if (!answer || !checks || !dates) return null
		const after = runChecks({
			snapshot: withStaged(snapshot, part.flatMap((record) => record.cells)),
			dates: answer.dates.rows ?? dates,
			format,
		})
		const before = new Set(checks.flatMap((result) => result.items.map((item) => itemKey(result.key, item))))
		const now = new Set(after.flatMap((result) => result.items.map((item) => itemKey(result.key, item))))
		return {
			added: after.flatMap((result) => result.items.filter((item) => !before.has(itemKey(result.key, item))).map((item) => ({ title: result.title, item }))),
			cleared: checks.flatMap((result) => result.items.filter((item) => !now.has(itemKey(result.key, item))).map((item) => ({ title: result.title, item }))),
		}
	}, [answer, checks, dates, snapshot, part, format])

	if (all.length === 0) {
		return (
			<section className={`${ADMIN_CARD} lab-card`} aria-label="Review">
				<div className="lab-row lab-row--short">
					<div className="lab-row__main"><span className="lab-row__title lab-row__title--plain">No changes waiting</span></div>
					<Link to={`${ADMIN_LAB_PATH}/sheet`} className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}>
						Open the Sheet
						<ArrowRight aria-hidden="true" />
					</Link>
				</div>
			</section>
		)
	}

	const failed = answer?.writes.filter((write) => !write.ok && !write.deferred) ?? []
	const canPublish = answer !== null && answer.ok && inTray.length === 0 && !checking && !publishing
	const cells = part.reduce((sum, record) => sum + record.cells.length, 0)

	const publish = async () => {
		if (!answer || !canPublish) return
		setPublishing(true)
		setMessage("")
		// Exactly what was checked, each update with the version its check answered.
		const sent = writes.map((write, index) => {
			const version = answer.writes[index]?.version
			return write.op === "update" && version ? { ...write, body: { ...write.body, version } } : write
		})
		try {
			await publishLab(queryClient, sent, note.trim() || "sheet")
			dropLabRecords(part)
			setNote("")
			toast.success(part.length === 1 ? "Published 1 record" : `Published ${part.length} records`)
		} catch (failure) {
			if (failure instanceof SiteAdminError && failure.status === 409) {
				setMessage("Nothing was published: a record changed after this check. It has been checked again.")
				setAgain((count) => count + 1)
			} else {
				setMessage(failure instanceof SiteAdminError ? failure.message : "Publishing failed. Nothing was saved.")
				setAgain((count) => count + 1)
			}
		} finally {
			setPublishing(false)
		}
	}

	const entryOf = (index: number): LabCheckedWrite | undefined => answer?.writes[index]
	const fieldLabel = (record: LabRecordChange, field: string) => record.cells.find((cell) => cell.field === field)?.fieldLabel ?? field

	return (
		<>
			<div className="lab-head">
				<span className="lab-title">Review</span>
				<span className={adminCount()}>{all.length}</span>
				{checking && <span className="admin-help">Checking</span>}
				{answer && !checking && (answer.ok
					? <span className={adminChip("ok")}><Check aria-hidden="true" />Every change passes</span>
					: <span className={adminChip("warn")}><TriangleAlert aria-hidden="true" />{failed.length} can't be saved</span>)}
				<span className="lab-spacer" />
				<button type="button" className={ADMIN_BUTTON} disabled={checking || publishing} onClick={() => setAgain((count) => count + 1)}>
					<RefreshCw aria-hidden="true" />
					Check again
				</button>
				<button type="button" className={ADMIN_DANGER} disabled={publishing} onClick={() => { if (window.confirm(`Drop ${all.length === 1 ? "this change" : `all ${all.length} changed records`}?`)) dropLabRecords(all) }}>
					<X aria-hidden="true" />
					Drop all
				</button>
			</div>

			{message && <p role="alert" className="admin-error text-sm">{message}</p>}
			{tooBig && (
				<p role="alert" className="admin-error text-sm">
					This set adds records, so it is saved in one piece, and a set holds {cap} records at most. Drop some of its {all.length} first.
				</p>
			)}
			{part.length < all.length && (
				<p className="admin-help" role="status">
					A set holds {cap} records at most. This is the first {part.length} of {all.length}; the rest are next.
				</p>
			)}
			{inTray.length > 0 && (
				<p role="alert" className="admin-error text-sm">
					{inTray.map((record) => record.label).join(", ")} {inTray.length === 1 ? "also has" : "also have"} an edit in the changes tray. Publish or drop one of the two first.
				</p>
			)}
			{answer?.warnings.some((warning) => warning.kind === "peak") && (
				<p className="admin-help lab-warn" role="status">
					<TriangleAlert aria-hidden="true" className="inline size-4" /> {answer.warnings.find((warning) => warning.kind === "peak")?.message}
				</p>
			)}

			{checked === null && checking && <OguriLoading in="panel">Checking the changes</OguriLoading>}

			<section className={`${ADMIN_CARD} lab-card`} aria-label="Changes">
				<div className="lab-card__head">
					Changes
					<span className={adminCount()}>{cells}</span>
				</div>
				{part.map((record, index) => {
					const entry = entryOf(index)
					const Icon = resourceIcon(record.resource)
					return (
						<div key={labRecordKey(record)} className="lab-row lab-review__record">
							<span className="lab-kind"><Icon aria-hidden="true" /></span>
							<div className="lab-row__main">
								<span className="lab-row__title">
									{record.label}
									<span className="lab-review__table">{nameOf(record.resource)}</span>
									{record.id < 0 && <span className={adminChip()}>New</span>}
									{entry?.stale && <span className={adminChip("warn")}>Changed since the Lab read it</span>}
									{entry?.deferred && <span className={adminChip()}>Checked when published</span>}
								</span>
								<ul className="lab-review__cells">
									{record.cells.map((cell) => {
										// What the publish replaces: the server's value now, when the check has said it
										// (someone may have changed the record since the Lab read it).
										const now = entry?.changes.find((change) => change.field === cell.field)
										return (
										<li key={cell.field}>
											<span className="lab-review__field">{cell.fieldLabel}</span>
											<span className="lab-review__was">{say(record.resource, cell.field, now ? now.before : cell.was)}</span>
											<ArrowRight aria-hidden="true" />
											<span className="lab-review__now">{say(record.resource, cell.field, cell.value, cell.ref)}</span>
											{entry?.import_owned.includes(cell.field) && <span className={adminChip("warn")}>The next deploy sets this again</span>}
										</li>
										)
									})}
								</ul>
								{entry?.errors.map((error, at) => (
									<span key={at} role="alert" className="admin-error text-sm">
										{error.path?.startsWith("fields.") ? `${fieldLabel(record, error.path.slice(7))}: ` : ""}{error.message}
									</span>
								))}
							</div>
							{record.id > 0 && (
								<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} aria-label={`Open ${record.label}`} onClick={() => openRecord(record.resource, record.id)}>
									<Pencil aria-hidden="true" />
									Open
								</button>
							)}
							<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} aria-label={`Drop the changes to ${record.label}`} disabled={publishing} onClick={() => dropLabRecords([record])}>
								<X aria-hidden="true" />
								Drop
							</button>
						</div>
					)
				})}
			</section>

			{answer && answer.dates.moved.length > 0 && (
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Dates That Move">
					<div className="lab-card__head">
						Dates That Move
						<span className={adminCount()}>{answer.dates.moved.length}</span>
						{answer.dates.moved.length > MOVES_SHOWN && (
							<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} aria-expanded={allMoves} onClick={() => setAllMoves(!allMoves)}>
								{allMoves ? "Show fewer" : `Show all ${answer.dates.moved.length}`}
							</button>
						)}
					</div>
					{(allMoves ? answer.dates.moved : answer.dates.moved.slice(0, MOVES_SHOWN)).map((move) => {
						const Icon = resourceIcon(move.resource)
						return (
							<div key={`${move.resource}-${move.id}`} className="lab-row lab-row--short">
								<span className="lab-kind"><Icon aria-hidden="true" /></span>
								<div className="lab-row__main">
									<span className="lab-row__title lab-row__title--plain">{move.label}</span>
								</div>
								<span className="lab-review__move">
									<span className="lab-review__was">{move.before?.start ? formatDate(move.before.start) : "–"}</span>
									<ArrowRight aria-hidden="true" />
									<span className="lab-review__now">{move.after.start ? formatDate(move.after.start) : "–"}</span>
								</span>
							</div>
						)
					})}
				</section>
			)}

			{answer && answer.bot.length > 0 && (
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Discord Posts That Move">
					<div className="lab-card__head">
						Discord Posts That Move
						<span className={adminCount()}>{answer.bot.length}</span>
					</div>
					{answer.bot.map((post) => (
						<div key={post.key} className="lab-row lab-row--short">
							<div className="lab-row__main">
								<span className="lab-row__title lab-row__title--plain">{post.name}</span>
								<span className="lab-row__sub">{post.milestone}{post.claimed ? ". Already posted, so it is not posted again" : ""}</span>
							</div>
							<span className="lab-review__move">
								<span className="lab-review__was">{post.before ? formatDate(post.before) : "–"}</span>
								<ArrowRight aria-hidden="true" />
								<span className="lab-review__now">{post.after ? formatDate(post.after) : "–"}</span>
							</span>
						</div>
					))}
				</section>
			)}

			{findings && (findings.added.length > 0 || findings.cleared.length > 0) && (
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Checks">
					<div className="lab-card__head">Checks</div>
					{findings.added.map(({ title, item }, at) => (
						<div key={`a${at}`} className="lab-row lab-row--short">
							<span className="lab-row__fig lab-row__fig--count lab-warn"><TriangleAlert aria-hidden="true" /></span>
							<div className="lab-row__main">
								<span className="lab-row__title">{title}</span>
								<span className="lab-row__sub">{item.label}: {item.note}</span>
							</div>
							<span className={adminChip("warn")}>New</span>
						</div>
					))}
					{findings.cleared.map(({ title, item }, at) => (
						<div key={`c${at}`} className="lab-row lab-row--short">
							<span className="lab-row__fig lab-row__fig--count lab-ok"><Check aria-hidden="true" /></span>
							<div className="lab-row__main">
								<span className="lab-row__title">{title}</span>
								<span className="lab-row__sub">{item.label}: {item.note}</span>
							</div>
							<span className={adminChip("ok")}>Fixed</span>
						</div>
					))}
				</section>
			)}

			<div className="lab-review__publish">
				<label className="lab-review__note">
					<span className="sr-only">A note for History</span>
					<input type="text" value={note} maxLength={80} onChange={(event) => setNote(event.target.value)} placeholder="A note for History" className={ADMIN_FIELD} />
				</label>
				<button type="button" className={ADMIN_PRIMARY} disabled={!canPublish} onClick={() => void publish()}>
					<Upload aria-hidden="true" />
					{publishing ? "Publishing" : part.length === 1 ? "Publish 1 record" : `Publish ${part.length} records`}
				</button>
			</div>
		</>
	)
}
