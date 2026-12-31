/**
 * The editor for one record, drawn from its schema: each section of the
 * Django admin's page with its fields, then each inline's rows, and a Save
 * button (never automatic: notes/admin-mode-plan.md, Design 6). Every save is
 * ONE `publish(edit)` (services/siteAdminQueries.ts).
 *
 * The refusals it handles, from the API's shapes:
 *   400  each message under its field or row ("fields.name", "inlines.p.12.x")
 *   409  someone saved first: "Reload theirs" drops this draft, "Keep mine"
 *        lays it over their version and saves again
 *   409 `confirm_removals`: the rows being removed take other records with
 *        them (players' planned rows); the counts, then a confirmed save
 *
 * Unsaved edits: the browser asks before a reload or a closed tab. The panel's
 * own links ask too (RecordPage); a link elsewhere on the site does not, since
 * the site's router has no way to hold a navigation. Ctrl+Z refuses while
 * any form holds them (services/adminUndo.ts).
 *
 * A NEWER COPY FROM OUTSIDE (an undo, another save of this record elsewhere in
 * the tab) replaces the one shown when there are no edits to lose; with
 * edits, the save's version check catches it and offers "Reload theirs".
 *
 * While there are edits, "What this save changes" sits above Save
 * (SaveImpact.tsx): the dates and bot posts that would move.
 *
 * THE CHANGES TRAY (PR 14, services/adminTray.ts): on a content table, "Add
 * to changes" sets the edit aside to publish with others as one batch. The
 * form then reads "In changes", and nothing is lost by closing it: reopening
 * the record starts from the set-aside edit. Save still saves at once (and
 * takes the edit out of the tray); Discard drops it from the tray too.
 *
 * TWO SHAPES, ONE FORM (notes/admin-overhaul-plan.md, "The editor's side").
 * On the panel's record page (`variant="page"`) every section is a card down
 * the page and the Save row floats at its foot. In the editor window
 * (`variant="window"`) the same sections are TABS, so a record is not one long
 * scroll in a narrow column, and the Save row is the window's fixed foot:
 *
 *   Details    every fieldset the Django admin does not mark as a tab
 *   <inline>   one tab per inline group, named by its own label
 *   <fieldset> one tab per fieldset marked `tab` (today: Sources and notes)
 *   History    the record's last changes, each with its Undo
 *
 * The tabs come from the record's own layout, so no table needs an editor
 * written by hand. A save the API refuses opens the first tab holding one of
 * its messages, and a tab with a message is marked, so none is out of sight.
 */

import { useEffect, useLayoutEffect, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ListPlus, Save, Undo2 } from "lucide-react"
import type { AdminRecord, DeletePreview, WireValue } from "../../../types/siteAdmin"
import { lastWrite, setFormUnsaved } from "../../../services/adminUndo"
import { setPreviews } from "../../../services/adminPreviewStore"
import { addToTray, dropFromTray, trayEditFor, useTray } from "../../../services/adminTray"
import { SiteAdminError, type SiteAdminSchema } from "../../../services/siteAdminFetchCalls"
import { revertChange, siteAdminKeys, undoLastWrite, usePublish } from "../../../services/siteAdminQueries"
import { AdminDialog } from "./AdminDialog"
import { FieldInput } from "./FieldInput"
import { InlineRows } from "./InlineRows"
import { SaveImpact } from "./SaveImpact"
import { previewsOf } from "./previewValues"
import { RaceFill } from "./RaceFill"
import type { EditorSeed } from "../adminSelection"
import { GlobalLinkFill, SourceLinks } from "./SourceLinks"
import { EMPTY_DRAFT, addRow, errorsByKey, fieldValue, isDirty, rebase, setField, setNewRowField, toSaveBody, type Draft } from "./draft"
import { ChangeList } from "../panel/ChangeList"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_PRIMARY, ADMIN_QUIET, ADMIN_SMALL, adminCount } from "./adminStyles"

