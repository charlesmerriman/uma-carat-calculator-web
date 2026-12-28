/**
 * The uma and support card cards' plain helpers (components/hovercards,
 * notes/uma-card-hover-plan.md). "Hover" is their old name: they opened on
 * hover until 2026-11-18 and open on a click now.
 *
 * A tile opts in with data attributes, and HoverCardLayer (one per app, in
 * AppShell) reads them when the tile is clicked. Put them on plain art, or on
 * the LINK to that uma's or card's Encyclopedia page (the click then opens
 * the card, whose "Open Encyclopedia" goes on to the page). Never on a button or
 * a link with another job: the layer leaves those clicks alone, so the
 * attribute would do nothing there. Building the attributes here, never by
 * hand at a call site, keeps their spelling in one place:
 *
 *   <Link to={page} {...hoverCardProps("uma", member.uma, { ring })} title={CARD_LINK_TITLE}>
 *
 *   data-hover-card        "uma:198" or "card:4": what to show (the site's row id)
 *   data-hover-card-ring   "turf,long,late": the aptitudes this race asks for,
 *                          ringed on an uma's card (absent: none ringed)
 *   data-hover-card-tap    "on": a tap on a phone opens the card too (absent:
 *                          a tap follows the tile's link, as before)
 */

import type { RaceEvent } from "../types"
import type { CardEffect, CardUniqueAmount, CardUniqueEffect, StarStats } from "../types/encyclopedia"
import type { AptitudeKey, MemberStyle } from "../types/pvpTeam"
import { aptitudeKeysForEvent } from "./courseAptitude"
import { effectValue } from "./encyclopedia"

/**
 * How long a page fetched for a card counts as fresh: opening the same uma's
 * card again later in the session reuses it (the pages keep the client's
 * shorter default).
 */
export const CARD_PAGE_STALE_MS = 30 * 60 * 1000

export type HoverCardKind = "uma" | "card"

export interface HoverCardTarget {
	kind: HoverCardKind
	/** The site's row id: Uma.id or SupportCard.id. */
	id: number
}

const APTITUDE_KEYS = new Set<AptitudeKey>(["turf", "dirt", "short", "mile", "medium", "long", "front", "pace", "late", "end"])

/** The attributes a tile spreads to opt in. Undefined ids give none, so a tile with no row stays plain. */
/**
 * The /app pages that draw no tile with a card to open: the calculator and
 * the Selectors page (owner, 2026-11-18: no cards there).
 *
 * WHY IT MATTERS: the hover layer is mounted on every /app page, and the
 * catalogue behind the cards is about 106 KB on the wire, nearly as much as
 * /calculator-data itself (123 KB, measured on prod 2026-11-18). Since the
 * cards opened to everyone, loading it on these two pages would double what
 * the API sends each visitor on the calculator, the page a banner launch
 * crowds, for a card that page can never open
 * (notes/hot-route-capacity-plan.md). The Selectors page still asks for it
 * for a visitor who has made a pick, to link the pick to its page
 * (SelectorTargetPicker). A page that gains tiles comes off this list; until
 * someone remembers to, the layer's press still loads it.
 */
const PAGES_WITHOUT_CARDS: ReadonlySet<string> = new Set(["/app", "/app/selectors"])

export function pageDrawsHoverCards(pathname: string): boolean {
	return !PAGES_WITHOUT_CARDS.has(pathname.replace(/\/+$/, ""))
}

export function hoverCardProps(
	kind: HoverCardKind,
	id: number | null | undefined,
	{ ring = [], tap = false }: {
		ring?: readonly AptitudeKey[]
		/**
		 * A tap on a phone opens the card as a click does, instead of
		 * following the tile's link. Off everywhere but a PvP guide's deck
		 * cards on a style tab (the team, 2026-11-19: the All tab's cards open a
		 * popup on a tap and a style tab's went to the page; "only fix this
		 * one instance"), a guide's ((Uma name)) picture, which has no
		 * link (the team, 2026-11-26), and the uma at the end of a Legend Race
		 * bar on the Timeline (owner, 2026-12-02: "each clickable with their
		 * associated uma opening up their tooltip"; the free rewards beside
		 * it in the strip open on a tap too). Phones otherwise keep the links
		 * (owner, 2026-11-17; the team prefers links for umas and cards).
		 */
		tap?: boolean
	} = {}
): Record<string, string> {
	if (id == null) return {}
	return {
		"data-hover-card": `${kind}:${id}`,
		...(ring.length > 0 ? { "data-hover-card-ring": ring.join(",") } : {}),
		...(tap ? { [TAP_ATTRIBUTE]: "on" } : {}),
	}
}

