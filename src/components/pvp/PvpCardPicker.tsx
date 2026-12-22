/**
 * The team builder's picker: one uma, or one support card, for one place on
 * the team. A portal dialog in the StepUpSelectionPicker's shape (Escape and
 * the backdrop close it, search on top, a tile grid below), plus four things:
 *
 *   - SEARCH BY SKILL. The search matches a card's name OR the name of any
 *     skill it teaches, so "Groundwork" finds every card with Groundwork.
 *     Skills that match the search show as chips; a chip pins as a filter, and
 *     pinned filters stack (a card must teach all of them). The ○ and ◎ of
 *     one white skill count as one (whiteSkillPairs in utils/pvpTeams):
 *     searching or pinning either finds the cards that teach either, which
 *     matters because nothing teaches a ◎ and the guides recommend the ◎.
 *   - APTITUDE BADGES (umas). The letters for this event's surface and
 *     distance and the style the place runs, from utils/courseAptitude.ts.
 *   - THE GUIDE'S PICKS. What the event's guide recommends for this style
 *     gets a gold ring round its tile and sorts first. Only here: the team
 *     itself and Guide picks draw no such edge (the team, 2026-11-25).
 *   - RELEASE DATES. A card out after the event is blocked; one out during
 *     it carries a note (utils/cardRelease.ts, through the caller).
 *   - BLOCKED, NOT HIDDEN. A tile the team's rules refuse (already on the
 *     team, a second outfit of a character, already in this deck) stays in
 *     the grid, greyed, with the reason (the OshiPicker rule): a card that
 *     vanishes from search looks like a missing card.
 *
 * Support cards also get a rarity switch (All, SSR, SR, R; All to start), a
 * separate Placeholder switch beside it, and a row of type filters. The
 * placeholders ("Your best SSR Speed card") show ONLY under Placeholder, never
 * under All or a rarity (owner, 2026-10-27). Both are support-only: on the skill search's Umas
 * tab they stay set but apply to nothing, so switching back finds them as
 * left, and they never empty the uma grid.
 */

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { useLocation } from "react-router-dom"
import { Check, Search, Trash2, X } from "lucide-react"
import { aptitudeKeysForEvent, aptitudeLetter } from "../../utils/courseAptitude"
import type { RaceEvent } from "../../types"
import type {
	CatalogueSkill,
	CatalogueSkillLink,
	CatalogueSupportCard,
	CatalogueUma,
	MemberStyle,
} from "../../types/pvpTeam"
import { FramedUma } from "../FramedUma"
import { FramedCard, type FramedCardArt } from "../FramedCard"
import { limitBreakLabel, type OwnedForPicker } from "../../utils/roster"
import { useOshiIds } from "../../hooks/useOshiIds"
import { whiteSkillPairs } from "../../utils/pvpTeams"
import { STYLE_LABELS } from "../../utils/pvpGuide"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { EncyclopediaIconLink } from "../EncyclopediaLinks"
import { hoverCardProps, ringFor } from "../../utils/hoverCards"
import type { PortraitLayers } from "../../types/portraitLayers"
import { nameMatches } from "../../utils/searchText"
import { nicknamesOf } from "../../utils/characterNicknames"
import { useCharacterNicknames } from "../../hooks/useCharacterNicknames"

/** The guide's pick, named for a screen reader and the tile's title. */
const RECOMMENDED_LABEL = "Recommended by the guide"

/** The most skill chips a search offers at once. */
const MAX_SKILL_CHIPS = 6

const CARD_TYPES = ["speed", "stamina", "power", "guts", "wit", "friend", "group"] as const
/** The rarity switch, in the game's order. null is All; 3 / 2 / 1 are SSR / SR / R. */
const RARITIES = [
	{ id: null, label: "All" },
	{ id: 3, label: "SSR" },
	{ id: 2, label: "SR" },
	{ id: 1, label: "R" },
] as const
/** A rarity, or "placeholder": the stand-in cards, which no other choice shows. */
type RarityFilter = (typeof RARITIES)[number]["id"] | "placeholder"

