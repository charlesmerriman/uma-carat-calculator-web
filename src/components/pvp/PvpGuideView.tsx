/**
 * One event's guide, the "Recommendations" view of the PvP page.
 *
 * On top, the band (GuideBand): the style ranking, the meta analysis, the
 * stats, the scenario and the team comps. Under it, two columns from xl up: a
 * narrow side column with the general skills and the whole guide's thread,
 * and a main column with one running style at a time (umas, notes, that
 * style's skills, decks). Below xl the side column follows the style.
 *
 * ONE style pane, never two. A second "compare" pane beside the first was
 * tried (2026-10-13) and read as every uma and card listed twice; removed at
 * the owner's request.
 *
 * Every section is optional and steps aside when empty; the guide model is
 * the superset of the sheet's two formats, and most guides fill only one.
 */

import { Link } from "react-router-dom"
import { useSkillsPreview } from "../../hooks/useSkillsPreview"
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react"
import { Construction, Eye, Layers } from "lucide-react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { MarkdownContent } from "../info/MarkdownContent"
import { GuideComments } from "./GuideComments"
import { useIsCommunityGuide } from "./communityGuideContext"
import { GuideBand } from "./GuideBand"
import { AllStylesPreview } from "./AllStylesPreview"
import { CHAPTER, PARAGRAPH, SECTION } from "./guideStyles"
import { AlternateCard, AnyTypeLine, InlineNote, NoteOnlyTile, SkillCell, SkillMention, UmaMention, SupportTile, SwapInCard, UmaTile } from "./PvpTiles"
import { recalledDeckBudget, rememberDeckBudget } from "../../services/pvpPageMemory"
import { parseSlotNote, type DeckStatType } from "../../utils/deckNotes"
import { CARD_TYPE_ICONS } from "../../utils/cardTypeIcons"
import { CARD_TYPE_LABELS } from "../../utils/cardTypes"
import { SkillMentionsContext, UmaMentionsContext } from "./skillMentionsContext"
import {
	ALL_STYLES_LABEL,
	ALL_STYLES_TAB,
	SKILL_CATEGORY_LABELS,
	SKILL_CATEGORY_ORDER,
	STYLE_LABELS,
	cardsInEveryDeck,
	deckChanges,
	groupSkillsByTier,
	guideUmaAptitudes,
	isAptitudeOnlyRole,
	listWords,
	parseStyleRanking,
	pickStyle,
	skillsForPosition,
	styleColor,
	styleRanks,
	styleTabs,
	stylesWithContent,
	tierLabel,
	umasByStars,
} from "../../utils/pvpGuide"
import type {
	DeckChange,
} from "../../utils/pvpGuide"
import type { RaceEvent } from "../../types"
import type {
	PvpDeck,
	PvpDeckSlot,
	PvpGuide,
	PvpSkillCategory,
	PvpSkillRecommendation,
	PvpStyle,
	PvpStyleTab,
	PvpUmaMention,
	PvpUmaRecommendation,
} from "../../types/pvpGuide"
import { useRememberedOpen } from "../../hooks/useRememberedOpen"


// Module scope, so MarkdownContent's memoised components keep one identity.
const renderSkill = (name: string, { scenarioLink }: { scenarioLink: boolean }) => (
	<SkillMention name={name} scenarioLink={scenarioLink} />
)
const renderUma = (name: string) => <UmaMention name={name} />

// The category labels and order are shared with the team builder's skills
// panel: utils/pvpGuide.ts SKILL_CATEGORY_LABELS / SKILL_CATEGORY_ORDER.
const CATEGORY_LABELS = SKILL_CATEGORY_LABELS
const CATEGORY_ORDER = SKILL_CATEGORY_ORDER

/** Rows split by category, in CATEGORY_ORDER, each keeping its tier order. */
function byCategory(rows: PvpSkillRecommendation[]): Array<[PvpSkillCategory, PvpSkillRecommendation[]]> {
	return CATEGORY_ORDER.map((category): [PvpSkillCategory, PvpSkillRecommendation[]] => [
		category,
		rows.filter((row) => row.category === category),
	]).filter(([, list]) => list.length > 0)
}

/**
 * Skill rows split by type, as the guide has always shown them (Henry,
 * 2026-10-23: "I don't want them to be combined"), each type's tiers a row:
 * the tier badge in a column of its own, then the skills as same-size cells
 * in a grid (SkillCell). A long tier wraps under its own badge; before, the
 * wrapped chips sat on a line with no badge and read as untiered. Untiered
 * skills (greens, every sheet-era guide) are the grid with no badge column.
 * A tier's weight (pvp.css, "Skill tiers"): its plate on a gold ramp, T0 in
 * gold with its row lightly tinted, T1 pale gold, T2 a gold edge, T3 and T4
 * plain (the team liked these, 2026-12-15).
 *
 * Cells are at least 9.5rem wide, 13rem once the list has 32rem to itself:
 * two columns in the side column and on a phone, three or four in a style
 * pane. A container query, because the side column is narrow at every
 * viewport width that shows it beside the style.
 */
