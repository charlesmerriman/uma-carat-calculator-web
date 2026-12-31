import type { FramedCardArt } from "../components/FramedCard"
import { cardFrameArt } from "../utils/cardFrame"
import { useMemo } from "react"
import { isCardEligible, isCardSelectable } from "../utils/selectorTickets"
import type { BannerUma, BannerSupport, Uma, SupportCard } from "../types"
import type { PortraitLayers } from "../types/portraitLayers"
import { outfitCharacter } from "../utils/characterNicknames"
import { umaPageId } from "../utils/encyclopediaRoutes"

/** One selectable card, flattened out of the banner catalogues. */
export interface EligibleCard {
	/** The card's own id — `Uma.id` or `SupportCard.id` depending on `pool`. */
	value: number
	label: string
	/** The game's id, which keys its Encyclopedia page; null when it has none. */
	pageId: number | null
	/** Her character's id, whose nicknames the picker's search also reads (never shown). */
	character: number | null
	image: string
	/**
	 * An uma's borderless art, drawn in the site's frame (FramedUma); null for
	 * a support card, which keeps its own art.
	 */
	portrait: string | null
	/** The uma's layered art (FramedUma `layers`); null for a support card. */
	portrait_layers: PortraitLayers | null
	/** The small copies of those two, or null until there are any. */
	portrait_layers_small: PortraitLayers | null
	/** A support card in the game's frame (FramedCard); null for an uma. */
	frame: FramedCardArt | null
	/** First JP banner date — the ordering key, and what eligibility is judged on. */
	firstJpDate: string | null
}

/** Which catalogue to draw from. Mirrors `BannerStepUp.card_type`. */
export type CardPool = "uma" | "support"

export interface EligibleCardCatalogueInput {
	pool: CardPool
	/** Cards released on JP after this are excluded. `null` = unrestricted. */
	jpCutoffDate: string | null
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
}

/**
 * A spreadsheet's "(All)" banner is a non-gacha catch-all, not a banner the
 * calculator presents to users. It carries card links purely for source-data
 * bookkeeping, so those links must not make their cards selectable.
 *
 * Judge the BANNER's own name, never its timeline's. A support-only week (a
 * new SSR with no new uma) has its timeline and uma banner both named "(All)",
 * while the support banner beside them is a real gacha banner under the card's
 * name. Testing the timeline hid SSR Sasami Anshinzawa, whose only banner is
 * one of those, from every selector and step-up (2026-11-18, a tester).
 *
 * Exported for the tests — this rule is invisible from outside and is exactly
 * the kind of thing a rewrite drops on the floor.
 */
export function isGachaBanner(name: string): boolean {
	return !/^\(all\)(?:\s+\d+)?$/i.test(name.trim())
}

/**
 * The catalogue of cards a selector ticket or a step-up may pick from: every
 * card on a real gacha banner, deduplicated, filtered to a JP cutoff AND to the
 * intrinsic gate (time-limited / non-★3 umas are never selectable), newest
 * release first.
 *
 * WHY THIS IS A HOOK AND NOT INLINE
 * ---------------------------------
 * It was inline in the ticket picker until the step-up selection picker
 * needed the same list. Two consumers of a rule set this fiddly — the "(All)"
 * exclusion, the inclusive cutoff, the null-date handling, the two-key sort —
 * is exactly the shape this repo has twice paid to un-duplicate
 * (`BannerTypeBadge`, and the two row components' banner selects).
 *
 * ORDERING
 * --------
 * Newest JP release first: the cutoff already caps the top of the list, so the
 * cards nearest it are the ones a user is choosing between. Dates are ISO
 * strings, so a plain string compare is chronological; sliced to the day
 * because the release date carries a time of day the ordering should ignore.
 * Name breaks ties, which is the common case — a banner releases several cards
 * on the same date.
 *
 * Cards with an unknown release date sort last. They only reach this list at
 * all under an unrestricted (null) cutoff, since `isCardEligible` refuses them
 * under a real one.
 */
export function useEligibleCardCatalogue({
	pool,
	jpCutoffDate,
	umaBannerData,
	supportBannerData,
}: EligibleCardCatalogueInput): EligibleCard[] {
	return useMemo(
		() => buildEligibleCardCatalogue({ pool, jpCutoffDate, umaBannerData, supportBannerData }),
		[pool, jpCutoffDate, umaBannerData, supportBannerData]
	)
}