const CARD_TYPE_LABELS: Record<string, string> = {
	speed: "Speed",
	stamina: "Stamina",
	power: "Power",
	guts: "Guts",
	wit: "Wit",
	friend: "Friend",
	group: "Group",
}

interface PickerItem {
	id: number
	name: string
	/** Extra text the name search also reads (a card's title). */
	alias: string
	/** Her character id, whose nicknames the search also reads (never shown). */
	characterId: number | null
	image: string | null
	/** An uma's borderless art, drawn in the site's frame (FramedUma); null for a support card. */
	portrait: string | null
	/** An uma's layered art (FramedUma `layers`); null for a support card. */
	portrait_layers: PortraitLayers | null
	/** A support card, drawn as the game draws it (FramedCard); null for an uma. */
	card: FramedCardArt | null
	skills: CatalogueSkillLink[]
	cardType: string | null
	/** A support card's 1 / 2 / 3 (R / SR / SSR); null for an uma. */
	rarity: number | null
	/** "Your best SSR Speed card": shown only under Placeholder, never hidden by Owned only. */
	placeholder: boolean
	apt: CatalogueUma["apt"] | null
}

type PickerPlace = "uma" | "card" | "borrow"

/**
 * The team pickers' filters, kept until the page reloads (the team, 2026-10-30:
 * re-setting them on every slot was the clunky part). In module scope because
 * the picker is rebuilt on each opening. Only reachable behind the /app gate,
 * so prerendering never writes it. Owned only is per place: the borrow slot
 * holds a friend's card, so it starts on the full list and keeps its own
 * choice. The type and rarity carry across every support slot.
 */
const rememberedOwnedOnly: Partial<Record<PickerPlace, boolean>> = {}
const rememberedCardFilters: { cardType: string | null; rarity: RarityFilter } = { cardType: null, rarity: null }

type PvpCardPickerProps = {
	/** What the dialog is for: "Uma 2", "Card 3 for Maruzensky". */
	title: string
	skillsById: Map<number, CatalogueSkill>
	event: Pick<RaceEvent, "surface_type" | "distance" | "length">
	/** The style this place runs, for the aptitude badge and the star. */
	style: MemberStyle | null
	recommended: Set<number>
	/**
	 * The guide's picks style by style, for a place with no style yet (an empty
	 * spot): Recommended only then shows them all in a section per style, and
	 * `recommended` should be every style's (recommendedForPlace).
	 */
	recommendedByStyle?: { style: MemberStyle; ids: Set<number> }[]
	/** Why an id can't go here, or null when it can. Blocked tiles sort last. */
	blockReason: (id: number) => string | null
	/** A note on a pickable tile, such as "Out 2026/11/5, during this event". */
	noteFor?: (id: number) => string | null
	/**
	 * More under a tile's name: Team Trials shows a card's gold skills, each a
	 * link that opens the skill's popup (TrialsCardPicker's CardGolds). Drawn
	 * BESIDE the tile's button, never in it, so it may hold links and buttons,
	 * and a press on one never picks the tile; give each `position: relative`,
	 * or the tile's face covers it. A blocked tile's stays live. Null draws
	 * nothing. The list's scroll box is marked `data-picker-list`, for an extra
	 * that builds something only near the screen. Passing this prop at all moves
	 * every tile's note and reason out of the button too, so they stay under
	 * the extra (TILE_APART below).
	 */
	tileExtra?: (id: number) => ReactNode
	/** A line pinned under the grid, given the ids the filters leave: Team Trials credits UmaTL there. Null draws nothing. */
	foot?: (shown: number[]) => ReactNode
	selectedId: number | null
	/**
	 * `style`: the section the tile was picked from, when the place has no
	 * style yet and Recommended only groups the guide's picks by style.
	 */
	onPick: (id: number, style?: MemberStyle) => void
	/** Shown when the place is filled: empties it. */
	onRemove?: () => void
	/** What the search box starts with: a skill's name, from the skills panel. */
	initialSearch?: string
	/**
	 * What the player owns in this pool (the Collection), or null/absent for a
	 * guest. Draws an "Owned only" switch, on by default once anything is owned
	 * (owner, 2026-10-26), a tick on an owned uma and a card's limit break.
	 * Never a rule: an unowned card is still pickable with the switch off.
	 */
	owned?: OwnedForPicker | null
	/** A team slot: remembers the filters for that place. Omitted: they start fresh. */
	place?: PickerPlace
	/**
	 * A book button on each tile that opens its card, whose "Open Encyclopedia"
	 * goes on to the Encyclopedia (early access). Only where leaving loses
	 * nothing: the team builder and the team window save as they go. Off in
	 * the guide editor and the veteran form, where a stray click would drop an
	 * edit in progress.
	 */
	pageLinks?: boolean
	/**
	 * Drawn under the header: the Umas / Support cards switch of a skill
	 * search. Switching changes `pool` and `items` on this same mounted
	 * picker, so the search and the pinned skills carry across.
	 */
	tabs?: ReactNode
	/**
	 * A class for the dialog's root, to draw it in another page's palette (Team
	 * Trials' game look: teamTrials.css `.g-cards` points the gray and brand
	 * tokens this dialog is drawn with at the game's colours). The dialog is
	 * portalled to the body, so a page's own wrapper never reaches it.
	 */
	skin?: string
	onClose: () => void
} & ({ pool: "uma"; items: CatalogueUma[] } | { pool: "support"; items: CatalogueSupportCard[] })

