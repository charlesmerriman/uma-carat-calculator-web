/**
 * Admin mode's server state (TanStack Query, services/queryClient.ts) and the
 * ONE way an edit is saved: `publish(edit)`.
 *
 * WHY ONE SAVE PATH. An edit is a value (types/siteAdmin.AdminEdit: the
 * record and its changes). The record page, the editor card on a page, the
 * preview overlay and the changes tray (later PRs) all hand edits here, so
 * there is one place where a save is sent, one place that refreshes what the
 * save changed, and no second path to drift.
 *
 * Every key starts with "site-admin", so a sign-out's cache reset (QueryProvider)
 * drops all of it, and a save invalidates by prefix.
 *
 * Every write is also noted for Ctrl+Z (services/adminUndo.ts), here and only
 * here, so the key can never reach past a write it was not told about.
 */

import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { anyUnsavedForm, dropLastWrite, lastWrite, noteWrite } from "./adminUndo"
import { authHeaders } from "./authToken"
import { refreshCatalogueIfMounted } from "./catalogueRefresh"
import type { LabDryRun, LabWrite } from "./labChanges"
import type { LabScriptKind, LabScriptList, LabScriptRow } from "./labScripts"
import { SiteAdminError, siteAdminFetch, type SiteAdminSchema } from "./siteAdminFetchCalls"
import type {
	AdminEdit, AdminList, AdminRecord, AttentionAnswer, BotMoment, ChangePage, DeletePreview, DismissedRow, ImpactAnswer, SaveBody,
	SearchGroup,
} from "../types/siteAdmin"

const API_URL = import.meta.env.VITE_API_URL
const ROOT = "site-admin"

export const siteAdminKeys = {
	all: [ROOT] as const,
	schema: [ROOT, "schema"] as const,
	resource: (resource: string) => [ROOT, "resource", resource] as const,
	list: (resource: string, query: string) => [ROOT, "resource", resource, "list", query] as const,
	record: (resource: string, id: number | string) => [ROOT, "resource", resource, "record", String(id)] as const,
	blank: (resource: string, initial = "") => [ROOT, "resource", resource, "new", initial] as const,
	changes: (query: string) => [ROOT, "changes", query] as const,
	impact: (resource: string, id: number, body: string) => [ROOT, "impact", resource, String(id), body] as const,
	attention: [ROOT, "attention"] as const,
	dismissed: [ROOT, "attention", "dismissed"] as const,
	botPreview: [ROOT, "bot-preview"] as const,
	search: (query: string) => [ROOT, "search", query] as const,
}

export function useSiteAdminSchema() {
	return useQuery({
		queryKey: siteAdminKeys.schema,
		queryFn: ({ signal }) => siteAdminFetch<SiteAdminSchema>("schema", { signal }),
		staleTime: 5 * 60 * 1000,
	})
}

/** A resource's list. `query` is the query string, as the Django admin's list reads it. */
export function useResourceList(resource: string, query: string) {
	return useQuery({
		queryKey: siteAdminKeys.list(resource, query),
		queryFn: ({ signal }) => siteAdminFetch<AdminList>(`${resource}${query ? `?${query}` : ""}`, { signal }),
		placeholderData: (previous) => previous,
	})
}

/** A record, or with id null the add form, prefilled by `initial` (field: value). */
export function useRecord(resource: string, id: number | string | null, initial?: Record<string, string>) {
	const prefill = initial ? new URLSearchParams(initial).toString() : ""
	return useQuery({
		queryKey: id === null ? siteAdminKeys.blank(resource, prefill) : siteAdminKeys.record(resource, id),
		queryFn: ({ signal }) =>
			siteAdminFetch<AdminRecord>(id === null ? `${resource}/new${prefill ? `?${prefill}` : ""}` : `${resource}/${id}`, { signal }),
	})
}

export function useChanges(query: string) {
	return useQuery({
		queryKey: siteAdminKeys.changes(query),
		queryFn: ({ signal }) => siteAdminFetch<ChangePage>(`changes${query ? `?${query}` : ""}`, { signal }),
	})
}