function SkillCategories({ rows }: { rows: PvpSkillRecommendation[] }) {
	return (
		<div className="@container mt-2 flex flex-col gap-3">
			{byCategory(rows).map(([category, list]) => (
				<div key={category}>
					<h5 className="text-xs font-semibold uppercase tracking-wide text-gray-400">{CATEGORY_LABELS[category]}</h5>
					<div className="mt-1.5 flex flex-col gap-1.5">
						{groupSkillsByTier(list).map((group, index) => (
							<div key={index} className={group.tier === null ? "" : "pvp-tierrow"} data-tier={group.tier ?? undefined}>
								{group.tier !== null && <span className="pvp-tierrow__plate">{tierLabel(group.tier)}</span>}
								<div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-1.5 @lg:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]">
									{group.skills.map((row) => (
										<SkillCell key={`${row.style}-${row.skill.id}-${row.order}`} skill={row.skill} note={row.note} />
									))}
								</div>
							</div>
						))}
					</div>
				</div>
			))}
		</div>
	)
}

/** A position's "Recommended skills": its own picks only (the general ones sit in the side column). */
function RecommendedSkills({ rows }: { rows: PvpSkillRecommendation[] }) {
	return (
		<section aria-label="Recommended skills">
			<h4 className={CHAPTER} data-chapter="Skills">Recommended skills</h4>
			<SkillCategories rows={rows} />
		</section>
	)
}

/** "Compared with Beginner: swaps in A and B for C." */
function changeLine(change: DeckChange): string {
	const added = listWords(change.added.map((card) => card.name))
	const removed = listWords(change.removed.map((card) => card.name))
	const what = added && removed ? `swaps in ${added} for ${removed}` : added ? `adds ${added}` : removed ? `drops ${removed}` : "the same cards"
	return `Compared with ${change.previous}: ${what}.`
}

/**
 * A deck's six slots. Alternatives stack under their slot as an "or"; an
 * "or any Wit" (on the card's own note or a note-only alternative) is one line
 * with the stat icon. `showLabel`: the deck's label pill, left out when the
 * budget control above already names the one deck on screen. `change`: what it
 * changes from the deck before it in the ladder.
 */
function DeckGrid({ deck, showLabel, tools, change, scenarioName, onUse }: {
	deck: PvpDeck
	showLabel: boolean
	/** The card-type tally and "Use this deck" on the deck's own line (All); otherwise the tray's header carries them. */
	tools: boolean
	change: DeckChange | undefined
	scenarioName: string | null
	/** "Use this deck": hands it to My team. None where My team is closed to the reader. */
	onUse?: () => void
}) {
	const reduceMotion = useReducedMotion()
	const slots = new Map<number, PvpDeckSlot[]>()
	for (const row of deck.slots) slots.set(row.slot, [...(slots.get(row.slot) ?? []), row])
	// Each slot's cell is keyed by its CARD, not its slot number, so a budget
	// switch reads as the swap it is (owner, 2026-10-24: the deck folding up
	// and down "makes no sense"): a card both decks hold keeps its element and
	// glides to its new slot (`layout`), a card leaving fades and shrinks out,
	// and a new one grows in a beat later. A slot with no card is keyed by its
	// number; a card a guide lists twice gets its slot added, so keys never meet.
	const seen = new Set<number>()
	const cellKey = (number: number, main: PvpDeckSlot | undefined) => {
		const id = main?.support_card?.id
		if (id === undefined) return `slot-${number}`
		if (seen.has(id)) return `card-${id}-${number}`
		seen.add(id)
		return `card-${id}`
	}
	const motionFor = (seconds: number, delay = 0) => ({ duration: reduceMotion ? 0 : seconds, delay: reduceMotion ? 0 : delay, ease: "easeOut" as const })
	return (
		<div className="pt-3">
			{(showLabel || deck.note || tools) && (
				<div className="flex flex-wrap items-center gap-2">
					{showLabel && (
						<span className="rounded-full border border-brand/50 bg-brand/10 px-2.5 py-0.5 text-xs font-semibold text-brand">
							{deck.label}
						</span>
					)}
					{deck.note && <InlineNote text={deck.note.replace(/==/g, "")} className="text-xs text-gray-400" />}
					{tools && <DeckTools deck={deck} onUse={onUse} />}
				</div>
			)}
			{/* Keyed by deck, so the line fades in anew with each budget. */}
			{change && (
				<motion.p
					key={deck.id}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={motionFor(0.2)}
					className="mt-1.5 text-[13px] leading-snug text-gray-400"
				>
					{changeLine(change)}
				</motion.p>
			)}
			{/* Each card is a section of its own (the 2026-12-15 restyle; the team
			    liked a section per card), with no type label over it: the card's
			    frame already names its type. Rows sit 1rem apart and the grid 1rem
			    below the label: room for the borrow plate on a section's top edge.
			    Six a row only when the pane has room (a container query on
			    StylePane): on a phone, or a style's half-width box on the All tab,
			    six cards were about 55px and their notes ran into each other
			    (2026-10-23). */}
			{/* relative: popLayout lifts a leaving card out of the grid to its
			    last spot, measured against this box, while the rest move up. */}
			<div className="relative mt-4 grid max-w-5xl grid-cols-3 gap-x-2 gap-y-4 @2xl:grid-cols-6 @2xl:gap-x-3">
				<AnimatePresence initial={false} mode="popLayout">
				{[1, 2, 3, 4, 5, 6].map((number) => {
					const [main, ...alternates] = slots.get(number) ?? []
					// Every "or any <type>" in the slot, once: the card's own note may
					// say it, and so may a note-only alternative.
					const anyTypes = new Set<DeckStatType>()
					for (const row of [main, ...alternates]) {
						const type = row && (row === main || !row.support_card) ? parseSlotNote(row.note).anyType : null
						if (type) anyTypes.add(type)
					}
					const shownAlternates = alternates.filter((alt) => alt.support_card || !parseSlotNote(alt.note).anyType)
					return (
						// layout="position": the cell glides to its new slot without
						// its text stretching on the way, and it is a cell the
						// same size in either deck.
						<motion.div
							key={cellKey(number, main)}
							layout="position"
							initial={{ opacity: 0, scale: 0.9 }}
							animate={{ opacity: 1, scale: 1, transition: motionFor(0.2, 0.12) }}
							exit={{ opacity: 0, scale: 0.9, transition: motionFor(0.15) }}
							transition={{ layout: motionFor(0.3) }}
							className={`flex min-w-0 flex-col gap-1 ${main ? "pvp-slot" : ""}`}
							data-borrow={main?.is_borrow ? "" : undefined}
						>
							{main?.is_borrow && <span className="pvp-slot__borrow">Borrow</span>}
							{main ? (
								main.support_card ? (
									<SupportTile card={main.support_card} note={main.note} slot scenarioName={scenarioName} limitBreak={main.limit_break ?? null} />
								) : (
									<NoteOnlyTile note={main.note} />
								)
							) : (
								<div className="aspect-[3/4] w-full rounded-lg border border-dashed border-gray-700" aria-hidden="true" />
							)}
							{shownAlternates.map((alt, index) => (
								<AlternateCard key={index} card={alt.support_card} note={alt.note} />
							))}
							{[...anyTypes].map((type) => (
								<AnyTypeLine key={type} type={type} />
							))}
						</motion.div>
					)
				})}
				</AnimatePresence>
			</div>
		</div>
	)
}