/**
 * A tile's face (border, tint, the guide's ring). By default it is the
 * button's own box. With a `tileExtra` the button holds only the art and the
 * name, and its face is its ::before, stretched over the whole <li>: the face,
 * its hover and its press still cover the tile, while the extra sits on it as
 * the button's sibling. The <li> then takes the button's padding and border
 * (7px), so a tile is the same size either way.
 */
const TILE = {
	base: "rounded-lg border p-1.5",
	selected: "border-brand bg-brand/10",
	idle: "border-gray-600 bg-gray-700/50 hover:border-gray-500 hover:bg-gray-700",
	recommended: "ring-2 ring-recommended",
}
const TILE_APART = {
	base: "before:absolute before:inset-0 before:-z-10 before:rounded-lg before:border before:transition before:content-['']",
	selected: "before:border-brand before:bg-brand/10",
	idle: "before:border-gray-600 before:bg-gray-700/50 hover:before:border-gray-500 hover:before:bg-gray-700",
	recommended: "before:ring-2 before:ring-recommended",
}

function toItems(props: PvpCardPickerProps): PickerItem[] {
	if (props.pool === "uma") {
		return props.items.map((uma) => ({
			id: uma.id,
			name: uma.name,
			alias: "",
			characterId: uma.character_id,
			image: uma.image,
			portrait: uma.portrait ?? uma.image,
			portrait_layers: uma.portrait_layers ?? null,
			card: null,
			skills: uma.skills,
			cardType: null,
			rarity: null,
			placeholder: false,
			apt: uma.apt,
		}))
	}
	return props.items.map((card) => ({
		id: card.id,
		name: card.name,
		alias: card.title,
		characterId: card.character_id ?? null,
		image: card.image,
		portrait: null,
		portrait_layers: null,
		card,
		skills: card.skills,
		cardType: card.card_type,
		rarity: card.rarity,
		placeholder: Boolean(card.placeholder),
		apt: null,
	}))
}

