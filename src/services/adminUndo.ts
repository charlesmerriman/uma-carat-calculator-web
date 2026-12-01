/**
 * Ctrl+Z in Admin mode (notes/admin-mode-plan.md, PR 9): undo THIS TAB'S last
 * write, and never one before it.
 *
 * Every write the tab makes is noted here, in order, by the one module that
 * sends writes (services/siteAdminQueries.ts):
 *
 *   a save       the trail row it wrote (`saved_change` in the answer); the
 *                key reverts exactly that row. A save that changed nothing
 *                wrote no row and notes nothing.
 *   a batch      (a tool's batch, a set-field over many rows) its batch id;
 *                the key undoes the whole batch as one (PR 12).
 *   anything else a BLOCKER with its reason: a delete, a list action, an
 *                Undo from History, Mark as fine.
 *
 * A blocker stays on top: pressing the key again says the same thing rather
 * than reaching past it to an older save, which would undo something the
 * editor is no longer thinking about. A save the server won't undo (an add, a
 * save that removed rows) is noted as a change anyway, and the server's
 * refusal says why: its own words, so they live in one place.
 *
 * The key also refuses while any open form holds unsaved edits: an undo
 * rewrites the record under the form.
 *
 * Per tab and in memory only: a reload starts empty, as a text editor's undo
 * does. Signing out clears it (adminModeStore.clearAdminFlags).
 */

export type UndoEntry =
	| { kind: "change"; id: number; resource: string; label: string }
	| { kind: "batch"; batch: string; resources: string[]; label: string }
	| { kind: "blocked"; reason: string }

/** Enough for a session; the oldest go first. */
const MAX_ENTRIES = 50

const entries: UndoEntry[] = []
const unsavedForms = new Set<symbol>()

export function noteWrite(entry: UndoEntry): void {
	entries.push(entry)
	if (entries.length > MAX_ENTRIES) entries.shift()
}

/** The tab's last write, without taking it. */
export function lastWrite(): UndoEntry | undefined {
	return entries[entries.length - 1]
}

/** Called once the last write is undone. */
export function dropLastWrite(): void {
	entries.pop()
}

/** A form says whether it holds unsaved edits (RecordForm, by its own token). */
export function setFormUnsaved(token: symbol, unsaved: boolean): void {
	if (unsaved) unsavedForms.add(token)
	else unsavedForms.delete(token)
}

export function anyUnsavedForm(): boolean {
	return unsavedForms.size > 0
}

export function clearAdminUndo(): void {
	entries.length = 0
	unsavedForms.clear()
}
