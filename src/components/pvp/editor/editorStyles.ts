/**
 * The guide editor's own few looks. Everything else it draws is a shared piece
 * (pieces.css: btn, field, section-heading, field-label).
 */

/** A section of a tab: the reader's panel look, so the editor is the page. */
export const SECTION = "card-panel p-3"
export const SUBTLE = "text-xs text-gray-400"
/** The red line under a field the save refused. */
export const FIELD_ERROR = "mt-0.5 text-xs text-highlight"
/** An icon-only control in a row. */
export const ICON_BUTTON =
	"flex h-7 w-7 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-700 hover:text-gray-100 disabled:cursor-not-allowed disabled:bg-transparent disabled:text-gray-600"
