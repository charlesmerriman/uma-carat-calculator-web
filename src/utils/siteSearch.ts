/**
 * What Ctrl+K can find, and how it finds it. Pure, so the matching has plain
 * tests (src/__tests__/siteSearch.test.ts); components/search draws it.
 *
 * WHERE A RESULT GOES
 * -------------------
 * Every uma and card in the PvP catalogue is listed, banner or not, and opens
 * its own Encyclopedia page; a banner it has stays in the detail line. A skill
 * opens its page too. For everyone since the Encyclopedia opened (2026-11-18).
 * A race event opens its PvP guide.
 *
 * TWO FALLBACKS. Until the catalogue has loaded (or if it fails), an uma or a
 * card is listed by its banner and opens the Timeline on it: the next one
 * still to end, else the latest. And a skill with no game id has no page, so
 * it has no `href`: the palette shows what it does and who teaches it.
 *
 * Every page is a result for everyone: Rankings opened to all on 2026-12-02.
 *
 * WHY FUSE
 * --------
 * People type names from memory, and these names are long and foreign:
 * "kitsan blk" should still find Kitasan Black. Fuse scores near misses; a
 * substring match finds nothing there. `ignoreLocation` because the word that
 * matters can sit anywhere in a name.
 */

import { nicknamesOf, type CharacterNicknameMap } from "./characterNicknames"
import Fuse from "fuse.js"
import { formatDate, parseApiDate } from "./dateFormat"
import { pvpEventHref, refForRaceEvent, shortEventName } from "./pvpEvent"
import { timelineFocusHref } from "./timelineFocus"
import type { AnniversaryEvent, BannerStepUp, BannerSupport, BannerUma, RaceEvent, Scenario } from "../types"
import { allRateUps } from "./bannerHelpers"
import { paidKind, paidName } from "./paidBanner"
import type { PaidKind } from "./paidBanner"
import type { CatalogueSkill, CatalogueSupportCard, CatalogueUma, PvpCatalogue } from "../types/pvpTeam"
import { cardLine } from "./encyclopedia"
import { COMPARE_PATH, UMA_LIST_PATH, cardHref, umaHref } from "./encyclopediaRoutes"
import { skillHref } from "./skillSearch"
import type { PortraitLayers } from "../types/portraitLayers"
import { nameMatches } from "./searchText"

export type SearchKind = "page" | "uma" | "card" | "banner" | "event" | "skill"

export interface SearchEntry {
	/** Unique across kinds, and what the palette's list is keyed on. */
	id: string
	kind: SearchKind
	title: string
	/** The second line. */
	detail: string
	/** Other words that should find it, never shown. */
	keywords: string
	/** Where it goes. Absent on a skill, which opens in the palette. */
	href?: string
	image?: string | null
	/** Set on an uma, so the palette can draw it in the site's frame. */
	umaId?: number
	/** An uma's layered art, drawn in her frame (FramedUma `layers`). */
	layers?: PortraitLayers | null
	small?: PortraitLayers | null
	/** Set on a skill: its row in the PvP catalogue. */
	skillId?: number
	/** Set on a skill: the game's id, which a query of just that number finds. */
	gameId?: number
	/**
	 * Set on an uma or a card: its game id and its character's 4-digit id,
	 * which a query of just that number finds, as a skill's id does.
	 */
	ids?: number[]
	/** Set on an uma or a card: her nicknames, which find her and are never shown. */
	aliases?: readonly string[]
}

export interface SearchSources {
	umaBanners: BannerUma[]
	supportBanners: BannerSupport[]
	stepUps: BannerStepUp[]
	events: RaceEvent[]
	scenarios: Scenario[]
	campaigns: AnniversaryEvent[]
	skills: CatalogueSkill[]
	/** The PvP catalogue's outfits and cards: the Encyclopedia's entries, early access only. */
	umas?: CatalogueUma[]
	cards?: CatalogueSupportCard[]
	/** The catalogue's nickname map, by character id. */
	nicknames?: CharacterNicknameMap
}

const page = (title: string, href: string, keywords = ""): SearchEntry => ({
	id: `page-${href}`,
	kind: "page",
	title,
	detail: "Page",
	keywords,
	href,
})

/** Every page a visitor can go to, in the order the empty palette lists them. */
export function pageEntries(): SearchEntry[] {
	return [
		page("Calculator", "/app", "planner pull plan carats tickets"),
		page("Timeline", "/app/timeline", "banners events calendar"),
		page("Selectors", "/app/selectors", "selector tickets campaign packs step-up"),
		page("Legend Races", "/app/legend-races", "daily"),
		page("PvP", "/app/pvp", "guides teams gallery champions meeting league of heroes"),
		page("Rankings", "/app/rankings", "most used most planned"),
		page("Pull Plan Library", "/app/plans", "community plans posted pull plans copy browse"),
		page("Encyclopedia", UMA_LIST_PATH, "umas support cards skills characters wiki"),
		page("Skills", "/app/skills", "encyclopedia"),
		page("Compare", COMPARE_PATH, "support cards side by side effects limit break encyclopedia"),
		page("Collection", "/app/collection", "veterans owned cards history"),
		page("Your Posts", "/app/posts", "saved upvoted"),
		page("FAQ", "/faq", "questions income help"),
		page("Changelog", "/changelog", "patch notes updates"),
		page("Feedback", "/feedback", "bug report suggestion"),
		page("About", "/about"),
		page("Privacy Policy", "/privacy-policy"),
		page("Terms", "/terms"),
	]
}

