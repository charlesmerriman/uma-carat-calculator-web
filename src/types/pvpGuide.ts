/**
 * One event's PvP guide, as GET /pvp-guides/<kind>/<event_id> returns it.
 *
 * Mirrors backend/calculatorapi/views/pvp_guide.py. Every section is optional
 * and may be an empty array; the page skips a section with nothing in it. Rows
 * arrive sorted (by style in the order everyone, runaway, front, pace, late,
 * end, then each section's own rule), so the client never re-sorts.
 *
 * Text fields may hold `==highlight==` spans, which render red
 * (utils/remarkHighlight.ts for markdown, splitHighlights for one-line notes).
 */

import type { AptitudeKey } from "./pvpTeam"
import type { PortraitLayers } from "./portraitLayers"

/** A running style as a guide uses it. "everyone" is the whole team. */
export type PvpStyle = "everyone" | "runaway" | "front" | "pace" | "late" | "end"

/**
 * A tab of the guide's running-style strip: one style, or "all" of them on
 * one screen, the way the source sheet lays a guide out (the team, 2026-10-21).
 * Only the guide's tabs take "all"; a team's member is always one PvpStyle.
 */
export type PvpStyleTab = Exclude<PvpStyle, "everyone"> | "all"

/** How a guide groups its skills (backend PvpSkillCategory). `early_mid` and `late` are the team's of 2026-11-13. */
export type PvpSkillCategory = "acceleration" | "early_mid" | "late" | "speed" | "green" | "recovery" | "debuff" | "other"

/** Small embedded catalogue objects. Ids are the site's, not the game's. */
/** An uma a guide's text names as ((Uma name)): enough for her framed picture (the API's `uma_mentions`). */
export interface PvpUmaMention {
	id: number
	name: string
	portrait: string | null
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
}

export interface PvpUmaRef {
	id: number
	name: string
	image: string | null
	/** The borderless art, drawn in the site's frame (FramedUma). Optional for older fixtures. */
	portrait?: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	/**
	 * Its ten aptitudes, 1..8 (G..S) or null, as /pvp-catalogue sends them: the
	 * guide prints this course's distance and the row's style as letters.
	 * Optional: an older API answer and older fixtures have none.
	 */
	apt?: Partial<Record<AptitudeKey, number | null>> | null
	/**
	 * Her unique skill, or null: the course map lights it when her tile is
	 * hovered, with no catalogue fetch. Optional: older fixtures have none.
	 */
	unique?: { id: number; name: string; image: string | null } | null
}

export interface PvpSupportCardRef {
	id: number
	name: string
	image: string | null
	/** The frameless texture the deck frames itself (FramedCard); null until uploaded, absent from an older API. */
	image_borderless?: string | null
	card_type: string | null
	rarity: number | null
}

/**
 * Another version of a recommended skill: its white, gold or evolved form.
 * Derived by the API from the game data (same group, plus the evolution
 * link); a guide names ONE version per row and these ride along.
 */
export interface PvpSkillVersion {
	id: number
	name: string
	description: string
	image: string | null
	/** 1 white, 2 gold: what says the colour (WHITE_SKILL_RARITY in utils/pvpGuide). */
	rarity: number
	/**
	 * The game's place in the group: 1 a ○, 2 a ◎ white or an ordinary gold,
	 * 3 the gold above a ◎. Never read the colour from it.
	 */
	tier: number
	/** "○ white", "◎ white", "◎ gold" or "evolved": the label a chip shows. */
	version: string
	is_evolved: boolean
}

/** Where the game has a skill (the API's Skill.availability). "jp" is tagged "JP only". */
export type SkillAvailability = "global" | "announced" | "jp"

/**
 * One phrase of a skill's readable text. `raw` is the game's own code for a
 * clause or effect nobody has confirmed the meaning of yet: shown as code.
 */
export interface SkillPhrase {
	text: string
	raw: boolean
	/** An effect whose number scales: the bands behind its range, for the skill page's table. */
	scaling?: SkillScaling
}

