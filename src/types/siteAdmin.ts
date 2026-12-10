/**
 * Admin mode's API shapes (backend views/site_admin.py; api-reference "Admin
 * mode"), written from real answers: src/__tests__/fixtures/siteAdmin/ holds
 * them, dumped from the engine, and the tests read them, so a renamed key
 * fails a test instead of a screen.
 *
 * Values cross in the change trail's format both ways: a foreign key is its
 * id, a many-to-many a list of ids, a picture its storage key, a date
 * "2026-12-01", a date and time ISO 8601 in UTC, a decimal a string.
 */

export type FieldType =
	| "text" | "textarea" | "slug" | "url" | "email"
	| "integer" | "number" | "boolean"
	| "date" | "datetime" | "time"
	| "choice" | "one" | "many"
	| "image" | "file" | "json"
	/** A JSON list of {label, url} (a record's other sources), drawn as rows. */
	| "links"
	| "display"

/** A value as the API sends and takes it. */
export type WireValue = string | number | boolean | null | WireValue[] | { [key: string]: WireValue }

export interface FieldSchema {
	name: string
	type: FieldType
	label: string
	help: string
	required: boolean
	/** Shown, never edited here: read-only on the Django admin's page too. */
	locked: boolean
	max_length?: number
	min_value?: number | string
	max_value?: number | string
	/** [value, label] pairs, for a choice, or a foreign key to a small table. */
	choices?: Array<[WireValue, string]>
	/** The resource a foreign key's picker searches (/site-admin/pick/<resource>). */
	resource?: string
	/** "app.model" of a foreign key's table: its key in a record's `refs`. */
	model?: string
	/** A picture's library folder ("umas/"). */
	folder?: string
	/** Whether a picture can be picked from the library on the site. */
	pickable?: boolean
}

/** One source link of a banner window, CM or LoH (models/source_notes.py). */
export interface SourceLink {
	label: string
	url: string
}

/** A read-only cell: a value, a picture, or nothing. */
export type DisplayValue = string | number | boolean | { image: string } | null

export interface LayoutSection {
	title: string
	description: string
	fields: string[]
	/**
	 * The fields that open a new line in the form: the first field of each
	 * row the Django admin's fieldset groups (JP's dates under Global's).
	 * Absent from an older API, which reads as none.
	 */
	row_starts?: string[]
	/**
	 * Its own tab in the editor window: the Django admin's fieldset says so
	 * (the `site-tab` class). Absent from an API older than the overhaul's,
	 * which reads as "no".
	 */
	tab?: boolean
}

export interface InlineSchema {
	prefix: string
	label: string
	model: string
	resource: string | null
	fields: FieldSchema[]
	can_add: boolean
	can_change: boolean
	can_delete: boolean
	min_num: number
	max_num: number
}

export interface InlineRow {
	id: number
	label: string
	values: Record<string, WireValue>
	display: Record<string, DisplayValue>
}

export interface RefEntry {
	label: string
	image: string | null
}

export interface ChangeEntry {
	id: number
	at: string
	by: string | null
	is_you: boolean
	source: "site" | "django" | "import"
	action: string
	resource: string | null
	object_id: string
	label: string
	note: string
	before: Record<string, WireValue>
	after: Record<string, WireValue>
	rows: Array<{ model: string; id: string; op: "add" | "change" | "delete"; label: string; before: Record<string, WireValue>; after: Record<string, WireValue> }>
	batch: string | null
	reverts: number | null
	undo_blocked: string
	/** Each changed field's name as the Django admin words it (the overhaul's API). Absent: the key is tidied instead. */
	labels?: Record<string, string>
}

/** One record as the editor needs it (GET /site-admin/<resource>/<id>, or /new). */
export interface AdminRecord {
	resource: string
	id: number | null
	label: string
	layout: LayoutSection[]
	fields: Record<string, FieldSchema>
	values: Record<string, WireValue>
	display: Record<string, DisplayValue>
	inlines: InlineSchema[]
	rows: Record<string, InlineRow[]>
	refs: Record<string, Record<string, RefEntry>>
	can: { change: boolean; delete: boolean }
	/** Absent on the add form. */
	version?: string
	changes?: ChangeEntry[]
	/** A window's, CM's or LoH's saved links, JP and Global first. */
	sources?: SourceLink[]
	/** A save's answer only: the trail row it wrote (null: it changed nothing). Ctrl+Z undoes it. */
	saved_change?: number | null
}

export interface ListColumn {
	name: string
	label: string
	sortable: boolean
	order_index: number
}