/** The tally's order: the game's stat order, then Friend and Group. */
const MIX_ORDER = ["speed", "stamina", "power", "guts", "wit", "friend", "group"]

/**
 * How many cards of each type a deck holds (its main cards, not the "or"s),
 * as the type's icon and a count: "[Speed] 2 [Guts] 1 [Wit] 2 [Group] 1".
 * Then "Use this deck", as a tint and an edge.
 */
function DeckTools({ deck, onUse }: { deck: PvpDeck; onUse?: () => void }) {
	const counts = new Map<string, number>()
	const seenSlots = new Set<number>()
	for (const row of deck.slots) {
		// A slot's first row is its card, the rest its alternatives (as DeckGrid reads them).
		if (seenSlots.has(row.slot)) continue
		seenSlots.add(row.slot)
		const type = row.support_card?.card_type
		if (type && CARD_TYPE_ICONS[type]) counts.set(type, (counts.get(type) ?? 0) + 1)
	}
	const mix = MIX_ORDER.filter((type) => counts.has(type))
	return (
		<div className="pvp-decktools">
			{mix.length > 0 && (
				<ul className="pvp-mix" aria-label="Card types in this deck">
					{mix.map((type) => (
						<li key={type}>
							<img src={CARD_TYPE_ICONS[type]} alt={CARD_TYPE_LABELS[type]} />
							{counts.get(type)}
						</li>
					))}
				</ul>
			)}
			{onUse && (
				<button
					type="button"
					onClick={onUse}
					// The visible words first, so a voice command saying them works;
					// the deck's label tells the buttons apart under All.
					aria-label={deck.label ? `Use this deck (${deck.label})` : undefined}
					className="pvp-use inline-flex items-center gap-1.5 rounded-lg border border-brand/50 bg-brand/10 font-semibold text-brand transition hover:bg-brand/20"
				>
					<Layers className="h-4 w-4" aria-hidden="true" />
					Use this deck
				</button>
			)}
		</div>
	)
}

/**
 * A deck the editor marks "Swap-ins" (`is_highlighted`; the guide's Honorable
 * Mentions): cards that can replace one in the decks above, each with its
 * reason. A row of smaller cards in a recessed panel, so it stands apart a
 * little without reading as the top pick (Henry, 2026-10-23: the gold box made
 * it look most recommended). `bg-gray-900` is a well on both theme families:
 * below the pane on the dark themes, the grey canvas under white cards on the
 * light ones.
 */
function SwapInRow({ deck, scenarioName }: { deck: PvpDeck; scenarioName: string | null }) {
	const rows = [...deck.slots].sort((a, b) => a.slot - b.slot || a.order - b.order)
	return (
		<section aria-label={deck.label || "Swap-ins"} className="pvp-mentions">
			<div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
				{deck.label && <h5 className="font-display text-base font-extrabold text-gray-50">{deck.label}</h5>}
				{deck.note && <InlineNote text={deck.note.replace(/==/g, "")} className="text-xs text-gray-400" />}
			</div>
			{/* Each card a small section of its own, a fixed 7.75rem wide; on a
			    phone a grid of at least 6.25rem, three abreast (pvp.css). */}
			<div className="pvp-mentions__grid">
				{rows.map((row, index) =>
					row.support_card ? (
						<SwapInCard key={index} card={row.support_card} note={row.note} scenarioName={scenarioName} limitBreak={row.limit_break ?? null} />
					) : (
						<div key={index} className="pvp-mention flex items-center justify-center text-center text-[11px] text-gray-300">
							<InlineNote text={row.note.replace(/==/g, "")} />
						</div>
					)
				)}
			</div>
		</section>
	)
}

