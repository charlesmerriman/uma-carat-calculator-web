/** Admin mode's control recipes, shared by its form, tables and dialogs. */

/** An input's look without its width, for a control that sizes to its content. */
export const ADMIN_FIELD =
	"rounded-md border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 placeholder:text-gray-500 focus:border-admin focus:outline-none disabled:opacity-60"

export const ADMIN_INPUT = `w-full ${ADMIN_FIELD}`

/** "banner timelines" -> "Banner timelines": Django's names are lower case. */
export function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1)
}

export const ADMIN_BUTTON =
	"inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-600 px-3 py-1.5 text-sm font-medium text-gray-200 transition hover:border-gray-500 hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"

export const ADMIN_PRIMARY =
	"inline-flex items-center justify-center gap-1.5 rounded-md border border-brand bg-brand px-3 py-1.5 text-sm font-semibold text-black transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"

export const ADMIN_DANGER =
	"inline-flex items-center justify-center gap-1.5 rounded-md border border-red-500/70 px-3 py-1.5 text-sm font-medium text-red-500 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"

export const ADMIN_CARD = "rounded-xl border border-gray-700 bg-gray-800"
