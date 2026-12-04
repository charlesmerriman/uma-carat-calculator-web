/**
 * The cage a Lab script runs in (notes/data-lab-plan.md, PR 10, Design 2 "A
 * script proposes, the server decides"). The editor's JavaScript, often
 * written by an AI tool and pasted in unread, runs HERE and nowhere else:
 * never on the server, and never in the page.
 *
 * THE BOUNDARY is two things the browser enforces, not anything this file
 * deletes or wraps:
 *
 * 1. A frame with `sandbox="allow-scripts"` and nothing else. It has an
 *    OPAQUE ORIGIN: no cookies, no localStorage (so no sign-in token:
 *    services/authToken.ts stays its one owner), no way to read the page.
 * 2. The frame's own content security policy, `default-src 'none'` with only
 *    inline script and a blob Worker allowed: no network of any kind from the
 *    frame or from the Worker it starts (a blob Worker takes its maker's
 *    policy).
 *
 * The script itself runs in a Worker inside that frame, so a loop that never
 * ends blocks nothing; THE PAGE owns the kill: its timer removes the frame,
 * which ends the Worker with it. Nothing waits on the frame to stop itself.
 *
 * In: a copy of the snapshot's tables (structured clone, so not even a
 * shared object). Out: ONE message with the log, the shown tables and the
 * described changes. The page takes it only from this frame's window, and
 * treats every part of it as untrusted text and data (scriptChanges.ts
 * checks each change against the snapshot before anything is staged).
 *
 * Seen holding in Chrome and WebKit on 2026-12-03 (the plan's PR 10 notes
 * list what a hostile script tried). jsdom has no sandbox and no Worker, so
 * the unit tests cover the runtime and the checks, never the containment.
 */

import type { LabTable } from "../../../../services/labSnapshot"
import RUNTIME from "./scriptRuntime.js?raw"

/** How long a script may run before the page removes its frame. */
export const SCRIPT_TIMEOUT_MS = 10_000

/** One change a script described. Untrusted: every field is checked by `acceptScript`. */
export interface RawChange {
	resource?: unknown
	id?: unknown
	field?: unknown
	value?: unknown
}

export interface RawAdd {
	resource?: unknown
	id?: unknown
	fields?: unknown
}

/** One row a script reported with `flag`. Untrusted: `acceptFlags` checks it against the tables sent. */
export interface RawFlag {
	resource?: unknown
	id?: unknown
	why?: unknown
}

/** What the page asks a run to be. A check's changes are never read (scriptChecks.ts). */
export type CageMode = "script" | "check"

export interface ShownTable {
	title: string
	columns: string[]
	rows: string[][]
	/** How many rows the script showed; `rows` holds the first of them. */
	total: number
}

export interface CageResult {
	/** The script's own error, a syntax error, or the timeout. Null when it ran to its end. */
	error: string | null
	timedOut: boolean
	logs: string[]
	tables: ShownTable[]
	changes: RawChange[]
	adds: RawAdd[]
	flags: RawFlag[]
}

const POLICY = "default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:"

/** The lines the Worker's text holds before the editor's first line, for an error's line number. */
const PREFIX_LINES = RUNTIME.split("\n").length + 1

/**
 * The frame's whole page. Its script starts the Worker from text the page
 * sends, hands it the data, and passes the Worker's one answer up. `</script`
 * cannot appear in it: the editor's script never enters this document, only
 * the Worker's blob.
 */
