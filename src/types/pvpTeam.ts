/**
 * The PvP team builder: its catalogue (GET /pvp-catalogue) and a team (the
 * /pvp-teams routes, and the guest's device store).
 *
 * Mirrors backend/calculatorapi/views/pvp_catalogue.py and views/pvp_team.py;
 * shapes and refusals in backend/docs/api-reference.md ("/pvp-teams").
 */

import type { CharacterNicknameMap } from "../utils/characterNicknames"
import type { SkillAvailability } from "./pvpGuide"
import type { PvpEventKind } from "../utils/pvpEvent"
import type { PvpStyle } from "./pvpGuide"
import type { PortraitLayers } from "./portraitLayers"
import type { PlannedParent } from "./parents"

// ── The catalogue ────────────────────────────────────────────────────────────

/** The ten aptitude columns. 1..8 = G..S, null when not imported. */
export type AptitudeKey =
	| "turf" | "dirt"
	| "short" | "mile" | "medium" | "long"
	| "front" | "pace" | "late" | "end"

export interface CatalogueSkillLink {
	skill: number
	/** unique / innate / awakening / evolved on an uma; hint / event on a card. */
	source: string
	level?: number | null
}

export type GrowthStat = "speed" | "stamina" | "power" | "guts" | "wit"

export interface CatalogueUma {
	id: number
	name: string
	/** The game's outfit id, for matching the sheet's exports. Absent from an older API. */
	game_id?: number | null
	image: string | null
	/** The borderless art when there is one, else the bordered art. */
	portrait: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	/** The game's horseshoe portrait (Uma.trained_icon), or null until linked: Team Trials' RoundPortrait draws it. Only /pvp-catalogue sends it. */
	trained_icon?: string | null
	/** The outfit's title: Global's or an editor's, else UmaTL's. Search matches it. Absent from an older API. */
	title?: string
	rarity: number | null
	running_style: number | null
	/** The game's character: two outfits of one character share it. */
	character_id: number | null
	is_variant: boolean
	/** In the global game today (has skill links from the global snapshot). */
	on_global?: boolean
	/** False for one only events or the story give away: no banner ever had it. Absent from an older API. */
	in_gacha?: boolean
	apt: Record<AptitudeKey, number | null>
	/** Only the stats with a growth bonus, in percent; {} for none, null when not imported. For the Encyclopedia's list. Absent from an older API. */
	growth?: Partial<Record<GrowthStat, number>> | null
	skills: CatalogueSkillLink[]
	/** A stand-in for any filler uma ("NPC uma"): only in `placeholder_umas`, so only the team builder offers one. No game id, character, aptitudes or skills, and a team may hold her twice. */
	placeholder?: boolean
}

export interface CatalogueSupportCard {
	id: number
	name: string
	/** The game's five-digit card id ("30086 Narita Top Road" in the sheet). Absent from an older API. */
	game_id?: number | null
	image: string | null
	/** The frameless texture the site frames itself (FramedCard); null until uploaded, absent from an older API. */
	image_borderless?: string | null
	card_type: string | null
	rarity: number | null
	title: string
	/** The game's 4-digit character (1068), which an uma's outfit id starts with; the Encyclopedia's search matches it. Absent from an older API. */
	character_id?: number | null
	/**
	 * A group card's umas, by name (Team Sirius's six), from the game data.
	 * The deck rules count the card as one of each (utils/pvpTeams.ts). [] on
	 * every other card; absent from an API older than the field.
	 */
	group_members?: string[]
	/** In the global game today (has skill links from the global snapshot). */
	on_global?: boolean
	/** False for one only events or the story give away: no banner ever had it. Absent from an older API. */
	in_gacha?: boolean
	/**
	 * A stand-in for "your best SSR Speed card" (owner, 2026-10-27): always
	 * out, exempt from the deck's uma rules, and a deck may hold it twice.
	 * Its name is rewritten on load (loadPvpCatalogue). Absent from an older API.
	 */
	placeholder?: boolean
	/**
	 * When it came out on Global, from the game's own table; null if it isn't
	 * out. Only the release date sorts read this: the Collection's
	 * (utils/cardRelease.ts) and the Encyclopedia card list's
	 * (utils/encyclopedia.ts withGameDates). Selectors never do. Absent from an older API.
	 */
	released_at?: string | null
	/** The kinds of gold skill it gives, out on Global or not, by GET /skills' `type` keys. For the Encyclopedia's list. Absent from an older API. */
	gold_types?: string[]
	/** Its Global skills, for a card out on Global; [] for one that isn't, whatever it will teach. */
	skills: CatalogueSkillLink[]
	/**
	 * The gold skills of a card NOT out on Global, hints before events, each
	 * once; [] when it gives none. Whole rows, because most aren't in the
	 * catalogue's `skills`, which holds Global's only. Read it through
	 * `cardGolds` (utils/teamTrialsCards.ts). Absent on a card that is out, and
	 * from an older API.
	 */
	gold_skills?: CatalogueGoldSkill[]
}

/** A gold skill as a card's `gold_skills` sends it: what its chip and the top of its popup draw. */
export interface CatalogueGoldSkill {
	id: number
	/** Its Encyclopedia page's address; null for a skill the game files don't number. */
	game_id: number | null
	/** Global's name, else UmaTL's (`uses_translation`), else the Japanese one (`nameLang`). */
	name: string
	image: string | null
	rarity: number
	tier: number
	version: string
	is_evolved: boolean
	availability: SkillAvailability
	cost: number | null
	/** Its English is UmaTL's: credit UmaTL where the name is drawn. */
	uses_translation: boolean
}