/** The budget control's "every deck" choice. */
const ALL_DECKS = "All"

/**
 * A style's decks (owner, 2026-10-23): one at a time, picked by budget
 * (Beginner / Standard / Whale, whatever the guide calls them), or All, which
 * opens every deck; both ways animate the height. One pick for the whole page,
 * remembered per device (PvpGuideView owns it). Above the decks: the cards in
 * every one; in each deck after the first: what it changes from the one
 * before. Swap-in decks follow as their own rows. A style with one deck draws
 * it as before, no control.
 *
 * The height animates with Framer Motion; MotionConfig's reducedMotion="user"
 * stops transforms only, so a reader who asks for less motion gets no height
 * animation through useReducedMotion. Overflow is hidden only while a deck
 * moves, so the skills' hover details are not clipped once it has settled.
 */
function DeckLadder({ decks, style, budget, onBudget, scenarioName, onUseDeck }: {
	decks: PvpDeck[]
	style: PvpStyle
	budget: string | null
	onBudget: (label: string) => void
	scenarioName: string | null
	onUseDeck?: (deck: PvpDeck) => void
}) {
	const reduceMotion = useReducedMotion()
	const ladder = decks.filter((deck) => !deck.is_highlighted)
	const swapIns = decks.filter((deck) => deck.is_highlighted)
	const showAll = budget === ALL_DECKS && ladder.length > 1
	const picked = ladder.find((deck) => deck.label === budget) ?? ladder[0]
	const shown = showAll ? ladder : picked ? [picked] : []
	const changes = deckChanges(ladder)
	const everyDeck = cardsInEveryDeck(ladder)
	// The scenario is named by the event's name (EventHeader); here, where the
	// Link tags are, one line says what the tag means.
	const linked = scenarioName !== null && decks.some((deck) => deck.slots.some((row) => parseSlotNote(row.note).scenarioLink))
	const transition = { duration: reduceMotion ? 0 : 0.28, ease: "easeOut" as const }
	// The deck last shown on its own holds one fixed key ("one"), so a budget
	// switch keeps its box and only the cards inside trade places (DeckGrid);
	// the box folding away while the next unfolded made the page jump down and
	// back (owner, 2026-10-24). Only All mounts or folds boxes, around that one:
	// opening All from Whale unfolds Beginner and Standard above it. Kept in
	// state, adjusted during render (React's pattern for a value that follows
	// a prop), since All alone does not say which deck was on screen.
	// Every deck's card art fetched once the decks are on screen, so a budget
	// switch has its pictures ready: without it a new card grew in as words and
	// its art arrived half a second later (2026-10-24). Keyed on the art's
	// addresses, since `decks` is a fresh array on every render.
	const artKey = ladder.flatMap((deck) => deck.slots.map((row) => row.support_card?.image ?? "")).join("\n")
	useEffect(() => {
		for (const src of new Set(artKey.split("\n"))) {
			if (src) new Image().src = src
		}
	}, [artKey])
	const [anchorId, setAnchorId] = useState<number | null>(picked?.id ?? null)
	if (!showAll && picked && picked.id !== anchorId) setAnchorId(picked.id)
	const anchor = (showAll ? ladder.find((deck) => deck.id === anchorId) : picked) ?? picked
	return (
		<div className="pvp-decks">
			{/* The decks in a tray of their own (the 2026-12-15 restyle): the
			    heading, the budget tabs, and the deck on screen's card-type tally
			    and "Use this deck" on one line, the cards below. Under All each
			    deck carries its own tally and button. */}
			<div className="pvp-tray">
				<div className="pvp-tray__head">
					<h4 className={CHAPTER} data-chapter="Decks">Example decks</h4>
					{ladder.length > 1 && (
						<div role="group" aria-label="Deck budget" className="pvp-budget">
							{[...ladder.map((deck) => deck.label), ALL_DECKS].map((label, index) => {
								const pressed = label === ALL_DECKS ? showAll : !showAll && (label === picked?.label) && index === ladder.indexOf(picked)
								return (
									<button
										key={`${label}-${index}`}
										type="button"
										aria-pressed={pressed}
										onClick={() => onBudget(label)}
									>
										{label || "Untitled"}
									</button>
								)
							})}
						</div>
					)}
					{!showAll && picked && <DeckTools deck={picked} onUse={onUseDeck && (() => onUseDeck(picked))} />}
				</div>
				{everyDeck.length > 0 && (
					<p className="mt-2 text-[13px] leading-snug text-gray-400">
						<span className="font-semibold text-gray-200">In every {STYLE_LABELS[style]} deck:</span>{" "}
						{listWords(everyDeck.map((card) => card.name))}.
					</p>
				)}
				{linked && (
					<p className="mt-1.5 text-xs text-gray-400">
						Cards marked{" "}
						<span className="rounded bg-brand px-1 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-black">Link</span>{" "}
						are linked to {scenarioName}.
					</p>
				)}
				<AnimatePresence initial={false}>
					{shown.map((deck) => (
						<motion.div
							key={deck === anchor ? "one" : deck.id}
							initial={{ height: 0, opacity: 0, overflow: "hidden" }}
							animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
							exit={{ height: 0, opacity: 0, overflow: "hidden" }}
							transition={transition}
						>
							<DeckGrid
								deck={deck}
								showLabel={showAll || ladder.length === 1}
								tools={showAll}
								change={showAll || deck !== ladder[0] ? changes.get(deck.id) : undefined}
								scenarioName={scenarioName}
								onUse={onUseDeck && (() => onUseDeck(deck))}
							/>
						</motion.div>
					))}
				</AnimatePresence>
			</div>
			{swapIns.map((deck) => (
				<SwapInRow key={deck.id} deck={deck} scenarioName={scenarioName} />
			))}
		</div>
	)
}