interface RecordFormProps {
	record: AdminRecord
	/** Called with the saved record: a new record's page moves to its id. */
	onSaved?: (record: AdminRecord) => void
	/** Tells the page whether there is anything unsaved. */
	onDirty?: (dirty: boolean) => void
	/** Open an inline row's own record (the editor card steps into it). */
	onOpenRow?: (resource: string, id: number) => void
	/** Values the draft starts with, for review (adminSelection.EditorSeed). */
	seed?: EditorSeed
	/** A page of cards (the panel), or the editor window's tabs and fixed foot. */
	variant?: "page" | "window"
	/** Drawn first on the Details tab (the window only): what needs attention on this record. */
	above?: ReactNode
	/** Told the unsaved fields and picked pictures whenever they change (the record page's preview). */
	onUnsaved?: (fields: Record<string, WireValue>, pictures: Record<string, string | null>) => void
}

const DETAILS = "details"
const HISTORY = "history"

/** How many things an edit touches: its fields, and each row changed, added or removed. */
function editCount(draft: Draft): number {
	const rows = Object.values(draft.rows).reduce(
		(sum, row) => sum + Object.keys(row.change).length + row.add.length + row.remove.length, 0)
	return Object.keys(draft.fields).length + rows
}

/** The draft a seed starts: its fields set, its rows added, nothing saved. */
function seededDraft(record: AdminRecord, seed: EditorSeed): Draft {
	let draft = EMPTY_DRAFT
	for (const [name, value] of Object.entries(seed.fields ?? {})) draft = setField(record, draft, name, value)
	for (const [prefix, rows] of Object.entries(seed.rows ?? {})) {
		for (const fields of rows) {
			draft = addRow(draft, prefix)
			const key = draft.rows[prefix].add[draft.rows[prefix].add.length - 1].key
			for (const [name, value] of Object.entries(fields)) draft = setNewRowField(draft, prefix, key, name, value)
		}
	}
	return draft
}

interface FormTab {
	id: string
	label: string
	/** A number beside the name: rows in an inline, changes in History. */
	count?: number
	/** The layout sections this tab draws (Details, a marked fieldset). */
	sections: number[]
	/** The inline this tab draws. */
	prefix?: string
}

/** The window's tabs, from the record's own layout (see the top of this file). */
function tabsOf(record: AdminRecord): FormTab[] {
	const plain = record.layout.flatMap((section, index) => (section.tab ? [] : [index]))
	const tabs: FormTab[] = [{ id: DETAILS, label: "Details", sections: plain }]
	for (const inline of record.inlines) {
		tabs.push({ id: `inline:${inline.prefix}`, label: inline.label, count: (record.rows[inline.prefix] ?? []).length, sections: [], prefix: inline.prefix })
	}
	record.layout.forEach((section, index) => {
		if (section.tab) tabs.push({ id: `section:${index}`, label: section.title || "More", sections: [index] })
	})
	if (record.id !== null && record.changes && record.changes.length > 0) {
		tabs.push({ id: HISTORY, label: "History", count: record.changes.length, sections: [] })
	}
	return tabs
}

/** Whether one of a refused save's messages belongs to this tab. */
function tabHasError(tab: FormTab, errors: Map<string, string[]>, record: AdminRecord): boolean {
	if (errors.size === 0) return false
	// A message about the save as a whole shows with the buttons; it belongs to no tab.
	if (tab.prefix) return [...errors.keys()].some((key) => key === tab.prefix || key.startsWith(`${tab.prefix}.`))
	return tab.sections.some((index) => record.layout[index].fields.some((name) => errors.has(name)))
}

type Problem =
	| { kind: "conflict"; current: AdminRecord }
	| { kind: "removals"; preview: DeletePreview }

/** The record's set-aside edit, when it was made against this very version. */
function currentTrayEdit(record: AdminRecord) {
	const edit = trayEditFor(record.resource, record.id)
	return edit && edit.body.version === record.version ? edit : undefined
}

