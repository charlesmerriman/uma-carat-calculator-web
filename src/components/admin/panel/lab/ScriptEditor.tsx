/**
 * The script editor (notes/data-lab-plan.md, PR 10): CodeMirror 6, for line
 * numbers, JavaScript colours, bracket matching, and the script API's names
 * and the loaded tables' field names offered as they are typed.
 *
 * A chunk of its own (LabScripts loads it lazily), so the Lab's other tools
 * do not carry an editor. Until it arrives, and wherever it cannot load,
 * LabScripts draws a plain text box that does the same job.
 *
 * It only EDITS text. It never runs anything: Run is LabScripts' button, and
 * the script runs in the cage (scriptCage.ts).
 *
 * Colours are the admin theme's own variables, so it follows every site
 * theme, light and dark, without a theme of its own.
 */

import { useEffect, useRef } from "react"
import { completeFromList, type Completion } from "@codemirror/autocomplete"
import { javascript, javascriptLanguage } from "@codemirror/lang-javascript"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { Prec } from "@codemirror/state"
import { keymap } from "@codemirror/view"
import { tags } from "@lezer/highlight"
import { EditorView, basicSetup } from "codemirror"

export interface ScriptEditorProps {
	value: string
	onChange: (value: string) => void
	/** Ctrl+Enter. */
	onRun: () => void
	/** Field names of the loaded tables, offered beside the script API's own. */
	fields: readonly string[]
}

/** The script API (scriptRuntime.js), as the completion list writes it. */
const API: readonly Completion[] = [
	{ label: "table", type: "function", detail: '("Banner timelines")', info: "Every row of a table" },
	{ label: "add", type: "function", detail: '("Table", { ... })', info: "Stage a new record" },
	{ label: "changes", type: "function", detail: "()", info: "What is staged so far" },
	{ label: "show", type: "function", detail: '(rows, "title")', info: "Print rows as a table" },
	{ label: "log", type: "function", detail: "(...)", info: "Print a line" },
	{ label: "rows", type: "function", detail: "(text)", info: "Pasted text to rows of cells" },
	{ label: "date", type: "function", detail: '("2027/5/1")', info: "A Date at 00:00 UTC" },
	{ label: "at", type: "function", detail: '("2027/5/1", "22:00:00")', info: "A Date at a UTC time" },
	{ label: "addDays", type: "function", detail: "(date, 3)", info: "A Date moved by whole days" },
	{ label: "DAYS", type: "function", detail: "(end, start)", info: "Days between two dates" },
	{ label: "days", type: "function", detail: "(start, end)", info: "Days between two dates" },
	{ label: "ROUND", type: "function", detail: "(x, places)" },
	{ label: "SUM", type: "function", detail: "(...)" },
	{ label: "IF", type: "function", detail: "(test, yes, no)" },
	{ label: "set", type: "method", detail: "({ field: value })", info: "Stage a change to a row" },
]

const COLOURS = HighlightStyle.define([
	{ tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword], color: "var(--color-admin)", fontWeight: "600" },
	{ tag: [tags.string, tags.special(tags.string)], color: "var(--admin-ok)" },
	{ tag: [tags.number, tags.bool, tags.null], color: "var(--admin-warn)" },
	{ tag: [tags.comment, tags.lineComment, tags.blockComment], color: "var(--admin-ink-3)", fontStyle: "italic" },
	{ tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: "var(--admin-ink)", fontWeight: "600" },
	{ tag: [tags.propertyName, tags.variableName], color: "var(--admin-ink)" },
	{ tag: tags.invalid, color: "var(--admin-bad)" },
])

const LOOK = EditorView.theme({
	"&": { color: "var(--admin-ink)", backgroundColor: "transparent", fontSize: "0.84rem" },
	"&.cm-focused": { outline: "2px solid var(--color-admin)", outlineOffset: "-2px" },
	".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", lineHeight: "1.5", minHeight: "22rem", maxHeight: "36rem" },
	".cm-content": { caretColor: "var(--admin-ink)", padding: "0.6rem 0" },
	".cm-cursor": { borderLeftColor: "var(--admin-ink)" },
	".cm-gutters": { backgroundColor: "transparent", color: "var(--admin-ink-3)", border: "0", borderRight: "1px solid var(--admin-line)" },
	".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--admin-tint)" },
	"&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": { backgroundColor: "var(--admin-tint)" },
	".cm-tooltip": { backgroundColor: "var(--admin-card)", color: "var(--admin-ink)", border: "1px solid var(--admin-line-strong)", borderRadius: "0.5rem" },
	".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "var(--admin-tint)", color: "var(--admin-ink)" },
	".cm-matchingBracket": { backgroundColor: "var(--admin-tint)", outline: "1px solid var(--color-admin)" },
})

const ScriptEditor = ({ value, onChange, onRun, fields }: ScriptEditorProps) => {
	const host = useRef<HTMLDivElement>(null)
	const view = useRef<EditorView | null>(null)
	// The latest callbacks, so the editor is built once and still calls today's.
	const calls = useRef({ onChange, onRun })
	useEffect(() => {
		calls.current = { onChange, onRun }
	})

	useEffect(() => {
		if (!host.current) return
		const words: Completion[] = [...API, ...fields.map((label) => ({ label, type: "property" }))]
		const made = new EditorView({
			parent: host.current,
			doc: value,
			extensions: [
				Prec.highest(keymap.of([{ key: "Mod-Enter", run: () => { calls.current.onRun(); return true } }])),
				basicSetup,
				javascript(),
				javascriptLanguage.data.of({ autocomplete: completeFromList(words) }),
				syntaxHighlighting(COLOURS),
				LOOK,
				EditorView.contentAttributes.of({ "aria-label": "Script", spellcheck: "false", autocapitalize: "off" }),
				EditorView.updateListener.of((update) => {
					if (update.docChanged) calls.current.onChange(update.state.doc.toString())
				}),
			],
		})
		view.current = made
		return () => {
			made.destroy()
			view.current = null
		}
		// Built once: `value` after that arrives through the effect below, and the field names are the ones loaded when it opened.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	// The text changed from outside (a starter, a saved script): put it in.
	useEffect(() => {
		const held = view.current
		if (held && held.state.doc.toString() !== value) held.dispatch({ changes: { from: 0, to: held.state.doc.length, insert: value } })
	}, [value])

	return <div ref={host} className="lab-script__code" />
}

export default ScriptEditor