export interface CatalogueSkill {
	id: number
	name: string
	description: string
	image: string | null
	rarity: number
	tier: number | null
	group_id: number | null
	cost: number | null
	game_id?: number | null
	/** "○ white", "◎ white", "◎ gold" or "evolved": the tag the guide editor's picker shows. */
	version?: string
	/**
	 * Where the game has it. A catalogue row is "global", or "announced" (coming
	 * to Global, not out yet); the guide editor's rows from GET /skills
	 * (withShownSkills) add the rest. Absent from an API older than the field.
	 */
	availability?: SkillAvailability
	/**
	 * Every other name the skill answers to (the API's Skill.search_names:
	 * UmaTL's, aliases including GameTora's, the Japanese name). Searched by
	 * skillMatches, never shown. Optional only for hand-built test rows.
	 */
	other_names?: string[]
}

export interface PvpCatalogue {
	umas: CatalogueUma[]
	/** The stand-ins a team slot may hold, never in `umas`: a list of umas that should offer them says so. Absent from an older API. */
	placeholder_umas?: CatalogueUma[]
	support_cards: CatalogueSupportCard[]
	skills: CatalogueSkill[]
	/**
	 * Every character's two colours from the game files, [main, sub], by the
	 * game's character id (an uma's or a card's `character_id`). The
	 * Encyclopedia paints a tile with them. Absent from an older API, and a
	 * character the files don't cover is simply missing.
	 */
	character_colours?: Record<string, [string, string]>
	/** How many skills GET /skills lists, for the Encyclopedia's Skills tab. Absent from an older API. */
	skill_count?: number
	/**
	 * Each character's nicknames, by character id: words a search finds her
	 * by, never shown (utils/characterNicknames.ts). Absent from an older API.
	 */
	character_nicknames?: CharacterNicknameMap
}

// ── A team ───────────────────────────────────────────────────────────────────

/** A style a team member runs: every guide style except "everyone". */
export type MemberStyle = Exclude<PvpStyle, "everyone">

export type PvpNoteColor = "yellow" | "pink" | "blue" | "green"

export interface PvpNote {
	text: string
	color: PvpNoteColor
}

export interface PvpTeamCardSlot {
	/** 1..6; 6 is the borrowed card. */
	slot: number
	support_card: number
}

export interface PvpTeamMember {
	/** 0..2. A missing position is an empty row. */
	position: number
	uma: number
	style: MemberStyle
	/**
	 * The team's debuffer (notes/debuffer-position-plan.md): a flag beside her
	 * style, never a fifth style. Her deck is optional when posting. Absent
	 * (an older API, a gallery post's other members, a guest's older team)
	 * means no.
	 */
	is_debuffer?: boolean
	/** Filled slots only, any order on the wire; kept sorted by slot here. */
	cards: PvpTeamCardSlot[]
	/**
	 * The account's veteran that IS this uma (the Collection page), or
	 * null/absent. A link, never her numbers; the server checks it is the
	 * owner's own and of this outfit. Never on a guest's device copy.
	 */
	trained_uma?: number | null
	/**
	 * Her planned parents and grandparents (utils/parents.ts), kept while a
	 * veteran is linked. Always sent by this page, `[]` included: a save
	 * without the key means "from before parents", and the server keeps what
	 * it has. Absent from an older API's answer.
	 */
	parents?: PlannedParent[]
}

/** What a team holds, the same on the server and on the device. */
export interface PvpTeamContent {
	name: string
	notes: PvpNote[]
	members: PvpTeamMember[]
}

/** One team as the server sends it. */
export interface PvpTeamPayload extends PvpTeamContent {
	id: number
	kind: PvpEventKind
	event: number
	is_focus: boolean
	updated_at: string
	/** The public id of the gallery post copied from this team, or null. Out only. */
	post?: string | null
	/** Only on a team that holds, or lately held, a note over the free limit. See PvpTeam.notePass. */
	note_pass?: string
}

/**
 * One team in the client's state.
 *
 * `key` names it for React and for every edit, and never changes: a team made
 * while signed in exists on screen before the server has given it an id, so
 * the id cannot be the key. `id` is the server's, null for a guest's team and
 * for an account team whose create has not come back yet.
 */
export interface PvpTeam extends PvpTeamContent {
	key: string
	id: number | null
	kind: PvpEventKind
	event: number
	isFocus: boolean
	/**
	 * When it was last changed, in ms (0 when unknown). Picks between two
	 * teams for one event: the team drawer shows the one edited last.
	 */
	updatedAt: number
	/**
	 * The public id of this team's gallery post, or null/absent when it is not
	 * posted. Only an account's team can be posted; a guest's never is.
	 */
	post?: string | null
	/**
	 * The server's signed word on how long this team's long notes were (backend
	 * note_limits.py, "A PvP TEAM'S NOTES"). Sent back with a save and with a
	 * duplicate, so that after a pledge ended Undo can still bring an erased
	 * long note back and a copy keeps the ones it was made with.
	 */
	notePass?: string
}