/**
 * A style's umas by stars, each tier a plate over its tiles (the 2026-12-15
 * restyle; the team: the plates "fix the gaps"). The tiers sit side by side
 * and wrap, a tier's own tiles wrapping under its plate when it has more than
 * a row holds; the tiles are one size, three abreast on a phone (pvp.css,
 * "Recommended umas"). A tier with no stars gets no plate, but keeps the
 * plate's height beside tiers that have one, so every tile starts level.
 */
function UmaTiers({ groups, renderTile }: {
	groups: Array<{ stars: number; rows: PvpUmaRecommendation[] }>
	renderTile: (row: PvpUmaRecommendation) => ReactNode
}) {
	const plated = groups.some((group) => group.stars > 0)
	return (
		<div className="pvp-tiers">
			<div className="pvp-tiers__list">
				{groups.map((group) => (
					<div key={group.stars} className="pvp-tier" data-stars={group.stars}>
						{group.stars > 0 ? (
							<div className="pvp-tier__plate" role="img" aria-label={`${group.stars} of 5 stars`}>
								<b aria-hidden="true">{group.stars}</b>
								<span aria-hidden="true">{"\u2605".repeat(group.stars)}</span>
							</div>
						) : (
							plated && <div className="pvp-tier__plate" data-empty="" aria-hidden="true" />
						)}
						<div className="pvp-tier__tiles">
							{group.rows.map((row) => (
								<div key={row.uma.id} className="pvp-tier__cell">
									{renderTile(row)}
								</div>
							))}
						</div>
					</div>
				))}
			</div>
		</div>
	)
}

function StylePane({ guide, style, budget, onBudget, event, onUseDeck }: {
	guide: PvpGuide
	style: PvpStyle
	budget: string | null
	onBudget: (label: string) => void
	/** The event, for each uma's aptitude letters on its course. */
	event: RaceEvent | null
	onUseDeck?: (deck: PvpDeck) => void
}) {
	const umas = guide.uma_recommendations.filter((row) => row.style === style)
	const note = guide.style_notes.find((row) => row.style === style)
	// The position's own picks; the general ones are in the side column.
	const skills = skillsForPosition(guide.skill_recommendations, style)
	const decks = guide.decks.filter((row) => row.style === style)
	// Every tile keeps its foot strip only when one of this style's umas has
	// something for it (a note, or her unique): the tiles stay one size,
	// without an empty band under each.
	const hasFoot = umas.some((row) => row.note || row.uma.unique)
	// Each uma's letters for this course and style (null without aptitudes);
	// the row shows on every tile once any of them has letters.
	const letters = new Map(umas.map((row) => [row.uma.id, guideUmaAptitudes(row.uma.apt, event, style)]))
	const hasLetters = [...letters.values()].some((list) => list !== null && list.length > 0)
	return (
		<div className="@container flex flex-col gap-4">
			{umas.length > 0 && (
				<div>
					<h4 className={CHAPTER} data-chapter="Umas">Recommended umas</h4>
					<UmaTiers
						groups={umasByStars(umas)}
						renderTile={(row) => (
							<UmaTile
								key={row.uma.id}
								uma={row.uma}
								stars={row.stars}
								// A role that only restates aptitudes ("Sprint F Front E")
								// steps aside once the letters say it.
								role={letters.get(row.uma.id)?.length && isAptitudeOnlyRole(row.role) ? "" : row.role}
								note={row.note}
								showStars={false}
								noteSlot={hasFoot}
								aptitudes={hasLetters ? (letters.get(row.uma.id) ?? []) : null}
								tier
								className="w-full"
							/>
						)}
					/>
				</div>
			)}
			{note && (
				<div className="text-sm">
					<MarkdownContent markdown={note.body} paragraphClassName={PARAGRAPH} renderSkill={renderSkill} renderUma={renderUma} />
				</div>
			)}
			{skills.length > 0 && <RecommendedSkills rows={skills} />}
			{decks.length > 0 && (
				<DeckLadder decks={decks} style={style} budget={budget} onBudget={onBudget} scenarioName={guide.scenario?.name ?? null} onUseDeck={onUseDeck} />
			)}
		</div>
	)
}