/** Marks a tile a tap opens the card for (hoverCardProps `tap`). */
export const TAP_ATTRIBUTE = "data-hover-card-tap"

/**
 * The tooltip of a link whose click opens the card (it carries the
 * attributes above). The link's accessible name still says it opens the
 * Encyclopedia: from the keyboard or a screen reader it does.
 */
export const CARD_LINK_TITLE = "Show details"

/** "uma:198" back into a target; null for anything else. */
export function parseHoverCard(value: string | null | undefined): HoverCardTarget | null {
	const match = /^(uma|card):(\d+)$/.exec(value ?? "")
	return match ? { kind: match[1] as HoverCardKind, id: Number(match[2]) } : null
}

/** "turf,long,late" back into aptitude keys, dropping anything that isn't one. */
export function parseRing(value: string | null | undefined): AptitudeKey[] {
	return (value ?? "")
		.split(",")
		.map((part) => part.trim())
		.filter((part): part is AptitudeKey => APTITUDE_KEYS.has(part as AptitudeKey))
}

/**
 * The aptitudes a race asks of an uma: its surface, its distance, and the
 * style she runs (when the tile knows it). The same keys TeamGrid prints as
 * letters under each uma's name (utils/courseAptitude.ts).
 */
export function ringFor(
	course: Pick<RaceEvent, "surface_type" | "distance" | "length"> | null | undefined,
	style: MemberStyle | null = null
): AptitudeKey[] {
	return course ? aptitudeKeysForEvent(course, style).map((aptitude) => aptitude.key) : []
}

/**
 * A support card's effect columns: 0LB and max limit break, and the player's
 * own limit break as a third column when it is neither (owner, 2026-11-17).
 * When it is 0 or 4, that column is marked theirs instead of repeated.
 * `caps` is the level cap at each limit break (CardPageData.caps).
 */
export interface EffectColumn {
	label: string
	level: number
	yours: boolean
}

export function effectColumns(caps: readonly number[], ownedLimitBreak: number | null | undefined): EffectColumn[] {
	if (caps.length === 0) return []
	const last = caps.length - 1
	const owned = ownedLimitBreak != null && ownedLimitBreak >= 0 && ownedLimitBreak <= last ? ownedLimitBreak : null
	const columns: EffectColumn[] = [
		{ label: "0LB", level: caps[0], yours: owned === 0 },
		{ label: "MLB", level: caps[last], yours: owned === last },
	]
	if (owned !== null && owned !== 0 && owned !== last) {
		columns.push({ label: `Yours, ${owned}LB`, level: caps[owned], yours: true })
	}
	return columns
}

/** An effect's value at a level, as the game writes it; an en dash before it unlocks. */
export function effectAt(effect: CardEffect, level: number): string {
	const value = level >= 1 ? effect.values[level - 1] : null
	return value == null ? "–" : effectValue(value, effect.format)
}

/**
 * A unique effect in one line, for a place with no room for both its sentence
 * and its numbers (the hover card, Compare): the parts' own lines, which carry
 * the numbers ("Training Effectiveness 5%"), or the sentence when a part can't
 * be read yet. `translated` is whether the words shown are UmaTL's.
 */
export function uniqueWords(unique: CardUniqueEffect): { text: string; translated: boolean } {
	const amounts = unique.amounts ?? []
	if (amounts.length > 0 && amounts.every((amount) => amount.line)) return { text: withConditions(amounts), translated: false }
	return { text: unique.text, translated: Boolean(unique.translated) }
}

/**
 * A unique effect's parts as one line, each condition in brackets after the
 * parts it covers: "Skill Point Bonus 2 (Friendship Gauge 80+)". A part's
 * `line` never holds its condition, so joining the lines alone told the reader
 * the bonus was always on (the team, 2026-12-05). The backend's `named_text`
 * (support_effects.py) groups the same way for the page's sentence.
 */
function withConditions(amounts: readonly CardUniqueAmount[]): string {
	const groups = new Map<string | null, string[]>()
	for (const amount of amounts) {
		const lines = groups.get(amount.condition) ?? []
		lines.push(amount.line ?? amount.name)
		groups.set(amount.condition, lines)
	}
	return [...groups].map(([condition, lines]) => lines.join(", ") + (condition ? ` (${condition})` : "")).join(", ")
}

/**
 * The stats row an uma's card shows: at the stars the player owns her at,
 * else her starting stars, else the first row the API sent.
 */
export function statRow(rows: readonly StarStats[], ownedStars: number | null | undefined, rarity: number | null): StarStats | null {
	return (
		rows.find((row) => ownedStars != null && row.star === ownedStars) ??
		rows.find((row) => row.star === rarity) ??
		rows[0] ??
		null
	)
}