export const RecordForm = ({ record: loaded, onSaved, onDirty, onOpenRow, seed, variant = "page", above, onUnsaved }: RecordFormProps) => {
	const publish = usePublish()
	const [record, setRecord] = useState(loaded)
	// A seed (a draft from the game files) or the record's set-aside edit is where the form starts.
	const [draft, setDraft] = useState<Draft>(() =>
		seed ? seededDraft(loaded, seed) : (currentTrayEdit(loaded)?.draft ?? EMPTY_DRAFT))
	const [pictures, setPictures] = useState<Record<string, string | null>>(() => currentTrayEdit(loaded)?.pictures ?? {})
	const [errors, setErrors] = useState<Map<string, string[]>>(new Map())
	const [saving, setSaving] = useState(false)
	const [problem, setProblem] = useState<Problem | null>(null)
	const [saved, setSaved] = useState(false)
	// The trail row the last save wrote, for the Undo beside "Saved". None for a save that changed nothing.
	const [savedChange, setSavedChange] = useState<number | null>(null)
	const queryClient = useQueryClient()
	const [token] = useState(() => Symbol("record form"))
	const [tab, setTab] = useState(DETAILS)
	const [seenVersion, setSeenVersion] = useState(loaded.version)
	const dirty = isDirty(draft)
	useTray()
	const trayed = trayEditFor(record.resource, record.id)
	// Set aside against an older version: someone saved since. Never applied
	// quietly (a save would write over theirs): the form says so, and the
	// editor chooses.
	const stale = Boolean(trayed && trayed.body.version !== record.version)
	const inTray = Boolean(trayed && !stale && JSON.stringify(trayed.draft) === JSON.stringify(draft))
	// Edits not yet anywhere safe: not saved, not set aside in the tray.
	const unsaved = dirty && !inTray
	// Only content waits in the tray (tier A); a person's record saves at once.
	// Read from the schema the panel and the window have already loaded: no
	// request of the form's own (none at all if it isn't there yet).
	const schema = queryClient.getQueryData<SiteAdminSchema>(siteAdminKeys.schema)
	const trayable = record.id !== null && schema?.resources.find((item) => item.name === record.resource)?.tier === "A"

	// A newer copy handed in from outside: shown when nothing would be lost.
	if (loaded.version !== seenVersion) {
		setSeenVersion(loaded.version)
		if (!dirty && !saving) setRecord(loaded)
	}

	useEffect(() => onDirty?.(unsaved), [unsaved, onDirty])
	useEffect(() => onUnsaved?.(draft.fields, pictures), [draft.fields, pictures, onUnsaved])
	// A layout effect, so the flag changes in the same step as the buttons: with
	// a plain effect, Undo could be pressed after a save while the form still
	// counted as unsaved, and it refused ("Save or discard your edits first.").
	useLayoutEffect(() => {
		setFormUnsaved(token, unsaved)
		return () => setFormUnsaved(token, false)
	}, [token, unsaved])
	// The page shows these edits before they are saved (PR 13), marked "Not saved".
	useEffect(() => setPreviews(token, previewsOf(record, draft, pictures)), [token, record, draft, pictures])
	useEffect(() => () => setPreviews(token, []), [token])
	useEffect(() => {
		if (!unsaved) return
		const warn = (event: BeforeUnloadEvent) => event.preventDefault()
		window.addEventListener("beforeunload", warn)
		return () => window.removeEventListener("beforeunload", warn)
	}, [unsaved])

	const save = async (base: AdminRecord, edits: Draft, confirmRemovals?: number) => {
		setSaving(true)
		setErrors(new Map())
		try {
			const next = await publish({ resource: base.resource, id: base.id, body: toSaveBody(base, edits, confirmRemovals) })
			setRecord(next)
			setDraft(EMPTY_DRAFT)
			setPictures({})
			setProblem(null)
			setSaved(true)
			setSavedChange(next.saved_change ?? null)
			if (base.id !== null) dropFromTray(base.resource, base.id)
			onSaved?.(next)
		} catch (failure) {
			if (failure instanceof SiteAdminError && failure.status === 409 && failure.body.code === "confirm_removals") {
				setProblem({ kind: "removals", preview: failure.body.preview as DeletePreview })
			} else if (failure instanceof SiteAdminError && failure.status === 409 && failure.body.current) {
				setProblem({ kind: "conflict", current: failure.body.current as AdminRecord })
			} else if (failure instanceof SiteAdminError) {
				const refused = errorsByKey(failure.body.errors ?? [{ path: "", message: failure.message }], edits)
				setErrors(refused)
				const first = tabsOf(base).find((item) => tabHasError(item, refused, base))
				if (first) setTab(first.id)
			} else {
				setErrors(new Map([["", [failure instanceof Error ? failure.message : "The save failed."]]]))
			}
		} finally {
			setSaving(false)
		}
	}

	const update = (next: Draft) => {
		setDraft(next)
		setSaved(false)
	}

	/**
	 * Undo the save this form just made. It is Ctrl+Z when that save is still
	 * the tab's last write; if another write followed it (a batch from the bar,
	 * say), it reverts this save's own trail row, as History's Undo would. Either
	 * way the write goes through siteAdminQueries and is noted there, and a
	 * refusal (an add, a save that removed rows) says why in the server's words.
	 */
	const undoSave = async () => {
		if (savedChange === null) return
		setSaving(true)
		setErrors(new Map())
		try {
			const last = lastWrite()
			if (last?.kind === "change" && last.id === savedChange) {
				const result = await undoLastWrite(queryClient)
				if (result && !result.ok) throw new Error(result.message)
			} else {
				await revertChange(queryClient, { id: savedChange, resource: record.resource })
			}
			setSaved(false)
			setSavedChange(null)
		} catch (failure) {
			setErrors(new Map([["", [failure instanceof Error ? failure.message : "The undo failed."]]]))
		} finally {
			setSaving(false)
		}
	}
	const formErrors = errors.get("") ?? []
	const readOnly = !record.can.change

	const tabs = tabsOf(record)
	// A tab that has gone (the record's last change undone, say) falls back to Details.
	const active = tabs.find((item) => item.id === tab) ?? tabs[0]
	const edits = editCount(draft)

	const notices = (
		<>
			{seed?.note && dirty && <p className="admin-tintbox px-3 py-2 text-sm">{seed.note}</p>}
			{record.id === null && <RaceFill record={record} draft={draft} onFill={update} />}
			{stale && trayed && (
				<div role="alert" className="admin-note flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
					<span className="mr-auto">This changed since you set your edit aside.</span>
					<button type="button" className={ADMIN_BUTTON} onClick={() => {
						update(trayed.draft)
						setPictures(trayed.pictures)
					}}>
						Use my edit
					</button>
					<button type="button" className={ADMIN_BUTTON} onClick={() => dropFromTray(record.resource, record.id as number)}>
						Drop it
					</button>
				</div>
			)}
		</>
	)

	/** One fieldset's fields. `narrow`: the window's column, where a date and time needs the whole row. */
	const fieldsOf = (index: number, narrow: boolean) => (
		// One column that cannot grow past its box (a bare grid column is as wide
		// as its longest word, and a picture's file name pushed a phone's form
		// off the right edge), two from 640px.
		<div className="grid grid-cols-[minmax(0,1fr)] gap-x-4 sm:grid-cols-2">
			{record.layout[index].fields.map((name) => {
				const field = record.fields[name]
				if (!field) return null
				const wide = ["textarea", "json", "links", "many", "image", "file"].includes(field.type) || (narrow && field.type === "datetime")
				// A fieldset row's first field starts a new line, so the row's
				// fields line up under the row above (JP start under Global start).
				const opensRow = record.layout[index].row_starts?.includes(name) ?? false
				return (
					<div key={name} className={wide ? "sm:col-span-2" : opensRow ? "sm:col-start-1" : ""}>
						<FieldInput
							field={readOnly ? { ...field, locked: true } : field}
							value={fieldValue(record, draft, name)}
							display={record.display[name]}
							refs={record.refs}
							pickedUrl={pictures[name] ?? null}
							errors={errors.get(name)}
							edited={name in draft.fields}
							onChange={(value, url) => {
								if (url !== undefined) setPictures((prev) => ({ ...prev, [name]: url }))
								update(setField(record, draft, name, value))
							}}
						/>
						{name === "global_link" && !readOnly && !field.locked && (
							<GlobalLinkFill
								jp={fieldValue(record, draft, "jp_link")}
								value={fieldValue(record, draft, name)}
								onFill={(url) => update(setField(record, draft, name, url))}
							/>
						)}
					</div>
				)
			})}
		</div>
	)

	const inlineOf = (prefix: string) => {
		const inline = record.inlines.find((item) => item.prefix === prefix)
		if (!inline) return null
		return <InlineRows cards={variant === "window"} record={record} inline={readOnly ? { ...inline, can_add: false, can_change: false, can_delete: false } : inline} draft={draft} onDraft={update} errors={errors} onOpenRow={onOpenRow} />
	}

	const formErrorLines = formErrors.map((message) => (
		<p key={message} role="alert" className="admin-error text-sm">{message}</p>
	))

	/** What is unsaved and the ways out of it: the page's floating row, the window's foot. */
	const saveRow = !readOnly && (
		<>
			{record.id !== null && <SaveImpact resource={record.resource} id={record.id} body={dirty ? toSaveBody(record, draft) : null} />}
			{/* The window is narrow: there the state has a line of its own, so the
			    buttons hold one row and never drop to a second one by one. */}
			<div className={variant === "window" ? "flex flex-col gap-1.5" : "flex flex-wrap items-center gap-2"}>
				<span className="mr-auto flex min-h-5 items-center gap-2 text-sm text-(--admin-ink-2)" aria-live="polite">
					{inTray ? "In changes" : dirty ? "Unsaved changes" : saved ? "Saved" : ""}
					{dirty && <span className={adminCount("accent")} aria-label={`${edits} edited`}>{edits}</span>}
					{saved && !dirty && !inTray && savedChange !== null && (
						<button type="button" className={`${ADMIN_QUIET} ${ADMIN_SMALL}`} disabled={saving} onClick={() => void undoSave()}>
							<Undo2 aria-hidden="true" />
							Undo
						</button>
					)}
				</span>
				<div className="flex items-center justify-end gap-2">
				{dirty && (
					<button type="button" className={ADMIN_QUIET} onClick={() => {
						update(EMPTY_DRAFT)
						if (record.id !== null) dropFromTray(record.resource, record.id)
					}}>
						Discard
					</button>
				)}
				{trayable && dirty && !inTray && record.id !== null && (
					<button type="button" className={ADMIN_BUTTON} onClick={() => {
						const body = toSaveBody(record, draft)
						addToTray({
							resource: record.resource,
							id: record.id as number,
							label: record.label,
							fieldLabels: Object.keys(body.fields ?? {}).map((name) => record.fields[name]?.label ?? name),
							body,
							draft,
							pictures,
							previews: previewsOf(record, draft, pictures),
						})
					}}>
						<ListPlus className="h-4 w-4" aria-hidden="true" />
						Add to changes
					</button>
				)}
				<button type="submit" className={ADMIN_PRIMARY} disabled={saving || (!dirty && record.id !== null)}>
					<Save className="h-4 w-4" aria-hidden="true" />
					{saving ? "Saving" : "Save"}
				</button>
				</div>
			</div>
		</>
	)

	const submit = (event: React.FormEvent) => {
		event.preventDefault()
		void save(record, draft)
	}

	return (
		<form className={variant === "window" ? "flex min-h-0 flex-1 flex-col" : "flex flex-col gap-4"} onSubmit={submit}>
			{variant === "window" ? (
				<>
					{tabs.length > 1 && (
						<div role="tablist" aria-label="Parts of this record" className="admin-tabs">
							{tabs.map((item) => (
								<button
									key={item.id}
									type="button"
									role="tab"
									id={`admin-tab-${item.id}`}
									aria-selected={item.id === active.id}
									className="admin-tab"
									onClick={() => setTab(item.id)}
								>
									{item.label}
									{item.count !== undefined && <span className={adminCount()}>{item.count}</span>}
									{tabHasError(item, errors, record) && <span className={adminCount("warn")} aria-label="Has a problem">!</span>}
								</button>
							))}
						</div>
					)}
					<div role="tabpanel" aria-labelledby={`admin-tab-${active.id}`} className="admin-editor__body">
						{active.id === DETAILS && (
							<>
								{above}
								{notices}
								{/* A record with no Sources tab of its own shows its links here. */}
								{record.sources && !tabs.some((item) => item.id.startsWith("section:")) && <SourceLinks links={record.sources} />}
							</>
						)}
						{active.id.startsWith("section:") && record.sources && <SourceLinks links={record.sources} />}
						{active.sections.map((index) => {
							const section = record.layout[index]
							return (
								<section key={index} className="flex flex-col gap-1">
									{section.title && active.id === DETAILS && <h2 className="admin-heading">{section.title}</h2>}
									{section.description && <p className="admin-help">{section.description}</p>}
									{fieldsOf(index, true)}
								</section>
							)
						})}
						{active.prefix && inlineOf(active.prefix)}
						{active.id === HISTORY && record.changes && <ChangeList changes={record.changes} />}
					</div>
					{(saveRow || formErrors.length > 0) && (
						<div className="admin-editor__foot">
							{formErrorLines}
							{saveRow}
						</div>
					)}
				</>
			) : (
				<>
					{notices}
					{record.sources && <SourceLinks links={record.sources} />}
					{record.layout.map((section, index) => (
						<section key={`${section.title}-${index}`} className={`${ADMIN_CARD} flex flex-col gap-1 p-4`}>
							{section.title && <h2 className="font-display text-base font-semibold">{section.title}</h2>}
							{section.description && <p className="admin-help">{section.description}</p>}
							{fieldsOf(index, false)}
						</section>
					))}
					{record.inlines.map((inline) => (
						<div key={inline.prefix} className={`${ADMIN_CARD} p-4`}>{inlineOf(inline.prefix)}</div>
					))}
					{formErrorLines}
					{saveRow && <div className="admin-savebar">{saveRow}</div>}
				</>
			)}

			{problem?.kind === "conflict" && (
				<AdminDialog
					title="Someone saved this first"
					onClose={() => setProblem(null)}
					actions={
						<>
							<button type="button" className={ADMIN_BUTTON} onClick={() => {
								setRecord(problem.current)
								setDraft(EMPTY_DRAFT)
								setProblem(null)
							}}>
								Reload theirs
							</button>
							<button type="button" className={ADMIN_PRIMARY} onClick={() => {
								const mine = rebase(draft, problem.current)
								setRecord(problem.current)
								setDraft(mine)
								void save(problem.current, mine)
							}}>
								Keep mine
							</button>
						</>
					}
				>
					{problem.current.changes?.[0]?.by
						? `${problem.current.changes[0].by} changed this while you were editing.`
						: "This changed while you were editing."}
				</AdminDialog>
			)}

			{problem?.kind === "removals" && (
				<AdminDialog
					title="Removing those rows removes more"
					onClose={() => setProblem(null)}
					actions={
						<>
							<button type="button" className={ADMIN_BUTTON} onClick={() => setProblem(null)}>Cancel</button>
							<button type="button" className={ADMIN_PRIMARY} onClick={() => void save(record, draft, problem.preview.others)}>
								Remove them
							</button>
						</>
					}
				>
					<ul className="flex flex-col gap-0.5">
						{problem.preview.counts.map((count) => (
							<li key={count.label}>{count.count} {count.label}</li>
						))}
					</ul>
					{problem.preview.players > 0 && <p className="mt-2">Planned by {problem.preview.players} player{problem.preview.players === 1 ? "" : "s"}.</p>}
					<p className="mt-2 text-(--admin-ink-2)">This can't be undone.</p>
				</AdminDialog>
			)}
		</form>
	)
}
