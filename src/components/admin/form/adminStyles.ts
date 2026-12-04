/**
 * Admin mode's parts, by name: the classes every admin form, table, dialog and
 * window is built from. The rules are in `components/admin/admin.css`, written
 * on ROLES read from the theme (--admin-card, --admin-ink), never on fixed
 * colours, so one set of them draws every theme
 * (notes/admin-overhaul-plan.md, "Role tokens").
 *
 * Use these names. A one-off `gray-*` class on an admin surface is how the
 * editor went see-through on the light themes (web #563).
 */

/** An input's look without its width, for a control that sizes to its content. */
export const ADMIN_FIELD = "admin-field"

export const ADMIN_INPUT = `w-full ${ADMIN_FIELD}`

/** "banner timelines" -> "Banner timelines": Django's names are lower case. */
export function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The everyday button: a raised key. */
export const ADMIN_BUTTON = "admin-btn"

/**
 * The one solid button of a surface (Save). `bg-brand text-black` is the
 * site's own solid button, which every theme already paints, so the admin's
 * Save is the site's Save and not a second design.
 */
export const ADMIN_PRIMARY = "admin-btn admin-btn--primary bg-brand text-black"

/** Admin blue: an action on the admin's own things (Publish, Apply to the picks). */
export const ADMIN_ACCENT = "admin-btn admin-btn--accent"

/** No face until the pointer is on it (Discard, Cancel, a header's icons). */
export const ADMIN_QUIET = "admin-btn admin-btn--quiet"

export const ADMIN_DANGER = "admin-btn admin-btn--danger"

/** Added to any button: a row's own (Undo, Open). */
export const ADMIN_SMALL = "admin-btn--sm"

/** Added to any button that is an icon alone (give it an aria-label and a title). */
export const ADMIN_ICON = "admin-btn--icon"

/** A surface: the editor, a panel card. */
export const ADMIN_CARD = "admin-card"

/** One step below a card: a row inside it, a tray. */
export const ADMIN_WELL = "admin-well"

/** A key on the keyboard. */
export const ADMIN_KBD = "admin-kbd"

type Tone = "ok" | "warn" | "bad" | "accent"

/** A state, said once: Confirmed (ok), Predicted (warn), Not saved (bad), Running now (accent). */
export function adminChip(tone?: Tone): string {
	return tone ? `admin-chip admin-chip--${tone}` : "admin-chip"
}

/** A number beside a word: rows in a table (plain), things to look at (warn), changes waiting (accent). */
export function adminCount(tone?: "warn" | "accent"): string {
	return tone ? `admin-count admin-count--${tone}` : "admin-count"
}
