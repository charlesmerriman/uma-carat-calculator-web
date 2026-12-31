/**
 * GET /skills and GET /skills/<game_id>: every skill a player may read about
 * (any skill with a name, JP-only ones included, the Japanese name when it has
 * no English one), for the Skills
 * page and the guide editor's picker. See backend/docs/api-reference.md.
 */

import type { SkillAvailability, SkillReadable } from "./pvpGuide"
import type { PortraitLayers } from "./portraitLayers"

/** An outfit a skill belongs to: the row's pk for the favorites frame, her game id for the link. */
export interface SkillOwnerUma {
	id: number
	game_id: number | null
	name: string
	portrait: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
}

/** One row of GET /skills. */
export interface SkillListRow {
	id: number
	game_id: number
	name: string
	image: string | null
	rarity: number
	tier: number
	group_id: number
	/** "○ white", "◎ white", "◎ gold" or "evolved". */
	version: string
	is_evolved: boolean
	availability: SkillAvailability
	/** The name shown is UmaTL's translation. */
	uses_translation: boolean
	/** Every other name it answers to (translation, old names, Japanese), for search. */
	other_names: string[]
	/** Skill points; null for a unique. Absent from an API older than the Encyclopedia. */
	cost?: number | null
	/** The Type filter's key, from the skill's icon family (backend skill_types.py). */
	type?: string
	/** The condition and effect filters' keys (backend skill_tags.py). Absent from an older API. */
	tags?: string[]
	/** The outfits a unique, its inherited copy or an evolution belongs to. */
	owners?: string[]
	/** The same outfits as rows a page can draw (her face on a row, in a hero). Absent from an older API. */
	owner_umas?: SkillOwnerUma[]
	/** A unique's inherited copy, or the copy's unique, by game id. */
	pair?: number | null
}

export interface SkillSourceUma {
	id: number
	name: string
	game_id: number | null
	/** The borderless art, drawn as FramedUma. */
	image: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	/** unique / innate / awakening / evolved */
	source: string
	level: number | null
	on_global: boolean
	/** On a ◎ page, the ○'s name when this row gives the ○, whose hint counts for the ◎. */
	via?: string | null
}

export interface SkillSourceCard {
	id: number
	name: string
	/** "[Fire at My Heels]": what tells one character's cards apart. Absent from an older API. */
	title?: string
	/** The title is UmaTL's fan translation, so the page credits it. Absent from an older API. */
	title_translated?: boolean
	/** The frameless texture FramedCard draws; null until uploaded, absent from an older API. */
	image_borderless?: string | null
	game_id: number | null
	image: string | null
	/** hint / event */
	source: string
	on_global: boolean
	/** On a ◎ page, the ○'s name when this card gives the ○, whose hint counts for the ◎. */
	via?: string | null
	/** 1 R, 2 SR, 3 SSR, for "Hide R". Absent from an API older than the Encyclopedia. */
	rarity?: number | null
	card_type?: string | null
}

/** A skill named on another skill's page: a list row without its search names. */
type SkillRef = Omit<SkillListRow, "other_names">

/** GET /skills/<game_id>: one skill in full. Its `pair` is the whole row, not an id. */
/** One thing an evolved skill needs to unlock, as a player reads it (backend views/skills.py unlock_conditions). */
export interface UnlockCondition {
	text: string
	uses_translation: boolean
	/** No English yet: `text` is the game's Japanese. */
	is_japanese: boolean
}

export interface SkillDetailData extends Omit<SkillListRow, "pair"> {
	/** `cost` plus every weaker version under it, as on PvpSkillRef; null when there is none. Absent from an older API. */
	total_cost?: number | null
	/** The colours of the ONE character the skill belongs to, [main, sub]; null for anyone's skill. Absent from an older API. */
	colours?: [string, string] | null
	pair?: SkillRef | null
	description: string
	readable: SkillReadable
	/** The game's own condition strings per slot, in `readable.slots`' order, for the Detailed view. Absent from an older API. */
	raw_conditions?: { after: string; when: string }[]
	sources: { umas: SkillSourceUma[]; cards: SkillSourceCard[] }
	evolution: {
		from: SkillRef | null
		/** Each with the outfits that evolve it (`owners`). */
		into: SkillRef[]
		conditions: UnlockCondition[]
		scenario: number | null
	}
	versions: SkillRef[]
}