const FRAME = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><script>
"use strict";
addEventListener("message", function start(event) {
	if (event.source !== parent) return;
	removeEventListener("message", start);
	var done = function (answer) { parent.postMessage({ cage: "done", answer: answer }, "*"); };
	try {
		var worker = new Worker(URL.createObjectURL(new Blob([event.data.code], { type: "text/javascript" })));
		worker.onmessage = function (message) { done(message.data); };
		worker.onerror = function (error) {
			error.preventDefault();
			done({ error: String(error.message || "The script could not start."), line: error.lineno || 0 });
		};
		worker.postMessage({ tables: event.data.tables });
	} catch (error) {
		done({ error: "The script could not start: " + String(error && error.message || error) });
	}
});
parent.postMessage({ cage: "ready" }, "*");
</script>`

const text = (value: unknown, most: number) => (typeof value === "string" ? value.slice(0, most) : "")

/** The Worker's answer, cut down to the shapes and sizes the page will draw. Nothing in it is trusted. */
function tidy(answer: unknown): CageResult {
	const raw = (answer && typeof answer === "object" ? answer : {}) as Record<string, unknown>
	const list = (value: unknown, most: number): unknown[] => (Array.isArray(value) ? value.slice(0, most) : [])
	let error = typeof raw.error === "string" ? raw.error.slice(0, 2000) : null
	// A syntax error is reported against the Worker's whole text: say the editor's own line.
	if (error && typeof raw.line === "number" && raw.line > PREFIX_LINES) error = `Line ${raw.line - PREFIX_LINES}: ${error}`
	return {
		error,
		timedOut: false,
		logs: list(raw.logs, 500).map((line) => text(line, 2000)),
		tables: list(raw.tables, 20).map((item) => {
			const shown = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
			const rows = list(shown.rows, 500).map((row) => list(row, 30).map((cell) => text(cell, 500)))
			return {
				title: text(shown.title, 200),
				columns: list(shown.columns, 30).map((column) => text(column, 100)),
				rows,
				total: typeof shown.total === "number" && Number.isFinite(shown.total) ? shown.total : rows.length,
			}
		}),
		changes: list(raw.changes, 20_000) as RawChange[],
		adds: list(raw.adds, 2_000) as RawAdd[],
		flags: list(raw.flags, 2_000) as RawFlag[],
	}
}

/**
 * Run a script over a copy of these tables. Always answers (never throws):
 * a script that fails, never ends or never answers is a result with `error`.
 */
export function runInCage(source: string, tables: readonly LabTable[], timeoutMs = SCRIPT_TIMEOUT_MS, mode: CageMode = "script"): Promise<CageResult> {
	return new Promise((resolve) => {
		const frame = document.createElement("iframe")
		frame.setAttribute("sandbox", "allow-scripts")
		frame.setAttribute("aria-hidden", "true")
		frame.tabIndex = -1
		frame.style.display = "none"
		frame.srcdoc = FRAME

		let settled = false
		const finish = (result: CageResult) => {
			if (settled) return
			settled = true
			window.clearTimeout(timer)
			window.removeEventListener("message", listen)
			// Removing the frame ends its Worker, whatever the Worker is doing.
			frame.remove()
			resolve(result)
		}
		const empty = { logs: [], tables: [], changes: [], adds: [], flags: [] }
		const timer = window.setTimeout(
			() => finish({ ...empty, error: `Stopped after ${Math.round(timeoutMs / 1000)} seconds. A loop in it never ends.`, timedOut: true }),
			timeoutMs,
		)
		const listen = (event: MessageEvent) => {
			// Only this frame's own window. Its origin is opaque ("null"), so the window is the check.
			if (event.source !== frame.contentWindow) return
			const message = event.data as { cage?: unknown; answer?: unknown } | null
			if (message?.cage === "ready") {
				// The editor's script follows the runtime as a function the runtime calls once the data arrives.
				// The mode rides on the last line, so the lines before the editor's own stay where an error's line number expects them.
				const code = `${RUNTIME}\n__run(async function () {\n${source}\n}, ${JSON.stringify(mode)})`
				frame.contentWindow?.postMessage({ code, tables }, "*")
			} else if (message?.cage === "done") {
				finish(tidy(message.answer))
			}
		}
		window.addEventListener("message", listen)
		document.body.append(frame)
	})
}
