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
 */

import { useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ListPlus, Save } from "lucide-react"
import type { AdminRecord, DeletePreview } from "../../../types/siteAdmin"
import { setFormUnsaved } from "../../../services/adminUndo"
import { setPreviews } from "../../../services/adminPreviewStore"
import { addToTray, dropFromTray, trayEditFor, useTray } from "../../../services/adminTray"
import { SiteAdminError, type SiteAdminSchema } from "../../../services/siteAdminFetchCalls"
import { siteAdminKeys, usePublish } from "../../../services/siteAdminQueries"
import { AdminDialog } from "./AdminDialog"
import { FieldInput } from "./FieldInput"
import { InlineRows } from "./InlineRows"
import { SaveImpact } from "./SaveImpact"
import { previewsOf } from "./previewValues"
import { RaceFill } from "./RaceFill"
import type { EditorSeed } from "../adminSelection"
import { SourceLinks } from "./SourceLinks"
import { EMPTY_DRAFT, addRow, errorsByKey, fieldValue, isDirty, rebase, setField, setNewRowField, toSaveBody, type Draft } from "./draft"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_PRIMARY } from "./adminStyles"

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

type Problem =
	| { kind: "conflict"; current: AdminRecord }
	| { kind: "removals"; preview: DeletePreview }

/** The record's set-aside edit, when it was made against this very version. */
function currentTrayEdit(record: AdminRecord) {
	const edit = trayEditFor(record.resource, record.id)
	return edit && edit.body.version === record.version ? edit : undefined
}

export const RecordForm = ({ record: loaded, onSaved, onDirty, onOpenRow, seed }: RecordFormProps) => {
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
	const [token] = useState(() => Symbol("record form"))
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
	const schema = useQueryClient().getQueryData<SiteAdminSchema>(siteAdminKeys.schema)
	const trayable = record.id !== null && schema?.resources.find((item) => item.name === record.resource)?.tier === "A"

	// A newer copy handed in from outside: shown when nothing would be lost.
	if (loaded.version !== seenVersion) {
		setSeenVersion(loaded.version)
		if (!dirty && !saving) setRecord(loaded)
	}

	useEffect(() => onDirty?.(unsaved), [unsaved, onDirty])
	useEffect(() => {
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
			if (base.id !== null) dropFromTray(base.resource, base.id)
			onSaved?.(next)
		} catch (failure) {
			if (failure instanceof SiteAdminError && failure.status === 409 && failure.body.code === "confirm_removals") {
				setProblem({ kind: "removals", preview: failure.body.preview as DeletePreview })
			} else if (failure instanceof SiteAdminError && failure.status === 409 && failure.body.current) {
				setProblem({ kind: "conflict", current: failure.body.current as AdminRecord })
			} else if (failure instanceof SiteAdminError) {
				setErrors(errorsByKey(failure.body.errors ?? [{ path: "", message: failure.message }], edits))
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
	const formErrors = errors.get("") ?? []
	const readOnly = !record.can.change

	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault()
				void save(record, draft)
			}}
		>
			{seed?.note && dirty && <p className="rounded-lg border border-admin/40 bg-admin/10 px-3 py-2 text-sm text-gray-100">{seed.note}</p>}
			{record.id === null && <RaceFill record={record} draft={draft} onFill={update} />}
			{stale && trayed && (
				<div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-gray-100">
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
			{record.sources && <SourceLinks links={record.sources} />}
			{record.layout.map((section, index) => (
				<section key={`${section.title}-${index}`} className={`${ADMIN_CARD} flex flex-col gap-1 p-4`}>
					{section.title && <h2 className="text-sm font-semibold text-gray-100">{section.title}</h2>}
					{section.description && <p className="text-xs text-gray-400">{section.description}</p>}
					<div className="grid gap-x-4 sm:grid-cols-2">
						{section.fields.map((name) => {
							const field = record.fields[name]
							if (!field) return null
							const wide = ["textarea", "json", "links", "many", "image", "file"].includes(field.type)
							return (
								<div key={name} className={wide ? "sm:col-span-2" : ""}>
									<FieldInput
										field={readOnly ? { ...field, locked: true } : field}
										value={fieldValue(record, draft, name)}
										display={record.display[name]}
										refs={record.refs}
										pickedUrl={pictures[name] ?? null}
										errors={errors.get(name)}
										onChange={(value, url) => {
											if (url !== undefined) setPictures((prev) => ({ ...prev, [name]: url }))
											update(setField(record, draft, name, value))
										}}
									/>
								</div>
							)
						})}
					</div>
				</section>
			))}

			{record.inlines.map((inline) => (
				<div key={inline.prefix} className={`${ADMIN_CARD} p-4`}>
					<InlineRows record={record} inline={readOnly ? { ...inline, can_add: false, can_change: false, can_delete: false } : inline} draft={draft} onDraft={update} errors={errors} onOpenRow={onOpenRow} />
				</div>
			))}

			{formErrors.map((message) => (
				<p key={message} role="alert" className="text-sm text-red-300">{message}</p>
			))}

			{!readOnly && (
				<div className="sticky bottom-3 z-10 flex flex-col gap-2 rounded-xl border border-gray-700 bg-gray-800/95 px-4 py-2.5 shadow-lg">
					{record.id !== null && <SaveImpact resource={record.resource} id={record.id} body={dirty ? toSaveBody(record, draft) : null} />}
					<div className="flex items-center justify-end gap-3">
						<span className="mr-auto text-sm text-gray-400" aria-live="polite">
							{inTray ? "In changes" : dirty ? "Unsaved changes" : saved ? "Saved" : ""}
						</span>
						{dirty && (
							<button type="button" className={ADMIN_BUTTON} onClick={() => {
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
					<p className="mt-2 text-gray-400">This can't be undone.</p>
				</AdminDialog>
			)}
		</form>
	)
}