/** What a save changed, refreshed: that resource's lists and records, the trail, and what needs attention. */
function afterWrite(queryClient: QueryClient, resource: string): void {
	void queryClient.invalidateQueries({ queryKey: siteAdminKeys.resource(resource) })
	void queryClient.invalidateQueries({ queryKey: [ROOT, "changes"] })
	void queryClient.invalidateQueries({ queryKey: siteAdminKeys.attention })
	// The Lab asks again whether its snapshot is behind (services/labSnapshot.ts).
	void queryClient.invalidateQueries({ queryKey: [ROOT, "lab", "as-of"] })
	// The date working (the Lab's Dates, X-ray's "Why this date") is held until
	// told otherwise, and X-ray shows it with no Lab page mounted to notice.
	void queryClient.invalidateQueries({ queryKey: [ROOT, "lab", "dates"] })
}

/**
 * Save one edit: create (id null) or change. Answers the saved record and
 * primes its cache entry; throws SiteAdminError on a refusal (400 with
 * field errors, 409 with `current` or a removal `preview`).
 */
export async function publish(queryClient: QueryClient, edit: AdminEdit): Promise<AdminRecord> {
	const record = await siteAdminFetch<AdminRecord>(
		edit.id === null ? edit.resource : `${edit.resource}/${edit.id}`,
		{ method: edit.id === null ? "POST" : "PATCH", body: edit.body },
	)
	if (record.id !== null) queryClient.setQueryData(siteAdminKeys.record(edit.resource, record.id), record)
	afterWrite(queryClient, edit.resource)
	if (typeof record.saved_change === "number") {
		noteWrite({ kind: "change", id: record.saved_change, resource: edit.resource, label: record.label })
	}
	return record
}

export function usePublish(): (edit: AdminEdit) => Promise<AdminRecord> {
	const queryClient = useQueryClient()
	return (edit) => publish(queryClient, edit)
}

/** One write of a batch (POST /site-admin/batch). */
export interface BatchWrite {
	op: "create" | "update" | "delete" | "action"
	resource: string
	id?: number
	body?: AdminEdit["body"]
	confirm?: number
	name?: string
	ids?: number[]
}

/**
 * Several writes in ONE transaction, all or nothing: a tool that changes
 * several records sends one of these, so the site rebuilds its catalogue
 * once and History shows one entry. Throws SiteAdminError with the failing
 * write's `index`.
 */
export async function runBatch(queryClient: QueryClient, writes: BatchWrite[]): Promise<{ batch: string; results: unknown[] }> {
	const answer = await siteAdminFetch<{ batch: string; results: unknown[] }>("batch", { method: "POST", body: { writes } })
	const resources = [...new Set(writes.map((write) => write.resource))]
	for (const resource of resources) afterWrite(queryClient, resource)
	noteWrite({ kind: "batch", batch: answer.batch, resources, label: `${writes.length} changes made together` })
	return answer
}

/**
 * The Lab's change set, CHECKED and not saved (POST /site-admin/lab/dry-run):
 * each write through the admin form's own validation, the calendar as it
 * would be, and each record's current version for the publish. Writes
 * nothing, so nothing is noted for Ctrl+Z and nothing is read again.
 */
export function checkLab(writes: readonly LabWrite[], asOf: number | undefined, signal?: AbortSignal): Promise<LabDryRun> {
	return siteAdminFetch<LabDryRun>("lab/dry-run", { method: "POST", body: { writes, as_of: asOf }, signal })
}

/**
 * The Lab's change set, SAVED (POST /site-admin/lab/publish): the ONLY way a
 * Lab change reaches the site, called by Review alone after a dry run of the
 * same writes. One transaction, one History entry, one Undo, so it is noted
 * for Ctrl+Z as one batch.
 */
