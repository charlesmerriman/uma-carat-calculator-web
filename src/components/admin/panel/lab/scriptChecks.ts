/**
 * A script run as a CHECK (notes/data-lab-plan.md, PR 13): it reads the data
 * and reports rows with `flag(row, why)`. A check saved for the team runs in
 * every editor's browser when Checks opens, without anyone pressing Run, so
 * what it can do is decided HERE, by the page, and by nothing the script says.
 *
 * WHY THE PAGE AND NOT THE RUNTIME. In check mode the runtime's `set` and
 * `add` throw, but that only words the mistake for the author: a script
 * shares the Worker's scope with the runtime's lists and can fill them
 * itself. So this module never reads a check's `changes` or `adds` at all.
 * `runCheck` hands back flags, the log and the time taken; nothing here
 * imports the staging store or `acceptScript`, and a test forges an answer
 * full of changes to see the store stay empty.
 *
 * A flag is as untrusted as a change: it is kept only when its table and id
 * are a row the page itself sent, the name shown is that row's own label, and
 * the script's note is cut to a fixed length and drawn as text.
 */

import type { LabTable } from "../../../../services/labSnapshot"
import type { CheckItem } from "./checks"
import { SCRIPT_TIMEOUT_MS, runInCage, type CageResult } from "./scriptCage"

/** The longest note a flag keeps. */
const NOTE_MAX = 300
/** The most rows one check lists. */
const FLAGS_MAX = 500

export interface Flagged {
	items: CheckItem[]
	/** Flags that named a row the page did not send, or came after the cap. Counted, never drawn. */
	left: number
}

export interface CheckRun extends Flagged {
	/** The script's own error or the stop, in its words. Null when it ran to its end. */
	error: string | null
	timedOut: boolean
	/** How long the run took, as the page's clock saw it. */
	ms: number
	logs: string[]
}

/** The flags of a run that name a real row, each as a Checks item. One item per row: a second flag adds its note. */
export function acceptFlags(result: Pick<CageResult, "flags">, tables: readonly LabTable[]): Flagged {
	const byKey = new Map<string, CheckItem>()
	let left = 0
	for (const flag of result.flags) {
		const table = typeof flag.resource === "string" ? tables.find((item) => item.resource === flag.resource) : undefined
		const row = table && typeof flag.id === "number" ? table.rows.find((item) => item.id === flag.id) : undefined
		if (!table || !row) {
			left += 1
			continue
		}
		const note = typeof flag.why === "string" ? flag.why.slice(0, NOTE_MAX) : ""
		const key = `${table.resource}:${row.id}`
		const held = byKey.get(key)
		if (held) {
			if (note && !held.note.includes(note)) held.note = `${held.note}${held.note ? " " : ""}${note}`.slice(0, NOTE_MAX)
		} else if (byKey.size < FLAGS_MAX) {
			byKey.set(key, { resource: table.resource, id: row.id, label: row.label, note })
		} else {
			left += 1
		}
	}
	return { items: [...byKey.values()], left }
}

/** Run a script as a check over these tables. Always answers; what it tried to change is not in the answer. */
export async function runCheck(source: string, tables: readonly LabTable[], timeoutMs = SCRIPT_TIMEOUT_MS): Promise<CheckRun> {
	const started = performance.now()
	const result = await runInCage(source, tables, timeoutMs, "check")
	const ms = performance.now() - started
	return { ...acceptFlags(result, tables), error: result.error, timedOut: result.timedOut, ms, logs: result.logs }
}

let line: Promise<unknown> = Promise.resolve()

/** `runCheck`, one at a time across the page: the team's checks never run side by side. */
export function runCheckInTurn(source: string, tables: readonly LabTable[]): Promise<CheckRun> {
	const mine = line.then(() => runCheck(source, tables))
	line = mine.catch(() => undefined)
	return mine
}

/** "0.4 s": how long a check took. Most take a few milliseconds, which "0.0 s" would misstate. */
export function tookText(ms: number): string {
	return ms < 100 ? "under 0.1 s" : `${(ms / 1000).toFixed(1)} s`
}