/**
 * The banner to open for a card on several: the first still to end, because
 * that's the one a player can still act on, else the most recent.
 */
function pickBanner<T extends { banner_timeline: { end_date: string } }>(banners: T[], now: Date): T {
	const ending = (banner: T) => parseApiDate(banner.banner_timeline.end_date)?.getTime() ?? 0
	const sorted = [...banners].sort((a, b) => ending(a) - ending(b))
	return sorted.find((banner) => ending(banner) >= now.getTime()) ?? sorted[sorted.length - 1]
}

/** Each card once, against every banner featuring it. */
function groupByCard<B, C extends { id: number }>(banners: B[], cardsOf: (banner: B) => C[]): Map<number, { card: C; banners: B[] }> {
	const byCard = new Map<number, { card: C; banners: B[] }>()
	for (const banner of banners) {
		for (const card of cardsOf(banner)) {
			const seen = byCard.get(card.id)
			if (seen) seen.banners.push(banner)
			else byCard.set(card.id, { card, banners: [banner] })
		}
	}
	return byCard
}

const onBanner = (label: string, banner: { banner_timeline: { id: number; end_date: string } }) => ({
	detail: `${label} · ends ${formatDate(banner.banner_timeline.end_date)}`,
	href: timelineFocusHref({ kind: "banner", id: banner.banner_timeline.id }),
})

/** Everyone else's umas and cards: each on its banner, and none without one. */
function bannerEntries(sources: SearchSources, now: Date): SearchEntry[] {
	const entries: SearchEntry[] = []
	for (const { card: uma, banners } of groupByCard(sources.umaBanners, (banner) => banner.umas).values()) {
		entries.push({
			id: `uma-${uma.id}`,
			kind: "uma",
			title: uma.name,
			keywords: "",
			image: uma.portrait ?? uma.image,
			layers: uma.portrait_layers,
			small: uma.portrait_layers_small,
			umaId: uma.id,
			...onBanner("Uma Banner", pickBanner(banners, now)),
		})
	}
	for (const { card, banners } of groupByCard(sources.supportBanners, allRateUps).values()) {
		entries.push({
			id: `card-${card.id}`,
			kind: "card",
			title: card.name,
			keywords: "",
			image: card.image,
			...onBanner("Support Banner", pickBanner(banners, now)),
		})
	}
	return entries
}

/**
 * Early access's umas and cards: every one in the catalogue, opening its
 * Encyclopedia page. The detail line names its banner when it has one, else
 * says where it is out. A card's title is a keyword, since many share a name.
 */
function encyclopediaEntries(
	sources: SearchSources, umas: CatalogueUma[], cards: CatalogueSupportCard[], now: Date,
): SearchEntry[] {
	const umaBanners = groupByCard(sources.umaBanners, (banner) => banner.umas)
	const cardBanners = groupByCard(sources.supportBanners, allRateUps)
	const where = (onGlobal: boolean | undefined) => (onGlobal === false ? " · JP only" : "")
	const entries: SearchEntry[] = []
	for (const uma of umas) {
		if (uma.game_id == null) continue
		const banners = umaBanners.get(uma.id)?.banners
		const aliases = nicknamesOf(uma.character_id, sources.nicknames)
		entries.push({
			id: `uma-${uma.id}`,
			kind: "uma",
			title: uma.name,
			// The outfit's title, Global's or UmaTL's, so a title finds it as a card's does, and
			// its ids, as a skill's (board "Add Searchable Aliases", 2026-11-17).
			keywords: [uma.title, uma.game_id, uma.character_id, ...aliases].filter((part) => part != null && part !== "").join(" "),
			ids: [uma.game_id, uma.character_id].filter((id): id is number => id != null),
			aliases,
			image: uma.portrait ?? uma.image,
			layers: uma.portrait_layers,
			small: uma.portrait_layers_small,
			umaId: uma.id,
			detail: banners ? onBanner("Uma Banner", pickBanner(banners, now)).detail : `Uma${where(uma.on_global)}`,
			href: umaHref(uma.game_id),
		})
	}
	for (const card of cards) {
		if (card.game_id == null || card.placeholder) continue
		const banners = cardBanners.get(card.id)?.banners
		const line = [card.title, cardLine(card)].filter(Boolean).join(" · ")
		const aliases = nicknamesOf(card.character_id, sources.nicknames)
		entries.push({
			id: `card-${card.id}`,
			kind: "card",
			title: card.name,
			keywords: [card.title, card.game_id, card.character_id, ...aliases].filter((part) => part != null && part !== "").join(" "),
			ids: [card.game_id, card.character_id].filter((id): id is number => id != null),
			aliases,
			image: card.image,
			detail: banners ? `${line} · ${onBanner("Support Banner", pickBanner(banners, now)).detail}` : `${line}${where(card.on_global)}`,
			href: cardHref(card.game_id),
		})
	}
	return entries
}

