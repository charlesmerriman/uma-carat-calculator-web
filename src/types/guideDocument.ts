/**
 * A PvP guide as the site's editor reads and writes it: ONE document, the
 * guide's tables with catalogue ids where the public route embeds objects
 * (backend/docs/api-reference.md, "PvP guide editor"; the server side is
 * calculatorapi/pvp_guide_document.py).
 *
 * Order is position: the client never sends `order` on a row, and the server
 * writes it from the array index. The one exception is a deck slot's `order`
 * (0 is the card, 1 and up an alternative under it), which says what the row
 * is, not where it sits.
 */

import type { PvpEventKind } from "../utils/pvpEvent"
import type { GuideVisibility, PvpSkillCategory, PvpStyle } from "./pvpGuide"

export interface GuideStatRow {
	style: PvpStyle
	label: string
	speed: string
	stamina: string
	power: string
	guts: string
	wit: string
	footnote: string
}

export interface GuideTeamCompRow {
	text: string
	note: string
}

export interface GuideUmaRow {
	/** Never "everyone". */
	style: PvpStyle
	uma: number
	stars: number
	role: string
	note: string
}

export interface GuideSkillRow {
	style: PvpStyle
	category: PvpSkillCategory
	/** 0 (take first) to 4, or null for no tier. */
	tier: number | null
	skill: number
	note: string
}

export interface GuideStyleNoteRow {
	style: PvpStyle
	/** Markdown. */
	body: string
}

export interface GuideSlotRow {
	/** 1 to 6. */
	slot: number
	/** 0 the card, 1 and up an "or" alternative in the same slot. */
	order: number
	is_borrow: boolean
	support_card: number | null
	note: string
	/**
	 * The least limit break the guide recommends, 0 to 4 (4 is MLB); null when
	 * it doesn't say. Only on a row with a card. Optional: a document from
	 * before the field (an older draft) has none.
	 */
	limit_break?: number | null
}

export interface GuideDeckRow {
	/** The server's id, or null for a deck not saved yet. */
	id: number | null
	style: PvpStyle
	label: string
	note: string
	/**
	 * The gold box. Optional: a revision saved before it existed has none,
	 * and the server saves a missing one as false.
	 */
	is_highlighted?: boolean
	slots: GuideSlotRow[]
}

/** The sections, in the document's order. */
export type GuideSection =
	| "stat_configs"
	| "team_comps"
	| "uma_recommendations"
	| "skill_recommendations"
	| "style_notes"
	| "decks"

export interface GuideDocument {
	id: number
	/** The concurrency token: sent back with every save, bumped by every write. */
	version: number
	event_type: "champions_meeting" | "league_of_heroes"
	event: number
	/** Shown, never saved with the document: PATCH /pvp-guides/<id> sets them. */
	visibility: GuideVisibility
	tools_public: boolean
	updated_at: string
	scenario: number | null
	style_ranking: string
	short_description: string
	meta_analysis: string
	under_construction: boolean
	/** Notes for editors, never shown on the site. */
	admin_comments: string
	stat_configs: GuideStatRow[]
	team_comps: GuideTeamCompRow[]
	uma_recommendations: GuideUmaRow[]
	skill_recommendations: GuideSkillRow[]
	style_notes: GuideStyleNoteRow[]
	decks: GuideDeckRow[]
}

/** The body of a save: the document minus what the server owns. */
export type GuideDocumentPut = Omit<GuideDocument, "id" | "event_type" | "event" | "visibility" | "tools_public" | "updated_at">

/** One problem with a document, where it is ("decks[2].slots[5].note", "" for the whole). */
export interface EditorError {
	path: string
	message: string
}

export interface EditableGuideRow {
	id: number
	kind: PvpEventKind
	event: number
	name: string
	visibility: GuideVisibility
	tools_public: boolean
	version: number
	updated_at: string
	filled: PvpStyle[]
}

export interface EditableEvent {
	kind: PvpEventKind
	event: number
	name: string
}

/** GET /pvp-guides/editable. */
export interface EditableList {
	guides: EditableGuideRow[]
	events: EditableEvent[]
}

// "sheet" stays for history: revisions saved by "Load from the sheet", which was
// removed on 2026-12-04 when the site stopped reading the Google Sheet.
export type RevisionSource =
	| "site" | "admin" | "sheet" | "copy" | "track_greens" | "restore" | "publish" | "unpublish"

// ── A player's own guide (community guides) ───────────────────────────────

/**
 * A working copy as the writer's editor reads it (backend
 * guide_gallery.document_payload): the site editor's document, so every
 * section's editor works on it unchanged, plus what only a player's guide
 * has. `visibility` is always "private", `admin_comments` always "".
 * `title` saves with the document.
 */
export interface CommunityGuideDocument extends GuideDocument {
	kind: PvpEventKind
	title: string
	/** Its post's public id, or null while it isn't posted. */
	post: string | null
	/** Posted, and edited since: "Update my post" has something to send. */
	changed_since_posted: boolean
}

/** One of the writer's working copies, in "My guides". */
export interface MyGuideRow {
	id: number
	kind: PvpEventKind
	event: number
	title: string
	version: number
	updated_at: string
	post: string | null
	changed_since_posted: boolean
}

export interface MyGuidesList {
	guides: MyGuideRow[]
	/** How many one person may hold for one event. */
	cap: number
	can_write: boolean
}

/** One row of GET /pvp-guides/<id>/revisions. */
export interface RevisionRow {
	number: number
	saved_at: string
	/** The author's handle, or null when the account is gone. Never a display name. */
	by: string | null
	is_you: boolean
	source: RevisionSource
	counts: Partial<Record<GuideSection, number>>
}

// ── The changelog, as an editor is told it ────────────────────────────────

/** One line of an entry. `key` names it to the API and means nothing here. */
export interface ChangelogLine {
	key: string
	/** What readers get: an editor's wording, else the automatic one. */
	text: string
	automatic: string
	/** Deleted: still listed here, never sent to a reader. */
	hidden: boolean
}

/** One sitting of edits (GET /pvp-guides/<id>/changelog). */
export interface ChangelogEntry {
	id: number
	changed_at: string
	/** "internal": made while the guide was Private or under construction, for editors only. */
	audience: "public" | "internal"
	is_hidden: boolean
	lines: ChangelogLine[]
}

/** The body of PATCH /pvp-guides/<id>/changelog/<entry>. */
export interface ChangelogChange {
	/** A blank text brings the automatic wording back. */
	reword?: { key: string; text: string }
	hide?: string[]
	show?: string[]
	is_hidden?: boolean
}