export interface ListFilterChoice {
	label: string
	/** The query string that applies it ("?banner_category__exact=standard"). */
	query: string
	selected: boolean
}

export interface AdminList {
	resource: string
	columns: ListColumn[]
	/** `sources` only on a table with source links. */
	rows: Array<{ id: number; label: string; cells: DisplayValue[]; sources?: SourceLink[] }>
	count: number
	total: number
	page: number
	pages: number
	search: boolean
	query: string
	filters: Array<{ title: string; choices: ListFilterChoice[] }>
	editable: string[]
	/** The needs-attention check this list shows (`?attention=<key>`), or null. */
	attention?: string | null
}

/** Where one dated row lands: its effective dates, and whether they are a prediction. */
export interface ImpactDates {
	start: string | null
	end: string | null
	predicted: boolean
}

/** What a save would change (POST /site-admin/<resource>/<id>/impact), nothing written. */
export interface ImpactAnswer {
	/** Every banner window, CM and LoH whose dates would move. */
	dates: Array<{ resource: string; id: number; label: string; before: ImpactDates; after: ImpactDates }>
	/** The Discord bot's posts that would move; `claimed`: already posted, never again. */
	bot: Array<{ key: string; kind: string; milestone: string; name: string; before: string | null; after: string | null; claimed: boolean }>
	/** The inline rows the save removes, and what goes with them. */
	removes: DeletePreview | null
	notes: string[]
}

/** Fields every needs-attention check has (GET /site-admin/attention). */
interface AttentionCheckBase {
	key: string
	resource: string
	/** "Banner windows with no picture" */
	title: string
	/** One record's line: "No picture" */
	issue: string
	count: number
	can_dismiss: boolean
	/** Whether it is about something soon, or can wait (the overhaul's API). Absent: Today lists one group. */
	urgency?: "soon" | "backlog"
}

/** A check of records, listed in the Library as `?attention=<key>`. */
export interface AttentionRecordsCheck extends AttentionCheckBase {
	kind: "records"
	/** `global_start`/`global_end`: the dates the game files have (window-global-dates-known). */
	items: Array<{ id: number; label: string; global_start?: string | null; global_end?: string | null }>
}

/** Cards in the game snapshot no row holds: each opens a prefilled add. */
export interface AttentionMissingCheck extends AttentionCheckBase {
	kind: "missing"
	/** `existing`: a row with no game id whose name fits (a hint: several outfits share a name). */
	items: Array<{ game_id: number; name: string; existing: { id: number; label: string } | null }>
}

export type AttentionCheck = AttentionRecordsCheck | AttentionMissingCheck

export interface AttentionAnswer {
	checks: AttentionCheck[]
	built_at: string
}

/** A row marked fine (GET /site-admin/attention?dismissed=1). */
export interface DismissedRow {
	check: string
	title: string
	resource: string | null
	object_id: string
	label: string
	by: string | null
	at: string
}

/** One of the Discord bot's moments (GET /site-admin/bot-preview). */
export interface BotMoment {
	key: string
	kind: string
	milestone: string
	name: string
	at: string
	predicted: boolean
	/** The bot already took this post's key: it won't post it again. */
	claimed: boolean
}

/** The command bar's record search (GET /site-admin/search?q=), one group per table. */
export interface SearchGroup {
	resource: string
	label: string
	section: string | null
	/** `image`: the row's own picture (the overhaul's API); absent from an older one. */
	results: Array<{ id: number; label: string; image?: string | null }>
}

export interface ChangePage {
	results: ChangeEntry[]
	page: number
	pages: number
	count: number
}

export interface DeletePreview {
	counts: Array<{ label: string; count: number }>
	total: number
	others: number
	players: number
	protected: string[]
	blocked: string[]
}

/** The body of a save (POST or PATCH /site-admin/<resource>[/<id>]). */
export interface SaveBody {
	version?: string
	fields?: Record<string, WireValue>
	inlines?: Record<string, { change?: Array<{ id: number; fields: Record<string, WireValue> }>; add?: Array<{ fields: Record<string, WireValue> }>; delete?: number[] }>
	confirm_removals?: number
}

/**
 * One edit, the value every save goes through (`publish` in
 * services/siteAdminQueries.ts): the record and the changes. The preview
 * overlay and the changes tray (later PRs) read and hold these, so neither is
 * a second way to save.
 */
export interface AdminEdit {
	resource: string
	/** null: a new record. */
	id: number | null
	body: SaveBody
}