export async function publishLab(queryClient: QueryClient, writes: readonly LabWrite[], note: string): Promise<{ batch: string; results: unknown[] }> {
	const answer = await siteAdminFetch<{ batch: string; results: unknown[] }>("lab/publish", { method: "POST", body: { writes, note } })
	const resources = [...new Set(writes.map((write) => write.resource))]
	for (const resource of resources) afterWrite(queryClient, resource)
	// The Lab reads its own data again now: the sheet behind Review shows what was saved.
	void queryClient.invalidateQueries({ queryKey: [ROOT, "lab"] })
	noteWrite({ kind: "batch", batch: answer.batch, resources, label: `${writes.length} ${writes.length === 1 ? "change" : "changes"} from the Lab` })
	return answer
}

/** The Lab's shared scripts, as services/labSnapshot.ts keys them (`labKeys.scripts`). */
const LAB_SCRIPTS = [ROOT, "lab", "scripts"] as const

/**
 * Save a Lab script for the team (POST), or change one (PATCH with its id).
 * The server names the caller as its saver and stores the text; it never
 * runs it. Not content, so nothing else is read again (`afterWrite` is not
 * called). A write all the same, so Ctrl+Z is told and stops here.
 */
export async function saveLabScript(queryClient: QueryClient, body: { name: string; kind: LabScriptKind; source: string }, id?: number): Promise<LabScriptRow> {
	const row = await siteAdminFetch<LabScriptRow>(id === undefined ? "lab/scripts" : `lab/scripts/${id}`, { method: id === undefined ? "POST" : "PATCH", body })
	// The answer is the row as it now stands (a change by an owner makes the owner its saver): put it in the list now.
	queryClient.setQueryData<LabScriptList>(LAB_SCRIPTS, (held) => held && { ...held, scripts: [row, ...held.scripts.filter((item) => item.id !== row.id)] })
	void queryClient.invalidateQueries({ queryKey: LAB_SCRIPTS })
	noteWrite({ kind: "blocked", reason: "Ctrl+Z doesn't undo saving a script. Open it in Scripts and save it the way it was." })
	return row
}

/** Remove a shared script. Nothing keeps a copy. */
export async function removeLabScript(queryClient: QueryClient, id: number): Promise<void> {
	await siteAdminFetch(`lab/scripts/${id}`, { method: "DELETE" })
	queryClient.setQueryData<LabScriptList>(LAB_SCRIPTS, (held) => held && { ...held, scripts: held.scripts.filter((item) => item.id !== id) })
	void queryClient.invalidateQueries({ queryKey: LAB_SCRIPTS })
	noteWrite({ kind: "blocked", reason: "Ctrl+Z doesn't bring back a removed script." })
}

export async function fetchDeletePreview(resource: string, id: number): Promise<DeletePreview> {
	return siteAdminFetch<DeletePreview>(`${resource}/${id}/delete`)
}

export async function deleteRecord(queryClient: QueryClient, resource: string, id: number, confirm: number): Promise<void> {
	await siteAdminFetch(`${resource}/${id}`, { method: "DELETE", body: { confirm } })
	queryClient.removeQueries({ queryKey: siteAdminKeys.record(resource, id) })
	afterWrite(queryClient, resource)
	noteWrite({ kind: "blocked", reason: "A delete can't be undone." })
}

async function revert(queryClient: QueryClient, change: { id: number; resource: string | null }): Promise<void> {
	await siteAdminFetch(`changes/${change.id}/revert`, { method: "POST", body: {} })
	if (change.resource) afterWrite(queryClient, change.resource)
	else void queryClient.invalidateQueries({ queryKey: siteAdminKeys.all })
}

async function revertWholeBatch(queryClient: QueryClient, batch: string, resources: readonly string[]): Promise<void> {
	await siteAdminFetch(`changes/batch/${batch}/revert`, { method: "POST", body: {} })
	for (const resource of resources) afterWrite(queryClient, resource)
	if (resources.length === 0) void queryClient.invalidateQueries({ queryKey: siteAdminKeys.all })
}

/** History's Undo of a whole batch, as one (POST /site-admin/changes/batch/<id>/revert). */
export async function revertBatch(queryClient: QueryClient, batch: string, resources: readonly string[]): Promise<void> {
	await revertWholeBatch(queryClient, batch, resources)
	noteWrite({ kind: "blocked", reason: "Your last change was an Undo in History." })
}

