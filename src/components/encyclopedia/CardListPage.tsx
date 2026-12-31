/**
 * /app/cards: every support card, from the PvP catalogue (GET /pvp-catalogue,
 * public). Search by name, title or id, filter by type, rarity, where it is
 * out, the effects it has, the kind of gold skill it gives and the year it came
 * out, sort by name, release, game id or what a card gives for one effect
 * (at max limit break or the player's own; notes/card-effect-sort-plan.md),
 * either way round; a tile opens the card's page. Placeholder cards ("your
 * best SSR Speed") are stand-ins, not game cards, so they have no page and
 * aren't here.
 *
 * A tile is the card in the site's own frame (FramedCard), which already
 * carries its type icon, so under it go only the name, the title and the
 * rarity, then what the list is sorted by (an effect, the id, the date) and the
 * card's value for each picked filter (utils/encyclopediaFacts.ts). The type's
 * word is still there for a screen reader.
 *
 * Every card is drawn, hundreds of them, so a tile draws again only when
 * something on it changed (memo, CardTile), and the grid follows the search box
 * and the chips a moment later (useDeferredValue): a letter shows at once,
 * however many tiles its answer brings back.
 */

import { memo, useDeferredValue, useMemo, useRef } from "react"
import { useRememberedFilter, useRememberedPicks } from "../../hooks/useRememberedFilter"
import { useCollectionFilter, useSharedWhere } from "../../hooks/useSharedFilters"
import { FramedCard } from "../FramedCard"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { GlidingList } from "../../motion/library/GlidingList"
import { CARD_TYPE_LABELS } from "../../utils/cardTypes"
import { cardHref } from "../../utils/encyclopediaRoutes"
import { TYPE_FILTERS } from "../../utils/skillSearch"
import { EncyclopediaFrame } from "./EncyclopediaTabs"
import { GroupedGrid } from "./groups"
import { TileFacts } from "./TileFacts"
import { cardIdKey, effectKey, groupsFor, letterKey, mergeSmallGroups, releaseKey, releaseYear } from "../../utils/encyclopediaGroups"
import { Count, SearchBox, Toolbar } from "./listFilters"
import { Chips, EffectFilter, EffectSortSelect, PickChips, SortControl } from "../filters/filterParts"
import { useCardEffects } from "../../services/encyclopediaQueries"
import { useEntryDates } from "../../hooks/useEntryDates"
import { EmptyNote, GridSkeleton, JpTag, OwnedMark, RarityTag, TileLink, TranslationCredit } from "./pieces"
import {
	CARD_SORT_OPTIONS, EFFECT_AT_OPTIONS, LIST_CONTAINER, RARITY_OPTIONS, REVERSED_VALUES, TYPE_OPTIONS,
	countLine, effectReading, effectValue, filterCards, listWhere, ownedMatches, sortByEffect,
	sortList, values,
	type CardSortOrder, type EffectAt,
} from "../../utils/encyclopedia"
import { RARITY_PICKS, TYPE_PICKS, cardDetailsPass, effectChoices, goldOptions, yearOptions, type CardPicks } from "../../utils/encyclopediaFilters"
import type { CatalogueSupportCard } from "../../types/pvpTeam"
import { cardFacts, type CardFactsContext } from "../../utils/encyclopediaFacts"
import { MATCH_OPTIONS, knownPicks, pickTokens, type Match } from "../../utils/listFilters"

const GOLD_VALUES = values(TYPE_FILTERS)

export const CardListPage = () => (
	<EncyclopediaFrame column="96rem">
		<CardListBody />
	</EncyclopediaFrame>
)