/**
 * The hook's body, callable outside React.
 *
 * Split out so the rules above can be tested directly rather than through a
 * rendered component — the logic has no React in it, and the hook is only the
 * memo wrapper.
 */
export function buildEligibleCardCatalogue({
	pool,
	jpCutoffDate,
	umaBannerData,
	supportBannerData,
}: EligibleCardCatalogueInput): EligibleCard[] {
	const seen = new Map<number, Omit<EligibleCard, "value">>()

	const addEligibleCards = <Card extends Uma | SupportCard>(
		cards: Card[],
		portraitOf: (card: Card) => string | null,
		layersOf: (card: Card) => Pick<Uma, "portrait_layers" | "portrait_layers_small"> = () => ({}),
		frameOf: (card: Card) => FramedCardArt | null = () => null,
		// An uma has her outfit's game id; a card carries its character.
		characterOf: (card: Card) => number | null = () => null,
		pageOf: (card: Card) => number | null = () => null
	): void => {
		for (const card of cards) {
			if (seen.has(card.id)) continue
			// BOTH gates. The intrinsic one first because it is unconditional —
			// a time-limited or non-★3 uma is off the list even when the cutoff
			// is null and every date qualifies.
			if (!isCardSelectable(card)) continue
			if (!isCardEligible(card.first_jp_date, jpCutoffDate)) continue
			seen.set(card.id, {
				label: card.name,
				pageId: pageOf(card),
				character: characterOf(card),
				image: card.image,
				portrait: portraitOf(card),
				portrait_layers: layersOf(card).portrait_layers ?? null,
				portrait_layers_small: layersOf(card).portrait_layers_small ?? null,
				frame: frameOf(card),
				firstJpDate: card.first_jp_date,
			})
		}
	}

	if (pool === "uma") {
		for (const banner of umaBannerData) {
			if (!isGachaBanner(banner.name)) continue
			addEligibleCards(banner.umas, (uma) => uma.portrait ?? uma.image, (uma) => uma, undefined, (uma) => outfitCharacter(uma.game_id), umaPageId)
		}
	} else {
		for (const banner of supportBannerData) {
			if (!isGachaBanner(banner.name)) continue
			addEligibleCards(banner.support_cards, () => null, undefined, cardFrameArt, (card) => card.character_id ?? null, (card) => card.game_id ?? null)
		}
	}

	return [...seen.entries()]
		.map(([value, card]) => ({ value, ...card }))
		.sort((a, b) => {
			const aDate = a.firstJpDate?.slice(0, 10) ?? ""
			const bDate = b.firstJpDate?.slice(0, 10) ?? ""
			if (aDate !== bDate) return bDate.localeCompare(aDate)
			return a.label.localeCompare(b.label)
		})
}

/** The lists already built, by the banner data they came from, then by cutoff. */
const builtCatalogues = new WeakMap<BannerUma[] | BannerSupport[], Map<string | null, readonly EligibleCard[]>>()

/**
 * The same catalogue, built once per pool and cutoff and handed out again until
 * the banner data itself changes. For code that asks outside React and per row,
 * where useMemo can't be called: a planner row draws a step-up's default pick,
 * and sorting every card for it ran on each key press (BannerArt).
 *
 * Keyed on the banner array, which the provider replaces whole on a load and
 * never changes in place. The list is shared by everyone who asks, so it is
 * readonly: copy it before changing it.
 */
export function sharedCardCatalogue(input: EligibleCardCatalogueInput): readonly EligibleCard[] {
	// Only the pool's own banners matter, so a change to the other pool's keeps this one's lists.
	const source = input.pool === "uma" ? input.umaBannerData : input.supportBannerData
	let byCutoff = builtCatalogues.get(source)
	if (!byCutoff) builtCatalogues.set(source, (byCutoff = new Map()))
	let catalogue = byCutoff.get(input.jpCutoffDate)
	if (!catalogue) byCutoff.set(input.jpCutoffDate, (catalogue = buildEligibleCardCatalogue(input)))
	return catalogue
}