/**
 * What a scaling number or duration depends on, band by band (the API's
 * skill_scaling.py): `heading` names the left column ("Fans"), each row the
 * band ("Under 20,000") and the skill's number in it ("+0.28", "5 s").
 */
export interface SkillScaling {
	heading: string
	rows: { when: string; value: string }[]
}

/** A condition: every phrase in `all`, and one of the `any` lists (none when empty). */
export interface SkillCondition {
	all: SkillPhrase[]
	any: SkillPhrase[][]
}

/** One effect slot of a skill: a skill has one or two. */
export interface SkillSlot {
	/** The precondition: must have held earlier in the race. */
	after: SkillCondition
	when: SkillCondition
	effects: SkillPhrase[]
	/** "2.4 s", "Whole race", or null for an instant effect. */
	duration: string | null
	/** The bands behind a duration that scales; absent when the time is fixed. */
	duration_scaling?: SkillScaling
	/** "Once per race", "30 s", or null. */
	cooldown: string | null
}

/** When a skill fires and what it does, from the game data (skill_text.describe). */
export interface SkillReadable {
	/** Rolls against Wit before it fires; null when the game data doesn't say. */
	wit_check: boolean | null
	/** False when any phrase is raw. */
	complete: boolean
	/**
	 * True when a later slot waits for the first to fire, so the slots run one
	 * after the other ("Part 1, 2"); false when they are alternatives, the
	 * first whose conditions hold firing ("Trigger 1, 2"). Absent from an
	 * older API. slotLabel() reads it.
	 */
	chained?: boolean
	slots: SkillSlot[]
}

/** Where a player gets a skill, in short: a few of each, with the totals. */
export interface PvpSkillSources {
	/**
	 * `id` is the outfit's or card's row id (absent from an older API), for its
	 * card. A unique's inherited copy lists the unique's owners with `source:
	 * "inherited"` (api #300).
	 */
	umas: { id?: number; name: string; source: string; level: number | null; on_global: boolean }[]
	uma_count: number
	cards: { id?: number; name: string; source: string; on_global: boolean }[]
	card_count: number
}

export interface PvpSkillRef {
	id: number
	/** The game's id: the skill's Encyclopedia page. Absent from an older API and on an editor-built ref. */
	game_id?: number | null
	name: string
	/** The game's own description: what the chip shows on hover. */
	description: string
	/** One of the game's generic skill icons. */
	image: string | null
	rarity: number
	/** The outfit whose unique this skill is, or null. */
	unique_of: string | null
	/**
	 * A unique's inherited copy: a white by `rarity`, framed in the unique's
	 * purple. Absent (an older API, a ref the editor builds) reads as false.
	 */
	is_inherited?: boolean
	/** This skill's own version label: "○ white", "◎ white", "◎ gold", "evolved". */
	version: string
	/** The game's place in the group, as on PvpSkillVersion; `rarity` says the colour. */
	tier: number
	is_evolved: boolean
	/** Its other versions, white then gold then evolved; empty when it has none. */
	versions: PvpSkillVersion[]
	/**
	 * Absent on a ref the guide editor builds from the catalogue, and from an
	 * API older than 2026-10-23: every reader treats absent as "on global,
	 * global's own text, nothing more to show".
	 */
	availability?: SkillAvailability
	/** The name or description shown is UmaTL's translation: credit UmaTL. */
	uses_translation?: boolean
	readable?: SkillReadable
	sources?: PvpSkillSources
	/** Skill points; null for a unique. Absent from an API older than the visual overhaul. */
	cost?: number | null
	/**
	 * `cost` plus every weaker version under it (a gold's white, or its ○ and
	 * ◎), added up by the API. Null when nothing is under it or a part's cost
	 * is unknown. Absent from an older API.
	 */
	total_cost?: number | null
	/** The Skills list's type key ("velocity"), worded by SKILL_TYPE_WORDS. Absent like `cost`. */
	type?: string
}

