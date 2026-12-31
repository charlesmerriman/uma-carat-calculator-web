/**
 * GET /encyclopedia/umas/<game_id> and GET /encyclopedia/cards/<game_id>: one
 * outfit's or one support card's page (backend views/encyclopedia.py and
 * docs/api-reference.md). Early access only. No dates and no banners: the page
 * reads those from /calculator-data, where the predicted dates already are.
 */

import type { AptitudeKey } from "./pvpTeam"
import type { SkillListRow, UnlockCondition } from "./skills"
import type { PortraitLayers } from "./portraitLayers"

export type StatKey = "speed" | "stamina" | "power" | "guts" | "wit"

/** One star level's stats. */
export type StarStats = { star: number } & Record<StatKey, number>

/** A skill on a page: the Skills list row, plus where this uma or card gets it. */
export interface PageSkill extends Omit<SkillListRow, "other_names"> {
	/** unique / innate / awakening / evolved on an uma; hint / event on a card. */
	source: string
	/** The awakening rank, or the star a unique applies from. */
	level: number | null
	/** An evolution's base, by game id. */
	evolves_from: number | null
	/**
	 * An evolution's unlock conditions, empty on any other row. Optional only
	 * because a page fetched before the field shipped may still be in the
	 * browser's cache; read it as `conditions ?? []`.
	 */
	conditions?: UnlockCondition[]
	/** What the skill does, in the game's words. On an uma page's unique skills only. */
	description?: string
}

/** Another outfit, on an uma or card page. */
export interface PageOutfit {
	id: number
	game_id: number
	name: string
	title: string
	/** The title is UmaTL's fan translation (Global has none yet). Absent from an older API. */
	title_translated?: boolean
	portrait: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	rarity: number | null
	on_global: boolean
}

/** Another support card, on an uma or card page. */
export interface PageCard {
	id: number
	game_id: number
	name: string
	title: string
	/** The title is UmaTL's fan translation (Global has none yet). Absent from an older API. */
	title_translated?: boolean
	image: string | null
	/** The frameless texture FramedCard draws; null until uploaded, absent from an older API. */
	image_borderless?: string | null
	card_type: string
	rarity: number | null
	on_global: boolean
}

/** One career goal, worded by the API (backend career.py). */
export interface CareerGoal {
	turn: number
	/** "Classic Year, Early Feb" */
	when: string
	/** A race to run, a fan count to reach, or placings to collect. Absent from an older API (all races). */
	kind?: "race" | "fans" | "placings"
	/** The race's name; for a "fans" or "placings" goal, its whole sentence ("Get 3,000 fans"). */
	race: string
	/** "G1" to "G3" or "OP"; null for a debut and for a goal that isn't one race. */
	grade: string | null
	/** "Win", "Top 5" or "Run it"; "" for a goal that isn't one race. */
	need: string
}

export interface UmaPageData {
	/** The row's pk: how /calculator-data's banners and the Collection name it. */
	id: number
	game_id: number
	name: string
	/** Her character's two colours from the game files, [main, sub]; null when they hold none. Absent from an older API. */
	colours?: [string, string] | null
	title: string
	/** Some English on the page is UmaTL's fan translation, so the page credits it. */
	uses_translation?: boolean
	/** Her own `title` is UmaTL's (utils/encyclopediaMeta.ts keeps it out of search). Absent from an older API. */
	title_translated?: boolean
	jp_name: string
	jp_title: string
	portrait: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	image: string | null
	rarity: number | null
	running_style: number | null
	on_global: boolean
	purpose: string
	apt: Record<AptitudeKey, number | null>
	base: Record<StatKey, number | null>
	growth: Record<StatKey, number | null>
	star_stats: StarStats[]
	/** Race goals in order; absent from an API older than Phase 3. */
	objectives?: CareerGoal[]
	/** Goals of kinds not decoded yet, left out. */
	objectives_hidden?: number
	skills: PageSkill[]
	outfits: PageOutfit[]
	cards: PageCard[]
}

/** One training effect of a support card, worded and worked out by the API (backend support_effects.py). */
export interface CardEffect {
	/** The game's effect type id. */
	type: number
	/** "Friendship Bonus", the game's own English. */
	name: string
	/** "Increases the effectiveness of Friendship Training" */
	help: string
	/** How its value is written. Only confirmed formats carry a unit; the rest are "number". */
	format: "percent" | "number" | "level"
	/** The first level the card has the effect. */
	unlock: number
	/** One per level, index 0 = level 1, up to the card's top cap; null before `unlock`. */
	values: (number | null)[]
}