function tabLabel(tab: PvpStyleTab): string {
	return tab === ALL_STYLES_TAB ? ALL_STYLES_LABEL : STYLE_LABELS[tab]
}

/**
 * The running-style tabs, each with its place in the guide's ranking ("#1")
 * where the guide ranks it. The rank is `aria-hidden`: the tab's name stays
 * the style's, and the ranking itself is read out in the Overview.
 */
function StyleTabs({ styles, active, onChange, label, ranks }: {
	styles: PvpStyleTab[]
	active: PvpStyleTab
	onChange: (style: PvpStyleTab) => void
	label: string
	ranks: Map<PvpStyle, number>
}) {
	return (
		// Equal columns on a phone, so All and four ranked styles fit one line;
		// a wrapping row from sm.
		<div role="tablist" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-gray-700 bg-gray-800/60 p-1 sm:flex sm:flex-wrap">
			{styles.map((style) => (
				<button
					key={style}
					type="button"
					role="tab"
					aria-selected={style === active}
					onClick={() => onChange(style)}
					className={`whitespace-nowrap rounded-lg border px-1 py-1.5 text-[13px] font-medium transition sm:px-3 sm:text-sm ${
						style === active
							? "border-brand/50 bg-brand/10 text-brand"
							: "border-transparent text-gray-400 hover:bg-gray-700/70 hover:text-gray-100"
					}`}
				>
					{style !== ALL_STYLES_TAB && (
						<span aria-hidden="true" className="mr-1.5 hidden h-2 w-2 rounded-full align-middle sm:inline-block" style={{ background: styleColor(style) }} />
					)}
					{tabLabel(style)}
					{style !== ALL_STYLES_TAB && ranks.has(style) && (
						<span aria-hidden="true" className={`ml-1 text-[10px] tabular-nums sm:ml-1.5 sm:text-[11px] ${style === active ? "text-brand/80" : "text-gray-500"}`}>
							#{ranks.get(style)}
						</span>
					)}
				</button>
			))}
		</div>
	)
}

/**
 * The style's chapters (Umas, Skills, Decks) as links in the pinned style row
 * (the 2026-12-15 restyle), the one the reader is in marked. Drawn only with
 * room for them beside the tabs (pvp.css), so not on a phone. A chapter the
 * style lacks gets no link. The headings carry `data-chapter`; found inside
 * this style's pane, never by id, since a community guide can be on the page
 * beside the site's.
 */
function JumpLinks({ paneRef, style }: { paneRef: RefObject<HTMLDivElement | null>; style: PvpStyleTab }) {
	const navRef = useRef<HTMLElement>(null)
	const [names, setNames] = useState<string[]>([])
	const [at, setAt] = useState(-1)
	useEffect(() => {
		const pane = paneRef.current
		if (!pane) return
		const targets = [...pane.querySelectorAll<HTMLElement>("[data-chapter]")]
		setNames(targets.map((heading) => heading.dataset.chapter ?? ""))
		// The chapter the reader is in: the last whose heading has passed
		// under the pinned row (with a little air, so a heading just landed
		// on by a jump counts).
		const spy = () => {
			const line = (navRef.current?.closest(".pvp-stylerow")?.getBoundingClientRect().bottom ?? 0) + 48
			let found = -1
			targets.forEach((heading, index) => {
				if (heading.getBoundingClientRect().top <= line) found = index
			})
			setAt(found)
		}
		spy()
		const scroller = document.querySelector("[data-app-scroller]")
		scroller?.addEventListener("scroll", spy, { passive: true })
		window.addEventListener("scroll", spy, { passive: true })
		return () => {
			scroller?.removeEventListener("scroll", spy)
			window.removeEventListener("scroll", spy)
		}
	}, [paneRef, style])
	if (names.length === 0) return null
	return (
		<nav ref={navRef} aria-label="Jump to" className="pvp-jump">
			<span className="pvp-jump__label" aria-hidden="true">Jump to</span>
			{names.map((name, index) => (
				<button
					key={name}
					type="button"
					aria-current={index === at ? "location" : undefined}
					onClick={() => paneRef.current?.querySelector<HTMLElement>(`[data-chapter="${name}"]`)?.scrollIntoView({ block: "start" })}
				>
					{name}
				</button>
			))}
		</nav>
	)
}