const CardListBody = () => {
	const catalogue = usePvpCatalogue()
	// Remembered for the tab, so a trip to a card's page and back keeps them (useRememberedFilter).
	const [query, setQuery] = useRememberedFilter<string>("cards:query", "")
	const [types, setTypes] = useRememberedPicks("cards:type", values(TYPE_OPTIONS))
	const [rarities, setRarities] = useRememberedPicks("cards:rarity", values(RARITY_OPTIONS))
	// Where and Collection are every list's; their controls are in the screen's header (SharedFilters).
	const [sharedWhere] = useSharedWhere()
	const where = listWhere(sharedWhere)
	const { owned, showOwned, ownedFilter } = useCollectionFilter()
	const [sort, setSort] = useRememberedFilter<CardSortOrder>("cards:sort", "name", values(CARD_SORT_OPTIONS))
	const [reversedFlag, setReversed] = useRememberedFilter<string>("cards:sort-reversed", "0", REVERSED_VALUES)
	const reversed = reversedFlag === "1"
	// "By effect": which effect type (as text; "" = the first the data has) and at which limit break.
	const [effectPick, setEffectPick] = useRememberedFilter<string>("cards:effect", "")
	const [effectAtPick, setEffectAt] = useRememberedFilter<EffectAt>("cards:effect-at", "max", values(EFFECT_AT_OPTIONS))
	const byEffect = sort === "effect"
	// The Effect filter: effect types as text, the ids the game gives them.
	const [hasEffects, setHasEffects] = useRememberedFilter<string>("cards:has-effect", "")
	const effectPicks = useMemo(() => (hasEffects ? hasEffects.split(",") : []), [hasEffects])
	const setEffectPicks = (picks: string[]) => setHasEffects(picks.join(","))
	const [effectMatch, setEffectMatch] = useRememberedFilter<Match>("cards:effect-match", "all", values(MATCH_OPTIONS))
	const [golds, setGolds] = useRememberedPicks("cards:gold", GOLD_VALUES)
	const [yearText, setYearText] = useRememberedFilter<string>("cards:year", "")
	const years = useMemo(() => (yearText ? yearText.split(",") : []), [yearText])
	// Fetched only once an effect is sorted or filtered by, or the filters that offer
	// them are open (EffectFilter); until it lands the list keeps name order.
	const effects = useCardEffects(byEffect || effectPicks.length > 0)
	const effectData = byEffect ? effects.data ?? null : null
	const filteringByEffect = effectPicks.length > 0
	const allEffects = effects.data ?? null
	const effectType = effectData?.types.find((entry) => String(entry.type) === effectPick) ?? effectData?.types[0] ?? null
	const catalogueCards = catalogue.status === "ready" ? catalogue.catalogue.support_cards : undefined
	const dates = useEntryDates("support", catalogueCards)
	// What the list can be filtered by, read off the whole list. Before the filtering: a pick it doesn't offer is ignored.
	const listed = useMemo(() => (catalogueCards ?? []).filter((card) => card.game_id != null && !card.placeholder), [catalogueCards])
	const goldPicks = useMemo(() => goldOptions(listed), [listed])
	const yearPicks = useMemo(() => yearOptions(listed.map((card) => releaseYear(dates.get(card.id)))), [listed, dates])
	const effectOptions = useMemo(() => effectChoices(allEffects), [allEffects])
	const picked = useMemo(
		() => ({ effects: knownPicks(effectOptions, effectPicks), effectMatch, golds: knownPicks(goldPicks, golds), years: knownPicks(yearPicks, years) }),
		[effectOptions, effectPicks, effectMatch, goldPicks, golds, yearPicks, years]
	)
	// "My limit break" only means something with a Collection; without one it reads as max.
	const effectAt: EffectAt = showOwned ? effectAtPick : "max"
	const limitBreakOf = useMemo(
		() => (card: { id: number }) => (effectAt === "max" ? 4 : owned.cards.get(card.id) ?? null),
		[effectAt, owned]
	)
	const cards = useMemo(
		() => (catalogue.status === "ready"
			? sortList(
				filterCards(catalogue.catalogue.support_cards, query, types, rarities, where, catalogue.catalogue.character_nicknames)
					.filter((card) => ownedMatches(ownedFilter, owned.cards, card.id))
					.filter((card) => cardDetailsPass(card, picked, dates, allEffects)),
				// Until the effects land, "By effect" keeps name order.
				sort === "effect" ? "name" : sort,
				dates,
				sort === "effect" ? false : reversed,
			)
			: []),
		[catalogue, query, types, rarities, where, owned, ownedFilter, picked, allEffects, sort, dates, reversed]
	)
	const shown = useMemo(
		() => (effectData && effectType ? sortByEffect(cards, effectType.type, limitBreakOf, effectData, reversed) : cards),
		[cards, effectData, effectType, limitBreakOf, reversed]
	)

	// Headings for the whole list, whatever it is sorted by: a letter, a quarter,
	// a rarity or an effect's value (utils/encyclopediaGroups.ts), filtered or not.
	const groups = useMemo(() => {
		if (byEffect) {
			// Until the effects land the list is in name order, so it gets no headings.
			if (!effectData || !effectType) return null
			const format = effectType.format
			const byValue = groupsFor(shown, (card) => {
				const row = effectData.cards[String(card.id)]
				const at = limitBreakOf(card)
				const reading = at !== null && row ? effectReading(row, effectType.type, at) : null
				return effectKey(reading?.value ?? null, at !== null, format)
			})
			// A value only one or two cards reach (a unique effect's) shares its neighbour's heading.
			return mergeSmallGroups(byValue, 3, (low, high) => `${effectValue(low, format)} to ${effectValue(high, format)}`)
		}
		return groupsFor(shown, (card) => {
			if (sort === "release") return releaseKey(dates.get(card.id))
			if (sort === "game_id") return cardIdKey(card)
			return letterKey(card.name)
		})
	}, [shown, byEffect, effectData, effectType, limitBreakOf, sort, dates])

	const setYears = (picks: string[]) => setYearText(picks.join(","))
	const tokens = [
		...pickTokens({ filter: "type", options: TYPE_PICKS, picks: types, onChange: setTypes }),
		...pickTokens({ filter: "rarity", options: RARITY_PICKS, picks: rarities, onChange: setRarities }),
		...pickTokens({ filter: "effect", options: effectOptions, picks: effectPicks, onChange: setEffectPicks }),
		...pickTokens({ filter: "gold", options: goldPicks, picks: golds, onChange: setGolds, word: (label) => `Gold: ${label}` }),
		...pickTokens({ filter: "year", options: yearPicks, picks: years, onChange: setYears }),
	]
	// An effect filter with nothing to read yet would show every card, then drop most of them.
	const waiting = catalogue.status === "loading" || (filteringByEffect && effects.isPending)

	// Matched by "any", each has some of the picked effects, so the tiles have different numbers of lines.
	const uneven = picked.effectMatch === "any" && picked.effects.length > 1

	// What every tile reads besides its own card: the same object until one of these changes.
	const look = useMemo<CardLook>(
		() => ({ picked, sort, dates, golds: goldPicks, effects: allEffects, sortedEffect: effectType }),
		[picked, sort, dates, goldPicks, allEffects, effectType]
	)
	// Everything asked of the list but the search: what the tiles slide for (GlidingList).
	// An effect sort is in place once its numbers have landed.
	const asked = JSON.stringify([where, ownedFilter, types, rarities, sort, reversed, effectPicks, effectMatch, golds, years, effectAtPick, effectType?.type])
	// Everything under the controls, as one answer: the skeleton, the note and the
	// grid then change together, never a new list under the last one's headings.
	const answer = useMemo(
		() => ({
			state: waiting ? "waiting" as const : catalogue.status, asked, shown, groups, uneven, look,
			ownedCards: showOwned ? owned.cards : null, limitBreakOf,
		}),
		[waiting, catalogue.status, asked, shown, groups, uneven, look, showOwned, owned, limitBreakOf]
	)
	const drawn = useDeferredValue(answer)
	const listRef = useRef<HTMLUListElement>(null)

	// One element while its answer is the same, so a letter doesn't walk every tile to find none changed.
	const grid = useMemo(() => (
		<GroupedGrid
			scope="cards"
			listRef={listRef}
			items={drawn.shown}
			groups={drawn.groups}
			tile={(card) => (
				<CardTile
					key={card.id}
					card={card}
					look={drawn.look}
					limitBreak={drawn.ownedCards?.get(card.id)}
					readAt={drawn.limitBreakOf(card)}
				/>
			)}
			noun={["card", "cards"]}
			className={`enc-grid enc-grid--cards${drawn.uneven ? " enc-grid--uneven" : ""}`}
		/>
	), [drawn])

	return (
		<div className={LIST_CONTAINER}>
			<Toolbar
				scope="cards"
				search={<SearchBox label="Search support cards" placeholder="Search by name or ID..." value={query} onChange={setQuery} />}
				count={drawn.state === "ready" && <Count>{countLine(drawn.shown.length, "card", "cards")}</Count>}
				tokens={tokens}
				sharedOn={Number(where !== "all") + Number(ownedFilter !== "all")}
				quick={
					<>
						<PickChips label="Type" options={TYPE_PICKS} picks={types} onChange={setTypes} />
						<PickChips label="Rarity" options={RARITY_PICKS} picks={rarities} onChange={setRarities} />
					</>
				}
				more={
					<>
						<EffectFilter selectClass="field" picks={effectPicks} onChange={setEffectPicks} match={effectMatch} onMatch={setEffectMatch} />
						{goldPicks.length > 0 && <PickChips label="Gold skill" options={goldPicks} picks={golds} onChange={setGolds} />}
						{yearPicks.length > 0 && <PickChips label="Released" options={yearPicks} picks={years} onChange={setYears} />}
					</>
				}
				sort={
					<>
						<SortControl
						selectClass="field"
							options={CARD_SORT_OPTIONS}
							value={sort}
							onChange={setSort}
							reversed={reversed}
							onReverse={() => setReversed(reversed ? "0" : "1")}
						>
							{byEffect && effectData && effectType && (
								<EffectSortSelect selectClass="field" options={effectOptions} value={String(effectType.type)} onChange={setEffectPick} />
							)}
						</SortControl>
						{byEffect && showOwned && <Chips label="At" options={EFFECT_AT_OPTIONS} value={effectAt} onChange={setEffectAt} />}
					</>
				}
			/>
			{(byEffect || filteringByEffect) && effects.isError && <EmptyNote>The card effects didn't load. Reload to try again.</EmptyNote>}
			{drawn.state === "waiting" ? (
				<GridSkeleton label="Loading support cards" tall />
			) : drawn.state === "error" ? (
				<EmptyNote>The card list didn't load. Reload the page to try again.</EmptyNote>
			) : drawn.shown.length === 0 ? (
				<EmptyNote>No card matches that.</EmptyNote>
			) : <GlidingList on={drawn.asked} list={listRef}>{grid}</GlidingList>}
			{/* A JP-only card's title is UmaTL's until Global (or an editor) names it. */}
			{drawn.shown.some((card) => !card.on_global && card.title) && <TranslationCredit what="Some JP only titles are" />}
		</div>
	)
}

/** What a card's lines are worked out from besides the card: the list's sort, filters and data. */
type CardLook = Omit<CardFactsContext, "limitBreak"> & { picked: CardPicks }

const CardTile = memo(function CardTile({ card, look, limitBreak, readAt }: {
	card: CatalogueSupportCard
	look: CardLook
	/** The player's own copy, with its tick and diamonds; undefined for a card they don't have. */
	limitBreak: number | undefined
	/** The limit break an effect sort reads this card at. */
	readAt: number | null
}) {
	const { picked, ...context } = look
	return (
		<li>
			<TileLink resource="supportcard" recordId={card.id} to={cardHref(card.game_id as number)} className="enc-tile">
				{limitBreak !== undefined && <OwnedMark />}
				<FramedCard card={card} limitBreaks={limitBreak ?? null} className="enc-tile__art--card" />
				<span className="enc-tile__name">{card.name}</span>
				{card.title && <span className="enc-tile__sub">{card.title}</span>}
				<span className="enc-tile__facts">
					<RarityTag rarity={card.rarity} />
					<span className="sr-only">{CARD_TYPE_LABELS[card.card_type ?? ""]}</span>
					{!card.on_global && <JpTag />}
				</span>
				<TileFacts facts={cardFacts(card, picked, { ...context, limitBreak: readAt })} />
			</TileLink>
		</li>
	)
})