/** One part of a unique effect, as the game's numbers (backend support_effects.effect_amounts). */
export interface CardUniqueAmount {
	/** The effect type it gives; null for one that isn't an effect type (a failure-rate roll). */
	type: number | null
	name: string
	/** The most it gives: what the card list's effect sort counts. */
	value: number
	format: "percent" | "number" | "level"
	/** "Friendship Gauge 80+" when the part needs it, else null. */
	condition: string | null
	/**
	 * The phrase to show, numbers and units in it ("Training Effectiveness 1%
	 * per 10,000 fans, up to 20%"). Absent from an older cached API.
	 */
	line?: string
	/** "deck" for an effect on other cards (Ryoka Tsurugi's Specialty Priority for every card). */
	scope?: "card" | "deck"
}

/** The level that unlocks a unique effect. */
export interface UniqueUnlock {
	level: number
	/**
	 * Only while nobody knows the level: the card isn't in Global's files yet.
	 * `level` is then an assumption and the real one may be as late as this.
	 * Never show `level` without checking: `unlockLevel` (utils/encyclopedia.ts).
	 */
	level_latest?: number
}

/** A card's unique effect: the level that unlocks it and the game's sentence for it. */
export interface CardUniqueEffect extends UniqueUnlock {
	/** The game's sentence, else UmaTL's (`translated`), else the parts' own lines (`from_amounts`). */
	text: string
	/** The text is UmaTL's fan translation. Absent from an older API. */
	translated?: boolean
	/** The text was built from `amounts`, numbers included, so they aren't written again under it. */
	from_amounts?: boolean
	/** Each part's number; null when a part can't be read yet, absent from an older API. */
	amounts?: CardUniqueAmount[] | null
	/**
	 * The card's own effects this one multiplies with instead of adding to
	 * ("Friendship Bonus", "Specialty Priority"); empty for most cards.
	 */
	multiplies?: string[]
}

export interface CardPageData {
	id: number
	game_id: number
	name: string
	/** Its character's two colours, [main, sub]; null for a group card or a character the files don't cover. Absent from an older API. */
	colours?: [string, string] | null
	title: string
	/** Some English on the page is UmaTL's fan translation, so the page credits it. */
	uses_translation?: boolean
	/** Its own `title` is UmaTL's (utils/encyclopediaMeta.ts keeps it out of search). Absent from an older API. */
	title_translated?: boolean
	jp_name: string
	jp_title: string
	image: string | null
	image_borderless: string | null
	card_type: string
	rarity: number | null
	character_id: number | null
	on_global: boolean
	/** When it came out on Global; null if it isn't out. */
	released_at: string | null
	group_members: string[]
	purpose: string
	/** Its training effects, in the order it gains them. Absent from an API older than Phase 2. */
	effects?: CardEffect[]
	/** Its level cap at each limit break, 0 to 4; [] when it has no effects on file. */
	caps?: number[]
	unique_effect?: CardUniqueEffect | null
	skills: PageSkill[]
	outfits: PageOutfit[]
	cards: PageCard[]
}

/**
 * GET /encyclopedia/card-effects: every card's effects, for the card list's
 * "By effect" sort (backend views/encyclopedia.py, notes/card-effect-sort-plan.md).
 * Keys are strings because JSON keys are: a card's pk, an effect's type.
 */
export interface CardEffectsData {
	/** Every effect type any card has, in type order, with the game's name. */
	types: { type: number; name: string; format: string }[]
	cards: Record<string, CardEffectsRow>
	/** What each training gives before any card, by scenario in release order (absent from an older API). */
	trainings?: TrainingScenario[]
}

export interface TrainingScenario {
	/** The game's own id. */
	id: number
	name: string
	/** When it came out on Global; null for the one there from launch. */
	start: string | null
	/** By training ("speed"), then by gain ("speed", "sp"): its value at facility levels 1 to 5. */
	trainings: Record<string, Record<string, number[]>>
}

export interface CardEffectsRow {
	/** The level cap at limit break 0 to 4. */
	caps: number[]
	/** An effect type's value at each cap; null before it unlocks. */
	effects: Record<string, (number | null)[]>
	/**
	 * The most the unique effect gives, by effect type. `varies` lists the types
	 * whose value depends on a condition or a scale (absent from an older API);
	 * `conditional` is true when a part nobody decoded was left out. `training`
	 * is on the few whose amount the training itself settles, by effect type
	 * (utils/trainingGains.ts).
	 */
	unique: (UniqueUnlock & {
		values: Record<string, number>; varies?: number[]; conditional: boolean
		training?: Record<string, { rule: "level" | "card" | "friendship" | "off_type"; value: number }>
	}) | null
}