/** What each paid banner answers to besides its name. */
const PAID_KEYWORDS: Record<PaidKind, string> = { step_up: "step up", scout: "paid scout", stamp: "paid stamp banner stamps" }

export function buildSearchEntries(sources: SearchSources, now: Date): SearchEntry[] {
	const entries = pageEntries()

	if (sources.umas && sources.cards) {
		entries.push(...encyclopediaEntries(sources, sources.umas, sources.cards, now))
	} else {
		entries.push(...bannerEntries(sources, now))
	}
	for (const stepUp of sources.stepUps) {
		entries.push({
			id: `step-up-${stepUp.id}`,
			kind: "banner",
			title: stepUp.name,
			keywords: PAID_KEYWORDS[paidKind(stepUp)] + (stepUp.groups ? ` ${stepUp.groups}` : ""),
			...onBanner(paidKind(stepUp) === "step_up" ? "Step-Up Banner" : paidName(stepUp), stepUp),
		})
	}
	for (const event of sources.events) {
		entries.push({
			id: `event-${event.event_type}-${event.id}`,
			kind: "event",
			title: event.name,
			detail: `${shortEventName(event)} guide · starts ${formatDate(event.start_date)}`,
			keywords: `${shortEventName(event)} pvp guide`,
			href: pvpEventHref(refForRaceEvent(event)),
		})
	}
	for (const scenario of sources.scenarios) {
		entries.push({
			id: `scenario-${scenario.id}`,
			kind: "banner",
			title: scenario.name,
			detail: "Scenario on the Timeline",
			keywords: "scenario",
			href: timelineFocusHref({ kind: "scenario", id: scenario.id }),
		})
	}
	for (const campaign of sources.campaigns) {
		entries.push({
			id: `campaign-${campaign.id}`,
			kind: "banner",
			title: campaign.name,
			detail: "Campaign on the Timeline",
			keywords: "campaign anniversary",
			href: timelineFocusHref({ kind: "anniversary", id: campaign.id }),
		})
	}
	for (const skill of sources.skills) {
		entries.push({
			id: `skill-${skill.id}`,
			kind: "skill",
			title: skill.name,
			detail: skill.description,
			// Every other name it answers to: UmaTL's, aliases (GameTora's
			// among them, never shown), the Japanese one. Searched, not drawn.
			keywords: (skill.other_names ?? []).join(" · "),
			image: skill.image,
			skillId: skill.id,
			gameId: skill.game_id ?? undefined,
			// Its page; a skill with no game id is read in the palette instead.
			...(skill.game_id != null ? { href: skillHref(skill.game_id) } : {}),
		})
	}
	return entries
}

const MAX_RESULTS = 30

export function createSearcher(entries: SearchEntry[]): (query: string) => SearchEntry[] {
	const fuse = new Fuse(entries, {
		keys: [
			{ name: "title", weight: 3 },
			{ name: "keywords", weight: 1 },
		],
		threshold: 0.4,
		ignoreLocation: true,
	})
	return (query) => {
		// An id: that skill, outfit or card alone, or every outfit and card of
		// a character by her 4-digit id. Fuse would score near-miss ids as hits.
		const id = query.trim()
		if (/^\d+$/.test(id)) {
			const wanted = Number(id)
			return entries.filter((entry) => entry.gameId === wanted || entry.ids?.includes(wanted)).slice(0, MAX_RESULTS)
		}
		// Fuse's ranking first, then any name the shared rule finds that Fuse's
		// fuzzy score missed ("mr cb" is "Mr. C.B.", utils/searchText.ts).
		const fuzzy = fuse.search(query, { limit: MAX_RESULTS }).map((result) => result.item)
		const seen = new Set(fuzzy)
		const missed = entries.filter((entry) => !seen.has(entry) && nameMatches(query, entry.title, ...(entry.aliases ?? [])))
		return [...fuzzy, ...missed].slice(0, MAX_RESULTS)
	}
}

const MAX_TEACHERS = 8

/** Who teaches a skill, by name, for the palette's detail view. */
export function skillTeachers(skillId: number, catalogue: PvpCatalogue): { umas: string[]; cards: string[] } {
	const names = (rows: { name: string; skills: { skill: number }[] }[]) => {
		const teaching = rows.filter((row) => row.skills.some((link) => link.skill === skillId)).map((row) => row.name)
		return [...new Set(teaching)].slice(0, MAX_TEACHERS)
	}
	return { umas: names(catalogue.umas), cards: names(catalogue.support_cards) }
}