export function PvpCardPicker(props: PvpCardPickerProps) {
	const { title, skillsById, event, style, recommended, recommendedByStyle, blockReason, noteFor, tileExtra, foot, selectedId, onPick, onRemove, onClose, pool, initialSearch, tabs, owned, place, pageLinks = false, skin } = props
	const [search, setSearch] = useState(initialSearch ?? "")
	// Names each tile's reason or note for its button, when they sit beside it (TILE_APART).
	const noteIds = useId()
	// The person's favorite umas get the rainbow frame (FramedUma).
	const oshiIds = useOshiIds()
	// Each tile's Encyclopedia page (early access; none for a placeholder card).
	const pages = useEncyclopediaHrefs()
	const [pinnedSkills, setPinnedSkills] = useState<number[]>([])
	const [cardType, setCardType] = useState<string | null>(place ? rememberedCardFilters.cardType : null)
	const [rarity, setRarity] = useState<RarityFilter>(place ? rememberedCardFilters.rarity : null)
	const [recommendedOnly, setRecommendedOnly] = useState(false)
	const [ownedOnly, setOwnedOnly] = useState(
		() => (place && rememberedOwnedOnly[place]) ?? (place !== "borrow" && Boolean(owned && owned.ids.size > 0))
	)
	const chooseCardType = (next: string | null) => {
		setCardType(next)
		if (place) rememberedCardFilters.cardType = next
	}
	const chooseRarity = (next: RarityFilter) => {
		setRarity(next)
		if (place) rememberedCardFilters.rarity = next
	}
	const chooseOwnedOnly = (next: boolean) => {
		setOwnedOnly(next)
		if (place) rememberedOwnedOnly[place] = next
	}

	useEffect(() => {
		const closeOnEscape = (keydown: KeyboardEvent) => {
			if (keydown.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [onClose])

	// props.items is stable for the dialog's life (the catalogue never changes
	// once loaded), so this runs once per open.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const items = useMemo(() => toItems(props), [props.items, props.pool])
	const query = search.trim().toLocaleLowerCase()
	const nicknames = useCharacterNicknames()
	// Skill id -> its ○/◎ pair, so either answers for the other. Built once:
	// the catalogue never changes while the dialog is open.
	const pairs = useMemo(() => whiteSkillPairs(skillsById.values()), [skillsById])

	// Skills whose name holds the query, among the skills this pool teaches.
	// Two letters at least, or "a" would chip half the skill list. A taught
	// white also matches by its pair's name, so "Right-Handed ◎" chips the
	// Right-Handed ○ that the cards teach.
	const matchingSkills = useMemo(() => {
		if (query.length < 2) return []
		const taught = new Set(items.flatMap((item) => item.skills.map((link) => link.skill)))
		const found: CatalogueSkill[] = []
		for (const id of taught) {
			const skill = skillsById.get(id)
			const names = (pairs.get(id) ?? [id]).map((member) => skillsById.get(member)?.name ?? "")
			if (skill && names.some((name) => name.toLocaleLowerCase().includes(query))) found.push(skill)
		}
		return found.sort((a, b) => a.name.localeCompare(b.name))
	}, [items, query, skillsById, pairs])
	const matchingSkillIds = new Set(matchingSkills.map((skill) => skill.id))

	const shown = items
		.filter((item) => {
			const skillIds = new Set(item.skills.map((link) => link.skill))
			// A pinned white is met by either half of its pair.
			if (!pinnedSkills.every((id) => (pairs.get(id) ?? [id]).some((member) => skillIds.has(member)))) return false
			// Nobody owns a placeholder; it stands in for what they do own.
			if (ownedOnly && owned && !owned.ids.has(item.id) && !item.placeholder) return false
			// The guide's picks alone (the team, 2026-11-20).
			if (recommendedOnly && !recommended.has(item.id)) return false
			// Support-only filters (see the header). A card with no rarity
			// reads as SSR, the convention on SupportCard.rarity.
			if (pool === "support") {
				if (cardType && item.cardType !== cardType) return false
				if (rarity === "placeholder") {
					if (!item.placeholder) return false
				} else if (item.placeholder || (rarity !== null && (item.rarity ?? 3) !== rarity)) return false
			}
			if (!query) return true
			if (nameMatches(query, item.name, item.alias, ...nicknamesOf(item.characterId, nicknames))) return true
			return item.skills.some((link) => matchingSkillIds.has(link.skill))
		})
		// Stable: what can be picked before what can't, the guide's picks
		// first within each, the catalogue's name order within those.
		.sort(
			(a, b) =>
				Number(blockReason(a.id) !== null) - Number(blockReason(b.id) !== null) ||
				Number(recommended.has(b.id)) - Number(recommended.has(a.id))
		)

	// Recommended only with no style yet: the shown tiles, a section per style
	// with picks among them. Null draws the one flat grid.
	const groups =
		recommendedOnly && style === null && recommendedByStyle
			? recommendedByStyle
					.map((group) => ({ style: group.style, items: shown.filter((item) => group.ids.has(item.id)) }))
					.filter((group) => group.items.length > 0)
			: null

	const aptitudes = pool === "uma" ? aptitudeKeysForEvent(event, style) : []
	// The card each tile's book opens (early access): an uma's rings this race
	// at this place's style.
	const ring = pool === "uma" ? ringFor(event, style) : []
	// The art's own shape: an uma tile is square, a support card is 3:4 (450x600).
	const artAspect = pool === "uma" ? "aspect-square" : "aspect-[3/4]"
	const chips = [
		...pinnedSkills.map((id) => skillsById.get(id)).filter((skill): skill is CatalogueSkill => Boolean(skill)),
		...matchingSkills.filter((skill) => !pinnedSkills.includes(skill.id)),
	].slice(0, Math.max(MAX_SKILL_CHIPS, pinnedSkills.length))

	const togglePin = (id: number) =>
		setPinnedSkills((pinned) => (pinned.includes(id) ? pinned.filter((kept) => kept !== id) : [...pinned, id]))

	// One tile. `group`: the style section it sits in when the place has no
	// style yet (an uma can be in several, so the key carries it), handed to
	// onPick as the style a new member starts on.
	const renderTile = (item: PickerItem, group?: MemberStyle) => {
		const reason = blockReason(item.id)
		const note = reason === null ? (noteFor?.(item.id) ?? null) : null
		const isRecommended = recommended.has(item.id)
		const isSelected = item.id === selectedId
		// An owned card's limit break, drawn as the Collection draws
		// it: FramedCard's diamonds along the bottom (the team,
		// 2026-11-25: a text badge top right hid the type icon).
		const limitBreak = item.card ? (owned?.limitBreaks.get(item.id) ?? null) : null
		const apart = tileExtra !== undefined
		const face = apart ? TILE_APART : TILE
		const saysMore = apart && (reason ?? note) !== null
		const more = (
			<>
				{reason && <span className="mt-0.5 text-[10px] leading-tight text-gray-400">{reason}</span>}
				{note && (
					<span className="mt-1 rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-brand" title={note}>
						{note}
					</span>
				)}
			</>
		)
		return (
			// `isolate` keeps the stretched face (z -10) inside its own tile.
			<li key={group ? `${group}-${item.id}` : item.id} className={`relative min-w-0 ${apart ? "isolate flex flex-col items-center p-[7px]" : ""}`}>
				<button
					type="button"
					disabled={reason !== null}
					aria-describedby={saysMore ? `${noteIds}-${item.id}` : undefined}
					aria-pressed={isSelected}
					title={reason ?? (isRecommended ? `${item.name}: ${RECOMMENDED_LABEL.toLowerCase()}` : item.name)}
					onClick={() => onPick(item.id, group)}
					// The guide's pick is the tile's outermost edge, a gold ring
					// outside its border, never a mark on the art (the team,
					// 2026-11-25). A ring, so the tile keeps its size and the
					// book button's 7px inset (below) still lands on the art;
					// gold, so it reads apart from a selected tile's green border.
					className={`flex w-full min-w-0 flex-col items-center text-center transition disabled:cursor-not-allowed disabled:opacity-40 ${face.base} ${
						isSelected ? face.selected : face.idle
					} ${isRecommended ? face.recommended : ""}`}
				>
					{isRecommended && <span className="sr-only">{RECOMMENDED_LABEL}</span>}
					<span className="relative block w-full">
						{item.portrait ? (
							<FramedUma src={item.portrait} layers={item.portrait_layers} oshi={oshiIds.has(item.id)} className="w-full" />
						) : item.card ? (
							<FramedCard card={item.card} limitBreaks={limitBreak} className="w-full" />
						) : item.image ? (
							<img src={item.image} alt="" loading="lazy" decoding="async" className={`${artAspect} w-full rounded object-cover`} />
						) : (
							<span className={`block ${artAspect} w-full rounded bg-gray-700`} aria-hidden="true" />
						)}
						{limitBreak !== null ? (
							// The diamonds are only a look; the words are for a screen reader.
							<span className="sr-only">In your collection, {limitBreakLabel(limitBreak)}</span>
						) : (
							owned?.ids.has(item.id) && (
								<span
									className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-black"
									title="In your collection"
								>
									<Check className="h-3 w-3" aria-hidden="true" />
								</span>
							)
						)}
					</span>
					<span className="mt-1 line-clamp-2 min-h-8 text-xs font-medium leading-tight text-gray-100">{item.name}</span>
					{item.apt && aptitudes.length > 0 && (
						<span className="mt-1 flex gap-1" aria-label="Aptitudes for this race">
							{aptitudes.map((aptitude) => (
								<span
									key={aptitude.key}
									title={aptitude.label}
									className="rounded border border-gray-600 bg-gray-900 px-1 text-[10px] font-bold text-gray-200"
								>
									{aptitudeLetter(item.apt?.[aptitude.key]) ?? "?"}
								</span>
							))}
						</span>
					)}
					{!apart && more}
				</button>
				{tileExtra?.(item.id)}
				{/* `relative` puts it over the face; it lets the pointer through, so a press on it is still the tile's. */}
				{saysMore && (
					<span id={`${noteIds}-${item.id}`} className="pointer-events-none relative flex flex-col items-center text-center">
						{more}
					</span>
				)}
				{/* The tile's Encyclopedia page, on the art's bottom-right
				    corner, the one corner the art leaves free (the owned tick
				    and the card's type icon are top right, the limit-break
				    diamonds bottom left, their band's right end empty under
				    the book). A SIBLING of the tile, since a link
				    inside a button is invalid HTML. This box traces the art: the
				    button's 1px border plus its p-1.5 put the art 7px in, at its
				    own aspect, so the corner lands on it at any column width.
				    A click opens the card over the picker (hover); a tap or the
				    keyboard follows the link. Leaving either way closes the
				    picker (CloseOnLeave, below). */}
				{pageLinks && (
					<span className={`pointer-events-none absolute left-[7px] right-[7px] top-[7px] ${artAspect}`}>
						<EncyclopediaIconLink
							href={pool === "uma" ? pages.uma(item.id) : pages.card(item.id)}
							name={item.name}
							hover={hoverCardProps(pool === "uma" ? "uma" : "card", item.id, { ring })}
							className="pointer-events-auto absolute bottom-0.5 right-0.5"
						/>
					</span>
				)}
			</li>
		)
	}

	const footLine = foot?.(shown.map((item) => item.id))

	return createPortal(
		<div
			className={`fixed inset-0 z-[10000] flex items-center justify-center bg-gray-950/75 p-4${skin ? ` ${skin}` : ""}`}
			onMouseDown={(mouse) => {
				if (mouse.target === mouse.currentTarget) onClose()
			}}
		>
			{pageLinks && <CloseOnLeave onClose={onClose} />}
			<section
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className="flex max-h-[min(48rem,calc(100vh-2rem))] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-edge bg-gray-800 shadow-2xl"
			>
				<header className="flex flex-wrap items-center gap-3 border-b border-gray-700 px-4 py-3">
					<div className="min-w-0 flex-1">
						<h2 className="truncate text-base font-semibold text-gray-100">{title}</h2>
						<p className="text-xs text-gray-400">
							Search by name or by a skill the {pool === "uma" ? "uma" : "card"} has.
						</p>
					</div>
					<label className="relative w-full sm:w-72">
						<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
						<input
							autoFocus
							type="search"
							aria-label="Search"
							value={search}
							onChange={(change) => setSearch(change.target.value)}
							placeholder={pool === "uma" ? "Name or skill…" : "Card, title or skill…"}
							className="pvp-field w-full rounded border border-gray-600 bg-gray-900 py-2 pl-9 pr-3 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus:border-brand"
						/>
					</label>
					{onRemove && (
						<button
							type="button"
							className="flex h-9 items-center gap-1.5 rounded-md border border-gray-600 px-3 text-sm text-gray-300 transition hover:bg-gray-700 hover:text-gray-100"
							onClick={onRemove}
						>
							<Trash2 className="h-4 w-4" />
							Remove
						</button>
					)}
					<button
						type="button"
						aria-label="Close"
						className="flex h-9 w-9 items-center justify-center rounded-md border border-gray-600 text-gray-300 transition hover:bg-gray-700 hover:text-gray-100"
						onClick={onClose}
					>
						<X className="h-5 w-5" />
					</button>
				</header>

				{tabs && <div className="border-b border-gray-700 px-4 py-2">{tabs}</div>}

				{(chips.length > 0 || pool === "support" || owned || recommended.size > 0) && (
					<div className="flex flex-col gap-2 border-b border-gray-700 bg-gray-900/35 px-4 py-2">
						{recommended.size > 0 && (
							<label className="flex w-fit items-center gap-1.5 text-xs font-medium text-gray-300">
								<input type="checkbox" checked={recommendedOnly} onChange={(change) => setRecommendedOnly(change.target.checked)} />
								{/* The key to the tiles' gold ring. */}
								<span className="h-3 w-3 shrink-0 rounded-sm ring-2 ring-inset ring-recommended" aria-hidden="true" />
								Recommended only
								<span className="text-gray-500">(the guide's {recommended.size})</span>
							</label>
						)}
						{owned && (
							<label className="flex w-fit items-center gap-1.5 text-xs font-medium text-gray-300">
								<input type="checkbox" checked={ownedOnly} onChange={(change) => chooseOwnedOnly(change.target.checked)} />
								Owned only
								<span className="text-gray-500">({owned.ids.size} in your collection)</span>
							</label>
						)}
						{pool === "support" && (
							<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
								{/* Rarity on the left, the type chips pushed to the right
								    (owner's layout). Rarity is one of four, so a segmented
								    switch like the gallery's sort; the type chips toggle on and
								    off. */}
								<div className="flex gap-0.5 rounded-lg bg-gray-900/70 p-0.5" role="group" aria-label="Rarity">
									{RARITIES.map((option) => (
										<button
											key={option.label}
											type="button"
											aria-pressed={rarity === option.id}
											onClick={() => chooseRarity(option.id)}
											className={`rounded-md px-2.5 py-0.5 text-xs font-medium transition ${
												rarity === option.id ? "bg-gray-700 text-brand shadow-sm" : "text-gray-400 hover:bg-gray-800 hover:text-gray-100"
											}`}
										>
											{option.label}
										</button>
									))}
								</div>
								{/* Its own box beside the rarities, not one of them: the
								    stand-ins are no rarity's cards (owner, 2026-10-27). */}
								<div className="flex rounded-lg bg-gray-900/70 p-0.5" role="group" aria-label="Placeholder cards">
									<button
										type="button"
										aria-pressed={rarity === "placeholder"}
										onClick={() => chooseRarity(rarity === "placeholder" ? null : "placeholder")}
										className={`rounded-md px-2.5 py-0.5 text-xs font-medium transition ${
											rarity === "placeholder" ? "bg-gray-700 text-brand shadow-sm" : "text-gray-400 hover:bg-gray-800 hover:text-gray-100"
										}`}
									>
										Placeholder
									</button>
								</div>
								{/* ml-auto keeps the chips on the right even when they wrap
								    to a line of their own. */}
								<div className="ml-auto flex flex-wrap justify-end gap-1.5" role="group" aria-label="Card type">
									{CARD_TYPES.map((type) => (
										<button
											key={type}
											type="button"
											aria-pressed={cardType === type}
											onClick={() => chooseCardType(cardType === type ? null : type)}
											className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
												cardType === type
													? "border-brand bg-brand/15 text-brand"
													: "border-gray-600 text-gray-300 hover:border-gray-500"
											}`}
										>
											{CARD_TYPE_LABELS[type]}
										</button>
									))}
								</div>
							</div>
						)}
						{chips.length > 0 && (
							<div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Has skill">
								<span className="text-xs text-gray-500">Has skill:</span>
								{chips.map((skill) => {
									const pinned = pinnedSkills.includes(skill.id)
									return (
										<button
											key={skill.id}
											type="button"
											aria-pressed={pinned}
											title={skill.description}
											onClick={() => togglePin(skill.id)}
											className={`flex items-center gap-1 rounded-full border py-0.5 pl-0.5 pr-2 text-xs transition ${
												pinned
													? "border-brand bg-brand/15 text-brand"
													: "border-gray-600 text-gray-200 hover:border-gray-500"
											}`}
										>
											{skill.image ? (
												<img src={skill.image} alt="" className="h-4 w-4" loading="lazy" decoding="async" />
											) : (
												<span className="h-4 w-4 rounded-full bg-gray-700" aria-hidden="true" />
											)}
											{skill.name}
											{pinned && <X className="h-3 w-3" aria-hidden="true" />}
										</button>
									)
								})}
							</div>
						)}
					</div>
				)}

				<div data-picker-list="" className="min-h-0 overflow-y-auto p-4">
					{shown.length === 0 ? (
						<p className="py-12 text-center text-sm text-gray-400">
							{/* A rarity and a type can empty the grid with nothing typed. */}
							{query ? "Nothing matches that search." : "Nothing matches these filters."}
							{ownedOnly && " Turn off Owned only to see everything."}
							{recommendedOnly && " Turn off Recommended only to see everything."}
						</p>
					) : groups ? (
						// No style yet: every style's picks, a section each (the team,
						// 2026-11-25: it read Front's alone before a style was chosen).
						<div className="flex flex-col gap-4">
							{groups.map((group) => (
								<section key={group.style} aria-label={`Recommended for ${STYLE_LABELS[group.style]}`}>
									<h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
										{STYLE_LABELS[group.style]} <span className="font-normal normal-case tracking-normal text-gray-500">({group.items.length})</span>
									</h3>
									<ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-3">
										{group.items.map((item) => renderTile(item, group.style))}
									</ul>
								</section>
							))}
						</div>
					) : (
						<ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-3">
							{shown.map((item) => renderTile(item))}
						</ul>
					)}
				</div>
				{footLine && <div className="border-t border-gray-700 px-4 py-1.5 text-[11px] text-gray-400">{footLine}</div>}
			</section>
		</div>,
		document.body
	)
}

/**
 * Closes the picker when the route's page changes under it. Every way out of
 * a picker with book buttons goes through here: the book followed as a link
 * (a tap, the keyboard) and "Open Encyclopedia" in the card a click on the book
 * opens, which is a link outside the picker. In the team window the picker
 * would otherwise stay open over the page it led to.
 *
 * Its own component because it needs the router, and a picker without books
 * (the guide editor, the veteran form) has no reason to.
 */
function CloseOnLeave({ onClose }: { onClose: () => void }) {
	const { pathname } = useLocation()
	const openedOn = useRef(pathname)
	useEffect(() => {
		if (pathname !== openedOn.current) onClose()
	}, [pathname, onClose])
	return null
}
