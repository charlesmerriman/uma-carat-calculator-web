/**
 * Opening the command bar from somewhere other than its key. Ctrl+K is the
 * command bar's own (CommandBar.tsx); the admin bar's Find button asks through
 * this. An event and not a shared store: one sender, one listener, no state to
 * keep in step.
 */

/** The event CommandBar.tsx listens for. */
export const OPEN_COMMAND_BAR = "admin-command-bar:open"

/** Open the command bar (the admin bar's Find button). */
export function openCommandBar(): void {
	document.dispatchEvent(new Event(OPEN_COMMAND_BAR))
}
