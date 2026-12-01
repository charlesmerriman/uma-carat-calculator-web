/**
 * Admin mode's keys (notes/admin-mode-plan.md, PR 9), and the ONE test of
 * whether a key press is Admin mode's at all:
 *
 *   E        open the target under the pointer (AdminLayer)
 *   J / K    the next / previous record of the same kind on the page
 *            (AdminLayer), or in the list the panel's record page was opened
 *            from (RecordPage)
 *   Escape   close the editor card (EditorCard)
 *   Ctrl+Z   undo this tab's last write; Cmd+Z on a Mac (AdminUndoKey)
 *
 * None of them fires while the person is typing (any input, text box, select
 * or editable text), while a dialog is open, or mid-composition (an IME), so
 * a letter typed into a field is only ever a letter, and Ctrl+Z in a field is
 * the browser's own undo of the typing.
 */

const TYPING = "input, textarea, select, [contenteditable]:not([contenteditable='false'])"

function typingOrDialog(event: KeyboardEvent): boolean {
	if (event.isComposing || event.defaultPrevented) return true
	if (event.target instanceof Element && event.target.closest(TYPING)) return true
	return document.querySelector("dialog[open]") !== null
}

/** A bare key meant for Admin mode, lower-cased ("e", "j", "Escape"), or null. */
export function adminKey(event: KeyboardEvent): string | null {
	if (event.ctrlKey || event.metaKey || event.altKey || typingOrDialog(event)) return null
	return event.key.length === 1 ? event.key.toLowerCase() : event.key
}

/** Ctrl+Z or Cmd+Z, not Shift (redo), not while typing. */
export function isUndoKey(event: KeyboardEvent): boolean {
	return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey
		&& event.key.toLowerCase() === "z" && !typingOrDialog(event)
}