export interface PvpStatConfig {
	style: PvpStyle
	/** A variant's name ("901* + 1 Gold"), or "". */
	label: string
	/** As the guide writes them: "1200", "1100+", "578*". "" renders as a dash. */
	speed: string
	stamina: string
	power: string
	guts: string
	wit: string
	footnote: string
}

export interface PvpUmaRecommendation {
	/** Never "everyone": a starred uma runs one style. */
	style: PvpStyle
	stars: number
	/** A short tag on the tile ("RA", "Runaway blocker"), or "". */
	role: string
	/** Shown on hover, or "". */
	note: string
	uma: PvpUmaRef
}

export interface PvpSkillRecommendation {
	style: PvpStyle
	category: PvpSkillCategory
	/** 0 (take first) to 4, or null when the guide has no tiers. */
	tier: number | null
	order: number
	note: string
	skill: PvpSkillRef
}

export interface PvpStyleNote {
	style: PvpStyle
	/** Markdown. */
	body: string
}

export interface PvpDeckSlot {
	/** 1 to 6. */
	slot: number
	/** 0 is the card; 1 and up are alternatives for the same slot. */
	order: number
	is_borrow: boolean
	note: string
	/**
	 * The least limit break the guide recommends for the card, 0 to 4; null
	 * when it doesn't say. Drawn as the game's diamonds on the card
	 * (FramedCard). Absent from an API older than the field.
	 */
	limit_break?: number | null
	/** Null on a note-only row ("or any speed"). */
	support_card: PvpSupportCardRef | null
}

export interface PvpDeck {
	id: number
	style: PvpStyle
	label: string
	note: string
	/** Drawn in a gold box, to set it apart (the sheet's Honorable Mentions row). */
	is_highlighted: boolean
	/** Sorted by slot, then order. */
	slots: PvpDeckSlot[]
}

export interface PvpTeamComp {
	text: string
	note: string
}

/**
 * Who may read a guide (owner, 2026-11-02, notes/guide-visibility-plan.md):
 * staff only, early access, or everyone. The API's PvpGuide.visibility.
 */
export type GuideVisibility = "private" | "supporters" | "public"

/** One editing sitting on a guide: when it last changed, and a sentence per change. */
export interface PvpGuideChangelogEntry {
	changed_at: string
	/** Each may name `[[skills]]` and `((umas))`, found in the guide's own mentions. */
	lines: string[]
}

export interface PvpGuide {
	event_type: "champions_meeting" | "league_of_heroes"
	/** The event's id (the `id` in champions_meeting_data / league_of_heroes_event_data). */
	event: number
	/** "private" only for staff previewing a draft; nobody else receives one. */
	visibility: GuideVisibility
	updated_at: string
	scenario: { id: number; name: string; image: string | null; image_small?: string | null } | null
	style_ranking: string
	/** Markdown. */
	short_description: string
	/** Markdown. */
	meta_analysis: string
	/** The editors' "still being updated" switch: the reader shows a banner (the team, 2026-10-24). */
	under_construction: boolean
	team_comps: PvpTeamComp[]
	stat_configs: PvpStatConfig[]
	uma_recommendations: PvpUmaRecommendation[]
	skill_recommendations: PvpSkillRecommendation[]
	style_notes: PvpStyleNote[]
	decks: PvpDeck[]
	/**
	 * Every `[[Skill name]]` in the guide's text, resolved: lower-case name ->
	 * skill. A mention missing here (a skill that went stale) renders as its
	 * plain name. Optional: an older API omits it.
	 */
	skill_mentions?: Record<string, PvpSkillRef>
	/** {lower-case name: uma} for every ((Uma name)) in the guide's text, the style ranking included. */
	uma_mentions?: Record<string, PvpUmaMention>
	/**
	 * Visible comments per section: "" for the whole guide, else a running
	 * style. A section with none is absent. Optional: an older API omits it.
	 */
	comment_counts?: Record<string, number>
	/**
	 * What changed in the guide, newest first; empty when nothing has, and on
	 * every community guide. Optional: an older API omits it.
	 */
	changelog?: PvpGuideChangelogEntry[]
}