function StyleColumn({ guide, styles, style, onStyleChange, budget, onBudget, event, onUseDeck }: {
	guide: PvpGuide
	styles: Array<Exclude<PvpStyle, "everyone">>
	style: PvpStyleTab | null
	onStyleChange: (style: PvpStyleTab) => void
	budget: string | null
	onBudget: (label: string) => void
	event: RaceEvent | null
	onUseDeck?: (deck: PvpDeck) => void
}) {
	// The page owns the pick (it is `?style=` in the URL, so a link can name
	// it). With none, or one the guide lacks (the pick is kept), its first
	// style shows. The ranking only labels the tabs.
	const ranking = parseStyleRanking(guide.style_ranking)
	const shown = pickStyle(styles, style) ?? styles[0]
	const paneRef = useRef<HTMLDivElement>(null)
	// The style's colour for its chapter headings and the jump links' mark.
	const chapterColour = shown === ALL_STYLES_TAB ? undefined : ({ "--ch": styleColor(shown) } as CSSProperties)
	return (
		<div className="flex min-w-0 flex-col gap-3">
			{/* Pinned under the View tabs while this style's column scrolls by
			    (Daptrius, 2026-10-22). The opaque strip behind the tabs' own
			    see-through box keeps the page from showing through it. With room
			    (pvp.css, "Jump links"), the style's chapters are links beside it. */}
			<div className="pvp-stylerow sticky top-(--pvp-below-tabs,0px) z-10 -mt-1 bg-gray-900 pt-1" style={chapterColour}>
				<div className="pvp-stylerow__line">
					<StyleTabs styles={styleTabs(styles)} active={shown} onChange={onStyleChange} label="Running style" ranks={styleRanks(ranking)} />
					{shown !== ALL_STYLES_TAB && <JumpLinks paneRef={paneRef} style={shown} />}
				</div>
			</div>
			{shown === ALL_STYLES_TAB ? (
				// Every style at a glance (owner, 2026-10-24): a box per style in
				// the tabs' order, faces, top skills and every deck one line each.
				<AllStylesPreview guide={guide} styles={styles} onStyleChange={onStyleChange} scenarioName={guide.scenario?.name ?? null} />
			) : (
				<div ref={paneRef} role="tabpanel" aria-label={STYLE_LABELS[shown]} className={SECTION} style={chapterColour}>
					{/* Keyed by style: another style is another pane, drawn at once.
					    Unkeyed, its decks kept their box and the cards of Pace's deck
					    "traded places" with Front's. */}
					<StylePane key={`pane-${shown}`} guide={guide} style={shown} budget={budget} onBudget={onBudget} event={event} onUseDeck={onUseDeck} />
					{/* Its own thread per style (Henry, 2026-10-21); keyed so a new
					    tab opens folded. */}
					<GuideComments
						key={shown}
						guide={guide}
						section={shown}
						label={`Comments on ${STYLE_LABELS[shown]}`}
						placeholder={`Ask a question about ${STYLE_LABELS[shown]}, or share what worked`}
						className="mt-4 border-t border-gray-700/70 pt-3"
					/>
				</div>
			)}
		</div>
	)
}

/**
 * `style` is the running style asked for (the URL's, or the reader's last),
 * not necessarily one this guide has; `pickStyle` settles which tab shows.
 */