/**
 * One field on many rows (POST /site-admin/<resource>/actions/set-field):
 * with `preview`, how many would change; else one batch of saves, noted for
 * Ctrl+Z as one.
 */
export async function setField(
	queryClient: QueryClient, resource: string, change: { ids: number[]; field: string; value: string | boolean; preview?: boolean },
): Promise<{ rows?: number; changing?: number; batch?: string | null; changed?: number }> {
	const answer = await siteAdminFetch<{ rows?: number; changing?: number; batch?: string | null; changed?: number }>(
		`${resource}/actions/set-field`, { method: "POST", body: change },
	)
	if (!change.preview) {
		afterWrite(queryClient, resource)
		if (answer.batch) noteWrite({ kind: "batch", batch: answer.batch, resources: [resource], label: `${answer.changed} rows` })
	}
	return answer
}

/** One of the Django admin's list actions on the ticked rows. It says which fields it changed, so it can't be undone. */
export async function runAction(queryClient: QueryClient, resource: string, name: string, ids: number[]): Promise<{ messages?: string[] }> {
	const answer = await siteAdminFetch<{ messages?: string[] }>(`${resource}/actions/${name}`, { method: "POST", body: { ids } })
	afterWrite(queryClient, resource)
	noteWrite({ kind: "blocked", reason: "A list action can't be undone." })
	return answer
}

/** The command bar's record search. */
/**
 * "Planned by" for the banners a page draws (the figures, FiguresLayer.tsx):
 * the Django admin list's own column, found by its name, for these ids. An
 * API whose list has no such column answers nothing, and no pill is drawn.
 */
export async function fetchPlannedBy(resource: string, ids: readonly string[], signal?: AbortSignal): Promise<Record<string, string>> {
	const list = await siteAdminFetch<AdminList>(`${resource}?id__in=${ids.join(",")}`, { signal })
	const at = list.columns.findIndex((column) => column.name === "planned_by")
	if (at < 0) return {}
	const wanted = new Set(ids)
	const answer: Record<string, string> = {}
	for (const row of list.rows) {
		const cell = row.cells[at]
		// Only the rows asked for: a server that ignored the filter must not label the wrong banner.
		if (wanted.has(String(row.id)) && (typeof cell === "string" || typeof cell === "number")) answer[String(row.id)] = String(cell)
	}
	return answer
}

export function searchRecords(query: string, signal?: AbortSignal): Promise<{ groups: SearchGroup[] }> {
	return siteAdminFetch(`search?q=${encodeURIComponent(query)}`, { signal })
}

/** History's Undo of one change (POST /site-admin/changes/<id>/revert). */
export async function revertChange(queryClient: QueryClient, change: { id: number; resource: string | null }): Promise<void> {
	await revert(queryClient, change)
	noteWrite({ kind: "blocked", reason: "Your last change was an Undo in History." })
}

/**
 * After a write, the page behind the editor redraws: the calculator's
 * catalogue, and every query that is not the admin's own (a PvP guide's event,
 * an Encyclopedia page), which the write already refreshed.
 */
export function refreshPageBehind(queryClient: QueryClient): void {
	void refreshCatalogueIfMounted()
	void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== ROOT })
}

/**
 * Ctrl+Z: undo this tab's last write (services/adminUndo.ts). Answers what to
 * tell the editor, or null when this tab has written nothing (the key then
 * does nothing at all); never throws.
 */
export async function undoLastWrite(queryClient: QueryClient): Promise<{ ok: boolean; message: string } | null> {
	const last = lastWrite()
	if (!last) return null
	if (anyUnsavedForm()) return { ok: false, message: "Save or discard your edits first." }
	if (last.kind === "blocked") return { ok: false, message: last.reason }
	try {
		if (last.kind === "batch") await revertWholeBatch(queryClient, last.batch, last.resources)
		else await revert(queryClient, last)
	} catch (failure) {
		return { ok: false, message: failure instanceof Error ? failure.message : "The undo failed." }
	}
	dropLastWrite()
	refreshPageBehind(queryClient)
	return { ok: true, message: `Undone: ${last.label}` }
}

