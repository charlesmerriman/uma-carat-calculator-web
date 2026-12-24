/**
 * A plan's card picker: the team builder's (PvpCardPicker) in the game's
 * skin, with what Team Trials adds to it (notes/team-trials-plan-3.md, items
 * 4 and 5, the team 2026-12-18). Its own file so the plan column only opens
 * it, and the PvP pickers stay as they are.
 *
 *   - WHICH CARDS, under the header: Global only, By her release, All
 *     (utils/teamTrialsCards.ts cardPasses, on utils/globalAvailability.ts).
 *     "By her release" is the default: for an uma out on Global it lists
 *     what Global has now (the same as Global only), and for one coming it
 *     adds the cards out by her first Global date. With no date for her yet
 *     it can't be read, so it isn't offered and the list starts on Global only.
 *     Under All a card not out carries the uma list's tag (availabilityTag):
 *     when it comes out, or JP only. The other two choices list only cards
 *     she can have, so a date there says nothing (the team, 2026-12-21).
 *   - GOLD SKILLS under each card's name (cardGolds): the skill's icon and
 *     name, for a card out or not. A press on one opens the skill's popup, the
 *     Encyclopedia's own (useSkillPopup), and never picks the card. `CardGolds`
 *     is also the deck's: a chosen card carries the same chips over its art. A
 *     name that is UmaTL's is credited in the picker's foot (GoldsCredit).
 *   - THE BOOK on each tile (`pageLinks`): a plan saves every edit, so
 *     leaving for the Encyclopedia loses nothing, the rule that gates it.
 *
 * The deck rules are PvP's own (cardBlockReason): a card twice, her own
 * card, two of one uma; the server checks the same.
 *
 * Inside the /app loading gate: it reads the clock and the banners.
 */

import { memo, useEffect, useMemo, useRef, useState, type RefObject } from "react"
import { Link } from "react-router-dom"
import { useGlobalAvailability } from "../../hooks/useGlobalAvailability"
import { useSkillPopup } from "../../hooks/useSkillPopup"
import type { CatalogueGoldSkill, CatalogueSkill, CatalogueUma } from "../../types/pvpTeam"
import type { TrialsPlannedRunner } from "../../types/teamTrials"
import { availabilityTag } from "../../utils/globalAvailability"
import { cardBlockReason } from "../../utils/pvpTeams"
import type { OwnedForPicker } from "../../utils/roster"
import { CARD_RELEASE_OPTIONS, cardGolds, cardPasses, goldsNeedCredit, umaReadyAt, type CardReleaseFilter } from "../../utils/teamTrialsCards"
import type { TrialsBook } from "../../utils/teamTrialsLineup"
import { nameLang } from "../../utils/skillList"
import { skillHref, UMATL_URL } from "../../utils/skillSearch"
import { PvpCardPicker } from "../pvp/PvpCardPicker"
import type { DeckCatalogue } from "./PlannedRunnerColumn"

const NO_PICKS = new Set<number>()
const NO_GOLDS: CatalogueGoldSkill[] = []
/** Read only for an uma's letters; a support card has none. */
const NO_EVENT = { surface_type: "", distance: "", length: "" }

/**
 * The release filter last picked, kept until the page reloads (like the team
 * pickers' rarity and type). Null until one is picked: the default.
 */
let rememberedRelease: CardReleaseFilter | null = null

export function TrialsCardPicker({ book, runner, plan, slot, borrowed, title, cards, skillsById, owned, selectedId, onPick, onRemove, onClose }: {
	book: TrialsBook
	/** Her outfit: "By her release" reads her Global date. */
	runner: CatalogueUma
	plan: Pick<TrialsPlannedRunner, "uma" | "style" | "cards">
	slot: number
	/** The borrowed slot: a friend's card, so Owned only starts off there. */
	borrowed: boolean
	title: string
	cards: DeckCatalogue
	skillsById: Map<number, CatalogueSkill>
	owned: OwnedForPicker | null
	selectedId: number | null
	onPick: (id: number) => void
	onRemove?: () => void
	onClose: () => void
}) {
	// Each card's and her standing on Global, read at the clock of this opening.
	const global = useGlobalAvailability()
	const readyAt = umaReadyAt(global.uma(runner), global.releases.umas.get(runner.id), global.now)
	const [picked, setPicked] = useState<CardReleaseFilter | null>(rememberedRelease)
	// Her date unknown: "By her release" can't be read (and isn't offered), so it falls to Global only.
	const wanted = picked ?? "hers"
	const filter: CardReleaseFilter = wanted === "hers" && readyAt === null ? "global" : wanted
	const choose = (next: CardReleaseFilter) => {
		setPicked(next)
		rememberedRelease = next
	}
	const items = useMemo(
		() => cards.list.filter((card) => cardPasses(filter, global.card(card), global.releases.supports.get(card.id), readyAt)),
		[cards.list, filter, global, readyAt]
	)

	const goldsById = useMemo(() => new Map(cards.list.map((card) => [card.id, cardGolds(card, skillsById)])), [cards.list, skillsById])

	return (
		<PvpCardPicker
			pool="support"
			items={items}
			owned={owned}
			place={borrowed ? "borrow" : "card"}
			title={title}
			skillsById={skillsById}
			event={NO_EVENT}
			style={null}
			recommended={NO_PICKS}
			// The deck rules a PvP team's deck follows (the server checks the same: pvp_teams.check_deck).
			blockReason={(id) => cardBlockReason({ position: 0, uma: plan.uma, style: plan.style, cards: plan.cards }, slot, id, { umasById: book.umasById, cardsById: cards.byId })}
			noteFor={(id) => {
				// Only All holds cards she can't have yet: when one comes out (maybe predicted), or JP only.
				const card = filter === "all" ? cards.byId.get(id) : undefined
				return card ? availabilityTag(global.card(card), global.releases.supports.get(id), global.now) : null
			}}
			tileExtra={(id) => <CardGolds golds={goldsById.get(id) ?? NO_GOLDS} overPicker />}
			foot={(ids) => (ids.some((id) => goldsNeedCredit(goldsById.get(id) ?? NO_GOLDS)) ? <GoldsCredit /> : null)}
			tabs={<ReleaseSwitch value={filter} hers={readyAt !== null} onChange={choose} />}
			pageLinks
			selectedId={selectedId}
			onPick={onPick}
			onRemove={onRemove}
			skin="g-cards"
			onClose={onClose}
		/>
	)
}

