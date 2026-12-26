/**
 * The Encyclopedia's addresses (notes/encyclopedia-plan.md): the ONLY builders
 * of these links, so a later readable suffix ("/app/umas/100101-special-week")
 * is one change here.
 *
 * Pages are keyed by the GAME's id, never a row's pk or a name: names change
 * (a JP-only uma takes its Global name on release, and many cards share one)
 * while the game's id is the same everywhere, so a link pasted in Discord
 * keeps working.
 */

export const UMA_LIST_PATH = "/app/umas"
export const CARD_LIST_PATH = "/app/cards"
export const SKILL_LIST_PATH = "/app/skills"
/** Support cards side by side (components/compare). Not under /app/cards, where the next part is a card's id. */
export const COMPARE_PATH = "/app/compare"

export const umaHref = (gameId: number): string => `${UMA_LIST_PATH}/${gameId}`
export const cardHref = (gameId: number): string => `${CARD_LIST_PATH}/${gameId}`

/** The game ids of trainee outfits, end exclusive: the API's TRAINEE_IDS (models/uma.py). */
const TRAINEE_IDS = [100_000, 200_000] as const
/** The banner row that stands for every uma: the API's Uma.ALL_PLACEHOLDER_NAME. */
const ALL_UMAS_NAME = "(All)"

/**
 * An uma's page id, or null when the Encyclopedia has no page for her. The
 * same rule as the API's `_uma_pages()` (views/encyclopedia.py, through
 * Uma.trainees() and Uma.pickable()): a trainee's game id, a picture, and not
 * the "(All)" row. A link built from a payload's game id without it opened a
 * "no page" screen for "(All)" on the Timeline, and for a new uma whose art
 * isn't in yet (a tester, 2026-12-05). The PvP catalogue's index
 * (hooks/useEncyclopediaHrefs.ts) already holds only these.
 */
export function umaPageId(uma: { game_id?: number | null; name: string; image?: string | null }): number | null {
	const id = uma.game_id
	if (id == null || id < TRAINEE_IDS[0] || id >= TRAINEE_IDS[1]) return null
	if (!uma.image || uma.name === ALL_UMAS_NAME) return null
	return id
}

/**
 * A route's `:gameId` as a number, or null for anything that isn't a plain
 * positive whole number. Only the leading digits are read, so a readable
 * suffix added later ("100101-special-week") still finds the page.
 */
export function parseGameId(raw: string | undefined): number | null {
	const digits = /^(\d+)/.exec(raw ?? "")?.[1]
	if (!digits) return null
	const value = Number(digits)
	return Number.isSafeInteger(value) && value > 0 ? value : null
}

/**
 * The Encyclopedia screen's tabs: its three lists and Compare, by name only
 * (team board "Encyclopedia sticky nav", 2026-11-25: names, no counts).
 * Drawn by the shared ScreenHeader
 * (components/encyclopedia/EncyclopediaScreenTabs.tsx) on those four.
 */
export const ENCYCLOPEDIA_TABS = [
	{ to: UMA_LIST_PATH, label: "Umas" },
	{ to: CARD_LIST_PATH, label: "Support cards", short: "Supports" },
	{ to: SKILL_LIST_PATH, label: "Skills" },
	{ to: COMPARE_PATH, label: "Compare" },
] as const

/** The three lists, each by the scope its filters are remembered under ("cards:type"). */
export type EncyclopediaList = "umas" | "cards" | "skills"

const LIST_PATHS: Record<string, EncyclopediaList> = {
	[UMA_LIST_PATH]: "umas",
	[CARD_LIST_PATH]: "cards",
	[SKILL_LIST_PATH]: "skills",
}

/** Which list `pathname` is, with or without a trailing slash; null for a detail page or anything else. */
export function encyclopediaListOf(pathname: string): EncyclopediaList | null {
	return LIST_PATHS[pathname.replace(/\/+$/, "")] ?? null
}

/** Whether `pathname` is one of the three lists (not a detail page). */
export const isEncyclopediaList = (pathname: string): boolean => encyclopediaListOf(pathname) !== null

/** Whether `pathname` is Compare. */
export const isComparePath = (pathname: string): boolean => pathname.replace(/\/+$/, "") === COMPARE_PATH

/** Whether `pathname` wears the Encyclopedia screen's header: a list or Compare, not a detail page. */
export const isEncyclopediaScreen = (pathname: string): boolean => isEncyclopediaList(pathname) || isComparePath(pathname)

/** Whether a pathname is one of the Encyclopedia's lists or pages, Compare included. */
export function isEncyclopediaPath(pathname: string): boolean {
	return /^\/app\/(umas|cards|skills|compare)(\/|$)/.test(pathname)
}

/** Which kind of detail page: the key its payload is cached under (services/encyclopediaQueries.ts). */
export type EncyclopediaPageKind = "uma" | "card" | "skill"

/**
 * One detail page a pathname names. `gameId` is null for a segment that isn't
 * an id ("/app/umas/abc"): the route still matches and draws "no page for
 * that", so the page is still one of these.
 */
export interface EncyclopediaPageRef {
	kind: EncyclopediaPageKind
	gameId: number | null
}

const KIND_OF_LIST: Record<string, EncyclopediaPageKind> = { umas: "uma", cards: "card", skills: "skill" }

/**
 * A detail page's address by kind, for code that holds a kind rather than
 * calling umaHref/cardHref directly: the build writes one document per page
 * at this path (scripts/prerender.mjs). The skill path matches
 * skillSearch.skillHref.
 */
export function encyclopediaHref(kind: EncyclopediaPageKind, gameId: number): string {
	if (kind === "uma") return umaHref(gameId)
	if (kind === "card") return cardHref(gameId)
	return `${SKILL_LIST_PATH}/${gameId}`
}

/**
 * The detail page a pathname names, or null for anything else (a list, a tab).
 * The one reader of a detail path's shape: the app shell lets these pages past
 * its loading gate, the route meta titles them, and the build-time render primes
 * their data, all from this.
 */
export function encyclopediaPageOf(pathname: string): EncyclopediaPageRef | null {
	const match = /^\/app\/(umas|cards|skills)\/([^/]+)\/?$/.exec(pathname)
	if (!match) return null
	return { kind: KIND_OF_LIST[match[1]], gameId: parseGameId(match[2]) }
}
