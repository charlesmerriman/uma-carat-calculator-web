/**
 * /app/cards/<game id>: one support card's page. From GET
 * /encyclopedia/cards/<game id>, plus its banners from /calculator-data.
 *
 * The hero draws the card large in the site's own frame (FramedCard), washed
 * in the card type's colour; when the player owns it, the limit break
 * diamonds sit on the art. That settles the owner's first-round answer 5
 * ("bordered picture for now, revisit with the visual overhaul"): framed, as
 * in the Collection. A card with no frameless art yet still draws its
 * bordered picture (FramedCard's own fallback).
 *
 * Its effects at every level are CardEffects (Phase 2), first on the page:
 * they are what a card is for.
 */

import { useAdminTarget } from "../../hooks/useAdminTarget"
import { useParams } from "react-router-dom"
import { FramedCard } from "../FramedCard"
import { useCardPage } from "../../services/encyclopediaQueries"
import { useCalculatorDataSafe } from "../../services/CalculatorContext"
import type { CardPageData } from "../../types/encyclopedia"
import { CARD_TYPE_COLORS } from "../../utils/cardTypes"
import { cardReleases } from "../../utils/encyclopediaBanners"
import { CARD_LIST_PATH, parseGameId } from "../../utils/encyclopediaRoutes"
import { firstEventGivingCard } from "../../utils/storyEvents"
import { firstMeetingFor } from "../../utils/cardRelease"
import { EncyclopediaFrame } from "./EncyclopediaTabs"
import {
	Crumbs, DetailLoading, EmptyNote, Hero, JapaneseName, JumpBar, NotFound, OwnedLine, RarityTag, Section, SubHeading,
	TranslationCredit, TypeTag, WhereTag, type JumpItem, Page,
} from "./pieces"
import { BannerLinks, CardList, OutfitList, ReleaseFacts } from "./facts"
import { CardEffects } from "./CardEffects"
import { CompareButton } from "../compare/CompareButton"
import { SkillList } from "./skillRows"
import { PAGE_CONTAINER, limitBreakWords } from "../../utils/encyclopedia"
import { useHeroArrival } from "../../hooks/useEncyclopediaMotion"
import { useOwned } from "../../hooks/useOwned"
import { useNicknamesTool } from "../../hooks/useNicknamesTool"

export const CardPage = () => (
	<EncyclopediaFrame>
		<div className={PAGE_CONTAINER}>
			<CardPageBody />
		</div>
	</EncyclopediaFrame>
)

const CardPageBody = () => {
	const gameId = parseGameId(useParams().gameId)
	// Its title and description are AppRouteMeta's, from the same cache entry
	// (utils/encyclopediaMeta.ts).
	const page = useCardPage(gameId)

	if (gameId === null || page.data === null) return <NotFound />
	if (page.isError) return <EmptyNote>This page didn't load. Reload to try again.</EmptyNote>
	return (
		<>
			<DetailLoading kind="card" ready={page.data !== undefined}>Loading the card…</DetailLoading>
			{page.data && <CardDetail card={page.data} />}
		</>
	)
}