/**
 * Global only, By her release, All: a segmented switch in the picker's own
 * look (its rarity switch's). With no Global date for her, "By her release"
 * can't be read and is left out (not drawn dimmed).
 */
function ReleaseSwitch({ value, hers, onChange }: { value: CardReleaseFilter; hers: boolean; onChange: (next: CardReleaseFilter) => void }) {
	return (
		<div className="flex w-fit gap-0.5 rounded-lg bg-gray-900/70 p-0.5" role="group" aria-label="Release">
			{CARD_RELEASE_OPTIONS.filter((option) => hers || option.value !== "hers").map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className={`rounded-md px-2.5 py-0.5 text-xs font-medium transition ${
						value === option.value ? "bg-gray-700 text-brand shadow-sm" : "text-gray-400 hover:bg-gray-800 hover:text-gray-100"
					}`}
				>
					{option.label}
				</button>
			))}
		</div>
	)
}

/**
 * A card's gold skills under its name: the game's icon and the name, on a light gold tint.
 * The plan's deck draws the same chips over a chosen card's art (PlannedRunnerColumn.tsx PlanKit).
 *
 * One gold is a chip whose name may wrap. Two to four (cards still to come)
 * are one list, a line each, so a tile holds four in about the room one takes
 * (teamTrials.css, `data-many`); a name cut short is whole in its popup.
 *
 * Each is a link, so this sits BESIDE the tile's button, never in it.
 *
 * WHAT THE PICKER'S LIST COSTS. It draws up to 560 tiles and about 480 chips,
 * and a popup per chip doubled the time it takes to open (0.7 s to 1.5 s at a
 * phone's speed, 2026-12-22). So there a chip gets its popup as it comes near
 * the screen (useNearList) and is a plain link before that; and `memo`, since
 * the picker redraws every tile on every letter typed.
 */
export const CardGolds = memo(function CardGolds({ golds, overPicker }: {
	golds: CatalogueGoldSkill[]
	/** In the card picker, whose window the popup must draw over. */
	overPicker?: boolean
}) {
	const box = useRef<HTMLSpanElement>(null)
	const near = useNearList(box, Boolean(overPicker) && golds.length > 0)
	if (golds.length === 0) return null
	return (
		<span ref={box} className="g-golds" data-many={golds.length > 1 ? golds.length : undefined}>
			{golds.map((gold) =>
				gold.game_id === null ? (
					// No page to open, so nothing to press.
					<span key={gold.id} className="g-gold">
						<GoldFace gold={gold} />
					</span>
				) : !near ? (
					<Link key={gold.id} to={skillHref(gold.game_id)} className="g-gold">
						<GoldFace gold={gold} />
					</Link>
				) : (
					<GoldLink key={gold.id} gold={gold} gameId={gold.game_id} overPicker={overPicker} />
				)
			)}
		</span>
	)
})

/** How far outside the picker's list a chip gets its popup: over a row of tiles, so the next one the Tab key reaches has it. */
const NEAR_LIST = "400px 0px"

/**
 * True once `box` is in, or within a row or so of, the visible part of the
 * picker's list, and from then on. Always true when `waits` is false (a deck
 * holds six cards), and where the browser can't watch for it.
 */
function useNearList(box: RefObject<HTMLElement | null>, waits: boolean): boolean {
	const [near, setNear] = useState(typeof IntersectionObserver === "undefined")
	useEffect(() => {
		if (near || !waits || !box.current) return
		const watch = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), {
			// The margin counts from the list's own box: from the window's, a row the list has clipped is never near.
			root: box.current.closest("[data-picker-list]"),
			rootMargin: NEAR_LIST,
		})
		watch.observe(box.current)
		return () => watch.disconnect()
	}, [near, waits, box])
	return near || !waits
}

/** One gold as a link to its page, whose hover, click or tap opens the skill's popup (useSkillPopup). */
function GoldLink({ gold, gameId, overPicker }: { gold: CatalogueGoldSkill; gameId: number; overPicker?: boolean }) {
	const { linkProps, popup } = useSkillPopup({ ...gold, game_id: gameId }, { overPicker })
	return (
		<>
			<Link {...linkProps} className="g-gold">
				<GoldFace gold={gold} />
			</Link>
			{popup}
		</>
	)
}

function GoldFace({ gold }: { gold: CatalogueGoldSkill }) {
	return (
		<>
			<span className="sr-only">Gold skill:</span>
			{gold.image && <img src={gold.image} alt="" loading="lazy" decoding="async" />}
			<span lang={nameLang(gold.name)}>{gold.name}</span>
		</>
	)
}

/** UmaTL's credit, once per screen that draws one of its skill names (goldsNeedCredit). */
export function GoldsCredit() {
	return (
		<p className="g-golds-credit">
			Some skill names:{" "}
			<a href={UMATL_URL} target="_blank" rel="noreferrer">
				UmaTL
			</a>{" "}
			fan translation.
		</p>
	)
}