/**
 * What saving `body` would change (POST /site-admin/<resource>/<id>/impact):
 * worked out on the server in memory, nothing written. Keyed by the body, so
 * an answer to an older draft is never shown for a newer one.
 */
export function useImpact(resource: string, id: number | null, body: SaveBody | null) {
	const key = body ? JSON.stringify({ fields: body.fields, inlines: body.inlines }) : ""
	return useQuery({
		queryKey: siteAdminKeys.impact(resource, id ?? 0, key),
		queryFn: ({ signal }) =>
			siteAdminFetch<ImpactAnswer>(`${resource}/${id}/impact`, {
				method: "POST",
				body: { fields: body?.fields ?? {}, inlines: body?.inlines ?? {} },
				signal,
			}),
		enabled: id !== null && body !== null,
		staleTime: 60 * 1000,
	})
}

/** What needs attention (site_admin/attention.py), only the checks this account may see. */
export function useAttention() {
	return useQuery({
		queryKey: siteAdminKeys.attention,
		queryFn: ({ signal }) => siteAdminFetch<AttentionAnswer>("attention", { signal }),
		staleTime: 60 * 1000,
	})
}

export function useDismissed(enabled: boolean) {
	return useQuery({
		queryKey: siteAdminKeys.dismissed,
		queryFn: ({ signal }) => siteAdminFetch<{ dismissed: DismissedRow[] }>("attention?dismissed=1", { signal }),
		enabled,
	})
}

/** The Discord bot's moments for the next 14 days. */
export function useBotPreview() {
	return useQuery({
		queryKey: siteAdminKeys.botPreview,
		queryFn: ({ signal }) => siteAdminFetch<{ moments: BotMoment[] }>("bot-preview", { signal }),
		staleTime: 5 * 60 * 1000,
	})
}

/** Mark one row of one check as fine. A write, so Ctrl+Z is told (and stops here). */
export async function dismissAttention(queryClient: QueryClient, check: string, objectId: number | string): Promise<void> {
	await siteAdminFetch(`attention/${check}/${objectId}`, { method: "POST", body: {} })
	void queryClient.invalidateQueries({ queryKey: siteAdminKeys.attention })
	noteWrite({ kind: "blocked", reason: "Ctrl+Z doesn't undo Mark as fine. Take it back under Show dismissed on Today." })
}

/** Take a "Mark as fine" back. */
export async function undismissAttention(queryClient: QueryClient, check: string, objectId: number | string): Promise<void> {
	await siteAdminFetch(`attention/${check}/${objectId}`, { method: "DELETE" })
	void queryClient.invalidateQueries({ queryKey: siteAdminKeys.attention })
	noteWrite({ kind: "blocked", reason: "Ctrl+Z doesn't undo that. Mark the row fine again instead." })
}

export interface PickResult {
	id: number
	label: string
	image: string | null
}

export function pickRecords(resource: string, query: string, signal?: AbortSignal): Promise<{ results: PickResult[] }> {
	return siteAdminFetch(`pick/${resource}?q=${encodeURIComponent(query)}`, { signal })
}

export interface LibraryImage {
	key: string
	name: string
	url: string
}

export function useImageFolder(prefix: string | undefined, enabled: boolean) {
	return useQuery({
		queryKey: [ROOT, "images", prefix ?? ""],
		queryFn: ({ signal }) =>
			siteAdminFetch<{ prefix: string; images: LibraryImage[]; available: boolean }>(
				`images?prefix=${encodeURIComponent(prefix ?? "")}`, { signal },
			),
		enabled: enabled && Boolean(prefix),
		staleTime: 60 * 1000,
	})
}

/** Upload a picture into its folder; answers its key, to pick, and its address. */
export async function uploadImage(prefix: string, file: File): Promise<{ key: string; url: string }> {
	const form = new FormData()
	form.append("prefix", prefix)
	form.append("file", file)
	const response = await fetch(`${API_URL}/site-admin/images`, { method: "POST", headers: authHeaders(), body: form })
	const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
	if (!response.ok) throw new SiteAdminError(response.status, body)
	return body as { key: string; url: string }
}