export function CardDetail({ card }: { card: CardPageData }) {
	// The banners and the hero's dates come from /calculator-data, which this
	// page doesn't wait for (it renders outside the /app loading gate). They
	// draw once it lands; until then the dates hold their place.
	const calculator = useCalculatorDataSafe()
	// Admin view: the hero is the card.
	const adminTarget = useAdminTarget("supportcard", card.id)
	useHeroArrival(card.id)
	useNicknamesTool({ kind: "card", character: card.character_id }, card.name)
	const datesPending = calculator?.isLoading ?? false
	const limitBreak = useOwned().cards.get(card.id)
	const releases = cardReleases(calculator?.supportBannerData ?? [], card.id)
	const isGroup = card.card_type === "group"
	const hints = card.skills.filter((skill) => skill.source === "hint")
	const events = card.skills.filter((skill) => skill.source === "event")
	// A card on no banner is dated by the first event that gives it (an event's free
	// SSR, as the card list sorts it: withEventDates), else the game's own Global date
	// (most Rs and SRs). Only a banner's or an event's date can be the site's estimate.
	const givenBy = releases.globalDate ? undefined : firstEventGivingCard(calculator?.storyEventData ?? [], card.id)
	const globalDate = releases.globalDate ?? givenBy?.start_date ?? card.released_at
	const predicted = releases.globalDate !== null ? releases.predicted : Boolean(givenBy?.is_predicted)
	const firstMeeting = firstMeetingFor(globalDate, calculator?.championsMeetingData ?? [])

	const effects = card.effects ?? []
	const caps = card.caps ?? []
	const hasEffects = effects.length > 0 && caps.length > 0

	const jump = ([
		hasEffects && { id: "effects", label: "Effects", count: effects.length },
		card.skills.length > 0 && { id: "skills", label: "Skills", count: card.skills.length },
		releases.banners.length > 0 && { id: "banners", label: "Banners", count: releases.banners.length },
		card.outfits.length > 0 && { id: "trainees", label: "As a Trainee", count: card.outfits.length },
		card.cards.length > 0 && { id: "cards", label: "Other Cards", count: card.cards.length },
	] as (JumpItem | false)[]).filter((item): item is JumpItem => Boolean(item))

	return (
		<Page colours={card.colours}>
			<Crumbs list="Support Cards" listPath={CARD_LIST_PATH} name={card.title || card.name} />
			<Hero
				adminTarget={adminTarget}
				// Her character's colours when the game files have them; a group card,
				// which stands for several characters, wears its type's colour.
				accent={card.colours ? undefined : CARD_TYPE_COLORS[card.card_type]}
				shape="card"
				entry={`No. ${card.game_id}`}
				ghost={card.jp_name || undefined}
				art={<FramedCard card={card} limitBreaks={limitBreak ?? null} alt={card.name} className="enc-hero__art--card" first />}
				eyebrow="Support card"
				name={card.name}
				title={card.title}
				japanese={<JapaneseName name={card.jp_name} title={card.jp_title} />}
				tags={
					<>
						<RarityTag rarity={card.rarity} />
						<TypeTag type={card.card_type} />
						<WhereTag onGlobal={card.on_global} />
					</>
				}
				lead={card.purpose || undefined}
				owned={limitBreak !== undefined && <OwnedLine tab="cards" detail={limitBreakWords(limitBreak)} />}
				facts={
					<ReleaseFacts
						pending={datesPending}
						jpDate={releases.jpDate}
						globalDate={globalDate}
						predicted={predicted}
						firstMeeting={firstMeeting}
					/>
				}
			/>
			<JumpBar items={jump} />

			{hasEffects && (
				<CardEffects
					id="effects"
					accent={CARD_TYPE_COLORS[card.card_type]}
					effects={effects}
					caps={caps}
					unique={card.unique_effect ?? null}
					limitBreak={limitBreak}
					action={<CompareButton gameId={card.game_id} limitBreak={limitBreak} />}
				/>
			)}
			{card.skills.length > 0 && (
				<Section id="skills" title="Skills" count={card.skills.length}>
					{/* What training with it can hint, beside what its events hand over. */}
					<div className="enc-split">
						{hints.length > 0 && (
							<div className="enc-group">
								<SubHeading>Skill Hints</SubHeading>
								<SkillList skills={hints} className="enc-skills enc-skills--two" />
							</div>
						)}
						{events.length > 0 && (
							<div className="enc-group">
								<SubHeading>Skills from Events</SubHeading>
								<SkillList skills={events} className="enc-skills enc-skills--one" />
							</div>
						)}
					</div>
				</Section>
			)}
			{releases.banners.length > 0 && (
				<Section id="banners" title="Banners" count={releases.banners.length}>
					<BannerLinks banners={releases.banners} />
				</Section>
			)}
			{(card.outfits.length > 0 || card.cards.length > 0) && (
				<div className="enc-two">
					{card.outfits.length > 0 && (
						<Section id="trainees" title={isGroup ? "Its Members As Trainees" : `${card.name} As a Trainee`} count={card.outfits.length}>
							<OutfitList outfits={card.outfits} />
						</Section>
					)}
					{card.cards.length > 0 && (
						<Section id="cards" title={`${card.name}'s Other Cards`} count={card.cards.length}>
							<CardList cards={card.cards} />
						</Section>
					)}
				</div>
			)}
			{card.uses_translation && <TranslationCredit />}
		</Page>
	)
}
