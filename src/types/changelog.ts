/**
 * Changelog (patch notes) types.
 *
 * These mirror the /changelog API shape. Each entry is one dated patch note. Its
 * words are its `notes`; an entry from before 2026-12-31 has none, and its words
 * are its `changes`, each tagged with a category.
 */

/** The kind of change a line of an older entry describes. */
export type ChangeCategory = "added" | "fixed" | "changed"

export interface ChangelogChange {
	id: number
	category: ChangeCategory
	text: string
	/** Author-set display order within an entry (lower shows first). */
	order: number
}

/** A picture in an entry's notes, as its file is. */
export interface ChangelogPicture {
	/** Its address on the API's server, "/static/...". */
	src: string
	width: number
	height: number
}

export interface ChangelogEntry {
	id: number
	/** What names it in a link, /changelog#v3.5: its version, else its key, else its id. */
	anchor: string
	title: string
	/** Optional short version label (e.g. "v1.2"); empty string when unset. */
	version: string
	/** ISO date string, e.g. "2026-07-16". */
	date: string
	/** The words, in the few marks of Markdown ChangelogNotes draws. "" on an older entry. */
	notes: string
	/** The pictures the notes name, by file name. Missing when there are none; one the notes name that isn't here is not drawn. */
	pictures?: Record<string, ChangelogPicture>
	/** Draw these only when there are no `notes` (the API flattens those in here for older pages). */
	changes: ChangelogChange[]
}