export function PvpGuideView({ guide, style, onStyleChange, event = null, onUseDeck }: {
	guide: PvpGuide
	style: PvpStyleTab | null
	onStyleChange: (style: PvpStyleTab) => void
	/** The guide's event, for the umas' aptitude letters on its course; none without it. */
	event?: RaceEvent | null
	/** "Use this deck" on a style's tab (never the All tab); absent where My team is closed to the reader. */
	onUseDeck?: (deck: PvpDeck) => void
}) {
	const styles = stylesWithContent(guide)
	// General skills (style "everyone") are team-wide, like the stats, so
	// they get one section in the side column instead of a copy inside every
	// position's tab, where they read as its own picks.
	const generalSkills = skillsForPosition(guide.skill_recommendations, "everyone")
	const skillsPreview = useSkillsPreview()
	// One deck budget for the whole page (every style, the All tab), per
	// device. Read once at mount: the page renders only behind the /app gate.
	const [budget, setBudget] = useState<string | null>(recalledDeckBudget)
	const chooseBudget = (label: string) => {
		setBudget(label)
		rememberDeckBudget(label)
	}
	// Below xl there is no side column: the general skills stack in the page.
	// Read in the first render (the page renders only behind the /app gate),
	// then kept in step with the window. "Narrow?" rather than "wide?", so a
	// test's no-match stub sees the desktop default.
	const [narrow, setNarrow] = useState(
		() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches
	)
	useEffect(() => {
		if (typeof window.matchMedia !== "function") return
		const query = window.matchMedia(NARROW_QUERY)
		const update = () => setNarrow(query.matches)
		query.addEventListener?.("change", update)
		return () => query.removeEventListener?.("change", update)
	}, [])
	// They start OPEN on a phone too (Henry, board, 2026-11-17: folded "it's
	// easy to miss"; they started folded from 2026-10-23, when 21 skills were
	// 866px of phone before the first uma). A reader who folds them keeps them
	// folded until a reload (useRememberedOpen). From xl they are always open:
	// the side column has no fold.
	const [generalOpen, setGeneralOpen] = useRememberedOpen("pvp-general-skills", true)
	// The general skills (and the whole guide's thread) stand beside the style
	// from xl; the band above holds the rest of what is team-wide.
	const hasSide = generalSkills.length > 0
	const community = useIsCommunityGuide()
	// The tab on screen, the same pick StyleColumn makes, for the band's ladder.
	const shownStyle = pickStyle(styles, style)
	// Below xl the general skills come ABOVE the style tabs: they hold for every
	// position, like the band above them, so they sit with the team-wide part of
	// the page and stay put whichever tab is picked (Henry, 2026-11-17 and
	// 2026-11-28: they were below the decks, then under the tabs on All only,
	// and the guide reopens on the reader's own style). From xl they stay in
	// the side column.
	const generalUp = narrow
	const generalSection = generalSkills.length > 0 ? (
		<section className={SECTION} aria-labelledby="pvp-general-skills">
			<details open={!narrow || generalOpen} onToggle={(toggle) => narrow && setGeneralOpen(toggle.currentTarget.open)} className="group/general">
				<summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
					<h3 id="pvp-general-skills" className={CHAPTER}>General skills</h3>
					<span className="ml-auto text-xs text-gray-400 xl:hidden">
						{generalSkills.length} {generalSkills.length === 1 ? "skill" : "skills"} · <span className="group-open/general:hidden">Show</span>
						<span className="hidden group-open/general:inline">Hide</span>
					</span>
				</summary>
				<p className="mt-1 text-xs text-gray-400">
					Recommended for every position.
					{/* The Skills page is shelved to guide editors (useSkillsPreview). */}
					{skillsPreview && (
						<>
							{" "}Look any skill up on the{" "}
							<Link to="/app/skills" className="text-brand transition hover:text-brand/75">Skills page</Link>.
						</>
					)}
				</p>
				<SkillCategories rows={generalSkills} />
			</details>
		</section>
	) : null

	// The side column's height, for .pvp-side-sticky (App.css): pinned when it
	// fits on screen, scrolled with the page to its end when it doesn't.
	const sideRef = useRef<HTMLElement>(null)
	useEffect(() => {
		const side = sideRef.current
		// No ResizeObserver in jsdom; every browser the site supports has one.
		if (!side || typeof ResizeObserver === "undefined") return
		const observer = new ResizeObserver(() => side.style.setProperty("--pvp-side-h", `${side.offsetHeight}px`))
		observer.observe(side)
		return () => observer.disconnect()
	}, [hasSide])

	return (
		<SkillMentionsContext.Provider value={guide.skill_mentions ?? EMPTY_MENTIONS}>
		<UmaMentionsContext.Provider value={guide.uma_mentions ?? EMPTY_UMA_MENTIONS}>
		<div className="flex flex-col gap-4">
			{/* A player's working copy is always private; the banner is about the site's guides. */}
			{guide.visibility === "private" && !community && (
				<div className="flex items-center gap-2 rounded-lg border border-staging/60 bg-staging/10 px-3 py-2 text-sm font-semibold text-gray-100">
					<Eye className="h-4 w-4 shrink-0" />
					Private, visible to staff only.
				</div>
			)}
			{/* The editors' switch (Henry, 2026-10-24): above everything, so it is
			    the first thing a reader sees, and covering nothing. */}
			{guide.under_construction && (
				<div role="status" className="overflow-hidden rounded-lg border border-staging/60 bg-staging/10 text-sm text-gray-100">
					<div className="construction-stripes h-1.5" aria-hidden="true" />
					<div className="flex items-center gap-2 px-3 py-2">
						<Construction className="h-4 w-4 shrink-0 text-staging" aria-hidden="true" />
						<p>
							<span className="font-semibold">Under construction.</span> This guide is still being updated for this event, so some picks may change.
						</p>
					</div>
				</div>
			)}

			<GuideBand guide={guide} active={shownStyle} onStyleChange={onStyleChange} />

			<div
				className={
					hasSide && styles.length > 0
						? "grid items-start gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]"
						: "flex flex-col gap-4"
				}
			>
				{/* Below xl, the first item of the one-column grid: above the style
				    tabs. From xl generalUp is false and the side column holds it. */}
				{generalUp && generalSection}

				{hasSide && (
					// Below xl the column follows the style: on a phone only the whole
					// guide's thread comes after it (the general skills sit above).
					<aside ref={sideRef} className="pvp-side-sticky order-last flex min-w-0 flex-col gap-4 xl:order-none" aria-label="For every position">
						{!generalUp && generalSection}

						{/* A community guide's one thread is its post's, under the whole guide. */}
						{!community && (
							<div className={SECTION}>
								<GuideComments guide={guide} section="" label={WHOLE_GUIDE_LABEL} placeholder={WHOLE_GUIDE_PROMPT} className="" />
							</div>
						)}
					</aside>
				)}

				{styles.length > 0 && (
					<StyleColumn guide={guide} styles={styles} style={style} onStyleChange={onStyleChange} budget={budget} onBudget={chooseBudget} event={event} onUseDeck={onUseDeck} />
				)}
			</div>
			{/* A guide with no side column still has a thread for the whole guide. */}
			{!hasSide && !community && (
				<div className={SECTION}>
					<GuideComments guide={guide} section="" label={WHOLE_GUIDE_LABEL} placeholder={WHOLE_GUIDE_PROMPT} className="" />
				</div>
			)}
		</div>
		</UmaMentionsContext.Provider>
		</SkillMentionsContext.Provider>
	)
}

// Below xl: no side column (the grid's xl breakpoint, 80rem).
const NARROW_QUERY = "(max-width: 79.98rem)"

const EMPTY_MENTIONS = {}
const EMPTY_UMA_MENTIONS: Record<string, PvpUmaMention> = {}

// The whole guide's thread (section ""), in the side column.
const WHOLE_GUIDE_LABEL = "Comments on the whole guide"
const WHOLE_GUIDE_PROMPT = "Ask about this guide, or share what worked"
