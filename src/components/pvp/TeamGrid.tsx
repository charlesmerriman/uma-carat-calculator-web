/**
 * A PvP team: three panels, one per uma, each holding her portrait, her five
 * support cards and the borrowed card (slot six), set apart by a divider.
 *
 * SCALES AS ONE PICTURE. Every tile keeps its art's shape (the portrait is
 * square, a support card 3:4, the game's 450x600 art) and the row is a fixed
 * set of fractional columns, so the same component fills the PvP page's My team view
 * and (R2b) the 26rem team drawer. Nothing in here measures the screen; card
 * names under the tiles drop out below `sm`, where they would not fit.
 *
 * It draws and reports clicks; it owns no state. The caller opens the picker
 * and applies the edit (components/pvp/TeamBuilder.tsx).
 */

import { useMemo, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ChevronDown, ChevronUp, Handshake, Heart, Plus, UserPlus, X } from "lucide-react"
import { STYLE_LABELS } from "../../utils/pvpGuide"
import { MEMBER_STYLES, PVP_BORROW_SLOT, PVP_TEAM_SIZE, memberAt } from "../../utils/pvpTeams"
import { aptitudeKeysForEvent, aptitudeLetter } from "../../utils/courseAptitude"
import type { RaceEvent } from "../../types"
import { releaseBlockReason, releaseNote, type ReleaseStatus } from "../../utils/cardRelease"
import type { ReleaseCheck } from "../../hooks/useCardReleases"
import type { CatalogueSupportCard, CatalogueUma, MemberStyle, PvpTeamMember } from "../../types/pvpTeam"
import { CardDropSlot, DraggableCard, UmaDropSpot } from "./CardDrag"
import { FramedUma } from "../FramedUma"
import { CardTypeTally } from "./CardTypeTally"
import { splitOutfit } from "../../utils/umaName"
import { DebufferMark } from "./DebufferMark"
import { FramedCard, type FramedCardArt } from "../FramedCard"
import { VeteranPicker } from "../collection/VeteranPicker"
import type { TrainedUma } from "../../types/trainedUma"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { CARD_LINK_TITLE, hoverCardProps, ringFor } from "../../utils/hoverCards"
import { EncyclopediaIconLink } from "../EncyclopediaLinks"
import type { PlannedParent } from "../../types/parents"
import type { ParentBook } from "../../utils/parents"
import { gameIdIndex, type GameIdIndex } from "../../utils/veteranGameData"
import { useMemberFamily } from "../../hooks/useMemberFamily"
import { MemberParents } from "./MemberParents"
import type { PortraitLayers } from "../../types/portraitLayers"

/**
 * "Use this deck" dealing a guide's deck onto a spot (TeamBuilder; owner,
 * 2026-10-24), the only thing in the grid that animates. `counts`: how many
 * decks each spot has been dealt; a new count re-keys that spot's six card
 * slots, so each old card rises out and the deck's card rises in from below,
 * left to right. `now`: the spot being dealt this moment, whose cards also deal
 * in when its panel first appears (an empty spot that just got its uma).
 * Every other edit (a pick, a removal, Undo) keeps the keys and is instant.
 */
export interface DeckDeal {
	counts: Partial<Record<number, number>>
	now: number | null
}

export interface TeamGridProps {
	members: PvpTeamMember[]
	umasById: Map<number, CatalogueUma>
	cardsById: Map<number, CatalogueSupportCard>
	/** The event's course, for each uma's aptitude letters. Omitted: no letters. */
	course?: Pick<RaceEvent, "surface_type" | "distance" | "length">
	/** Is this uma one of the player's favorites (oshis)? Draws the frame. */
	isFavorite?: (umaId: number) => boolean
	/** The event's release check, for the During / Too late flags. */
	releaseFor?: ReleaseCheck
	onPickUma: (position: number) => void
	onPickCard: (position: number, slot: number) => void
	onStyleChange: (position: number, style: MemberStyle) => void
	/**
	 * Mark an uma as the team's debuffer, or not (My team's toggle beside her
	 * style). Omitted: the mark shows when set, with no toggle.
	 */
	onDebufferChange?: (position: number, debuffer: boolean) => void
	onClearUma: (position: number) => void
	/** Move the uma at `position` up (-1) or down (1), trading places (moveMember). Omitted: no arrows. */
	onMoveUma?: (position: number, by: -1 | 1) => void
	onClearCard: (position: number, slot: number) => void
	/** A guide deck being dealt (TeamBuilder's "Use this deck"); none elsewhere. */
	deal?: DeckDeal
	/**
	 * The account's veterans and how to link one (My team, signed in). A
	 * linked veteran's aptitudes replace the uma's base letters. Omitted
	 * (a guest, the team window): no veteran picker.
	 */
	veterans?: TrainedUma[]
	onVeteranChange?: (position: number, trainedUma: number | null) => void
	/** Her planned parents replaced (My team). Omitted: no Parents row. The team window draws none. */
	onParentsChange?: (position: number, parents: PlannedParent[]) => void
}

const OWNED_SLOTS = [1, 2, 3, 4, 5]
const POSITIONS = Array.from({ length: PVP_TEAM_SIZE }, (_, index) => index)
// One card after another, left to right: the next slot starts this much later.
const DEAL_STEP = 0.12
// How far a card rises as it goes, and from how far below the new one comes.
const DEAL_RISE = 28

/**
 * Two layouts (pvp.css "My team"), switched by the team's own width.
 *
 * From 40rem of team the portrait is a plate on the left, as tall as the
 * header and the row of cards beside it, and the cards are ONE line, the 2px
 * column the divider before the borrowed card.
 *
 * Narrower, that line made seven ~40px tiles per uma, too small to tell the
 * cards apart. A phone gets a large portrait with the six cards 3x2 beside
 * it: the portrait at 2.7fr is about as tall as two 1fr cards at 3:4 (2 x
 * 1.33, plus the gap). The divider goes; the borrowed card keeps its
 * handshake badge, which is what marks it anyway.
 */
export function TeamGrid(props: TeamGridProps) {
	const { umasById, veterans } = props
	// What the parents are looked up in, once for the three panels.
	const book = useMemo<ParentBook>(() => ({ umasById, veteransById: new Map((veterans ?? []).map((veteran) => [veteran.id, veteran])) }), [umasById, veterans])
	const byGameId = useMemo(() => gameIdIndex({ umas: [...umasById.values()], support_cards: [] }), [umasById])
	return (
		<div className="pvp-team flex flex-col gap-3" aria-label="Your team">
			{POSITIONS.map((position) => (
				<MemberPanel key={position} position={position} book={book} byGameId={byGameId} {...props} />
			))}
		</div>
	)
}

function MemberPanel({
	position,
	members,
	umasById,
	cardsById,
	course,
	releaseFor,
	isFavorite,
	onPickUma,
	onPickCard,
	onStyleChange,
	onDebufferChange,
	onClearUma,
	onMoveUma,
	onClearCard,
	deal,
	veterans,
	onVeteranChange,
	onParentsChange,
	book,
	byGameId,
}: TeamGridProps & { position: number; book: ParentBook; byGameId: GameIdIndex }) {
	const member = memberAt(members, position)
	const reduceMotion = useReducedMotion()
	const seconds = (value: number) => (reduceMotion ? 0 : value)
	const dealCount = deal?.counts[position] ?? 0
	const dealtNow = deal?.now === position
	const uma = member ? umasById.get(member.uma) : undefined
	const family = useMemberFamily(onParentsChange ? member : undefined, uma, book)
	const umaLabel = uma?.name ?? `uma ${position + 1}`
	// Encyclopedia pages (early access; null for everyone else, and for a
	// placeholder card). Every tile is already a button (pick, drag), so the
	// NAMES are links (the uma's in the header, each card's caption under it)
	// and each tile has the picker's book button on its bottom-right corner
	// (the team, 2026-11-25), which a phone needs: it hides the captions.
	const pages = useEncyclopediaHrefs()

	const cardTile = (slot: number) => {
		const entry = member?.cards.find((card) => card.slot === slot)
		const card = entry ? cardsById.get(entry.support_card) : undefined
		const borrow = slot === PVP_BORROW_SLOT
		const slotName = borrow ? "Borrow" : `Card ${slot}`
		// Left to right, the borrowed card (slot six) last.
		const order = slot - 1
		const tile = (
			<Tile
				art={entry ? (card?.image ?? null) : undefined}
				card={card}
				caption={entry ? (card?.name ?? "Unknown card") : slotName}
				captionHref={entry ? pages.card(entry.support_card) : null}
				captionHover={entry ? hoverCardProps("card", entry.support_card) : undefined}
				disabled={!member}
				disabledHint="Pick an uma first"
				shape="card"
				flag={entry ? releaseFor?.("support", entry.support_card) : undefined}
				page={entry ? { href: pages.card(entry.support_card), name: card?.name ?? "this card", hover: hoverCardProps("card", entry.support_card) } : undefined}
				badge={borrow && entry ? <Handshake className="h-3 w-3" aria-label="Borrowed" /> : null}
				label={
					entry
						? `Change ${borrow ? "the borrowed card" : `card ${slot}`} for ${umaLabel}: ${card?.name ?? "unknown"}`
						: `Add ${borrow ? "the borrowed card" : `card ${slot}`} for ${umaLabel}`
				}
				onClick={() => onPickCard(position, slot)}
				onClear={entry ? () => onClearCard(position, slot) : undefined}
				clearLabel={`Remove ${card?.name ?? "this card"}`}
				empty={<Plus className="h-4 w-4" />}
			/>
		)
		// The slot's key changes only when a deck is dealt here (DeckDeal):
		// then the old card rises and fades out while the deck's rises in from
		// below, a beat after it. popLayout lifts the leaving card out of the
		// cell (absolute, against this relative box) so the two share its place.
		// initial: on a panel that appears mid-deal, the cards deal in too.
		return (
			<CardDropSlot key={slot} position={position} slot={slot} className="relative min-w-0">
				<AnimatePresence mode="popLayout" initial={dealtNow}>
					<motion.div
						key={`${dealCount}-${slot}`}
						initial={{ opacity: 0, y: DEAL_RISE }}
						animate={{ opacity: 1, y: 0, transition: { duration: seconds(0.26), delay: seconds(order * DEAL_STEP + 0.14), ease: "easeOut" } }}
						exit={{ opacity: 0, y: -DEAL_RISE, transition: { duration: seconds(0.2), delay: seconds(order * DEAL_STEP), ease: "easeIn" } }}
					>
						<DraggableCard
							id={`slot-card-${position}-${slot}`}
							drag={entry ? { from: "slot", position, slot, cardId: entry.support_card } : null}
						>
							{tile}
						</DraggableCard>
					</motion.div>
				</AnimatePresence>
			</CardDropSlot>
		)
	}

	// An empty spot is one slim row, not a grid of blank squares: three of
	// those read as a form nobody has started. The slots appear with the uma.
	if (!member) {
		return (
			// An uma dragged from Guide picks can land here too (CardDrag.tsx).
			<UmaDropSpot position={position}>
				<button
					type="button"
					aria-label={`Add uma ${position + 1}`}
					onClick={() => onPickUma(position)}
					className="group flex w-full items-center gap-3 rounded-xl border border-dashed border-gray-600 bg-gray-800/40 p-2.5 text-left transition hover:border-brand hover:bg-brand/5 sm:p-3"
				>
					<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-700 text-xs font-bold text-gray-400 transition group-hover:bg-brand group-hover:text-black" aria-hidden="true">
						{position + 1}
					</span>
					<UserPlus className="h-5 w-5 shrink-0 text-gray-500 transition group-hover:text-brand" aria-hidden="true" />
					<span className="min-w-0">
						<span className="block text-sm font-semibold text-gray-200 group-hover:text-brand">Add an uma</span>
						<span className="block truncate text-xs text-gray-500">Then pick her five support cards and a borrowed one.</span>
					</span>
				</button>
			</UmaDropSpot>
		)
	}

	const number = (
		<span className="pvp-member__num" aria-hidden="true">
			{position + 1}
		</span>
	)
	const { base, outfit } = splitOutfit(umaLabel)
	const canMove = (by: -1 | 1) => position + by >= 0 && position + by < PVP_TEAM_SIZE

	return (
		// The 2026-12-15 restyle (pvp.css "My team"): no colours of her own, her
		// portrait on an inset plate. From 40rem of team the plate is a column
		// on the left and the header and cards share the right; narrower (a
		// phone) the header runs across the top and the portrait sits beside
		// her cards, three by two. data-layers: her ears rise above the
		// portrait, so the stylesheet leaves them room.
		<section className="card-panel pvp-member" aria-label={umaLabel} data-layers={uma?.portrait_layers ? "" : undefined}>
			<div className="pvp-member__plate">
				{number}
				{/* Dropping an uma here swaps her in and keeps the deck, like Replace. */}
				<UmaDropSpot position={position} className="min-w-0">
					<Tile
						art={uma?.portrait ?? uma?.image ?? null}
						layers={uma?.portrait_layers}
						framed
						large
						page={{ href: pages.uma(member.uma), name: umaLabel, hover: hoverCardProps("uma", member.uma, { ring: ringFor(course, member.style) }) }}
						flag={releaseFor?.("uma", member.uma)}
						favorite={isFavorite?.(member.uma) ?? false}
						label={`Change uma ${position + 1}: ${umaLabel}`}
						onClick={() => onPickUma(position)}
						empty={null}
					/>
				</UmaDropSpot>
			</div>

			{/* A grid of named areas, so a phone can put the tally and the style
			    on a second line under her name and the arrows beside it. */}
			<header className="pvp-member__head">
				{number}
				<div className="pvp-member__who">
					<h3 className="pvp-member__name">
						{/* Her tile opens the picker, so her name opens her card: it
						    rings what this race asks of her at the style she runs. */}
						<PageName
							href={pages.uma(member.uma)}
							name={base}
							hover={hoverCardProps("uma", member.uma, { ring: ringFor(course, member.style) })}
						/>
						{outfit && <span className="pvp-member__outfit">{" "}{outfit}</span>}
					</h3>
					{course && uma && (
						<AptitudeLetters
							// Her veteran's letters once one is linked: inheritance may have fixed a D.
							// Else the ones her planned parents start her on, else her own.
							apt={veterans?.find((veteran) => veteran.id === member.trained_uma)?.apt ?? family.letters ?? uma.apt}
							course={course}
							style={member.style}
						/>
					)}
					{veterans && onVeteranChange && (
						<VeteranPicker
							uma={uma}
							value={member.trained_uma}
							veterans={veterans}
							oshi={isFavorite?.(member.uma) ?? false}
							onChange={(trainedUma) => onVeteranChange(position, trainedUma)}
						/>
					)}
				</div>
				<div className="pvp-member__tally">
					<CardTypeTally types={member.cards.map((entry) => cardsById.get(entry.support_card)?.card_type)} small />
				</div>
				<label className="pvp-member__style relative">
					<span className="sr-only">Running style for {umaLabel}</span>
					<select
						value={member.style}
						onChange={(change) => onStyleChange(position, change.target.value as MemberStyle)}
						className="cursor-pointer appearance-none rounded-lg border border-gray-500 bg-(--card-fill) py-1.5 pl-3 pr-7 text-xs font-extrabold text-gray-50 outline-none transition hover:border-gray-400 focus-visible:border-brand"
					>
						{MEMBER_STYLES.map((style) => (
							<option key={style} value={style}>
								{STYLE_LABELS[style]}
							</option>
						))}
					</select>
					<ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
				</label>
				<span className="pvp-member__deb">
					{onDebufferChange ? (
						// The debuffer toggle (owner, 2026-12-10: beside the style). On,
						// it is the guides' "D" itself; off, the same letter in outline.
						<button
							type="button"
							aria-pressed={member.is_debuffer === true}
							aria-label={`Debuffer: ${umaLabel}`}
							title="Debuffer"
							onClick={() => onDebufferChange(position, member.is_debuffer !== true)}
							className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full outline-none transition hover:bg-gray-700 focus-visible:ring-2 focus-visible:ring-brand"
						>
							{member.is_debuffer ? (
								<DebufferMark />
							) : (
								<span aria-hidden="true" className="grid h-5 w-5 place-items-center rounded border border-gray-500 text-[9px] font-bold text-gray-300">
									D
								</span>
							)}
						</button>
					) : (
						member.is_debuffer && <DebufferMark />
					)}
				</span>
				{onMoveUma && (
					// Up and down: she trades places with the uma above or below,
					// each keeping her deck (the team's ask: no way to reorder).
					// An end of the team has nowhere to go, so its arrow is off.
					<span className="pvp-move" role="group" aria-label={`Move ${umaLabel}`}>
						<button type="button" aria-label={`Move ${umaLabel} up`} title="Move up" disabled={!canMove(-1)} onClick={() => onMoveUma(position, -1)}>
							<ChevronUp aria-hidden="true" />
						</button>
						<button type="button" aria-label={`Move ${umaLabel} down`} title="Move down" disabled={!canMove(1)} onClick={() => onMoveUma(position, 1)}>
							<ChevronDown aria-hidden="true" />
						</button>
					</span>
				)}
				<button
					type="button"
					aria-label={`Remove ${umaLabel} from the team`}
					title="Remove from the team"
					onClick={() => onClearUma(position)}
					className="pvp-member__remove flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-700 hover:text-gray-100"
				>
					<X className="h-4 w-4" />
				</button>
			</header>

			<div className="pvp-member__cards">
				{OWNED_SLOTS.map(cardTile)}
				<span className="pvp-member__divider" aria-hidden="true" />
				{cardTile(PVP_BORROW_SLOT)}
			</div>

			{uma && onParentsChange && (
				<MemberParents
					// Another uma in the spot starts closed: these are someone else's parents.
					key={member.uma}
					uma={uma}
					family={family}
					book={book}
					byGameId={byGameId}
					edit={{
						guest: !veterans,
						blockReason: (candidate) => (releaseFor ? releaseBlockReason(releaseFor("uma", candidate.id)) : null),
						onChange: (parents) => onParentsChange(position, parents),
					}}
				/>
			)}
		</section>
	)
}

/**
 * One square. `art` undefined means empty (a dashed box with `empty` in it);
 * null means filled but with no picture uploaded.
 */
function Tile({
	art,
	layers,
	label,
	onClick,
	empty,
	caption,
	captionHref = null,
	captionHover,
	shape = "square",
	card,
	framed = false,
	large: _large = false,
	disabled = false,
	disabledHint,
	page,
	favorite = false,
	flag,
	badge = null,
	onClear,
	clearLabel,
	className = "",
}: {
	art: string | null | undefined
	/** A framed uma's layered art (FramedUma `layers`). */
	layers?: PortraitLayers | null
	label: string
	onClick: () => void
	empty: ReactNode
	caption?: string
	/** The caption's Encyclopedia page: the name becomes a link. Null: plain text. */
	captionHref?: string | null
	/**
	 * The card's attributes (utils/hoverCards.ts) for the caption's name link:
	 * the tile's own click opens the picker, so the name opens the card.
	 */
	captionHover?: Record<string, string>
	/** "card" is the support art's 3:4; the default is the portrait's square. */
	shape?: "square" | "card"
	/** A support card: drawn as the game draws it (FramedCard), its art from the card itself. */
	card?: FramedCardArt
	/** An uma: drawn in the site's frame (FramedUma), the rainbow one for a favorite. */
	framed?: boolean
	large?: boolean
	disabled?: boolean
	disabledHint?: string
	/** The tile's Encyclopedia page, a book on its bottom-right corner; none while empty. */
	page?: { href: string | null; name: string; hover?: Record<string, string> }
	/** A favorite uma: the rainbow frame (FramedUma). */
	favorite?: boolean
	flag?: ReleaseStatus
	badge?: ReactNode
	onClear?: () => void
	clearLabel?: string
	/** Placement in the row's grid (the portrait spans two rows on a phone). */
	className?: string
}) {
	const filled = art !== undefined
	// A card is its own frame, like a framed uma: no box of ours round it.
	const ownFrame = filled && (framed || card !== undefined)
	return (
		<div className={`min-w-0 ${className}`}>
			<div className="group relative">
				<button
					type="button"
					aria-label={label}
					title={disabled ? disabledHint : caption}
					disabled={disabled}
					onClick={onClick}
					className={`${shape === "card" ? "aspect-[3/4]" : "aspect-square"} w-full outline-none transition focus-visible:ring-2 focus-visible:ring-brand ${
						ownFrame
							? // The frame is the tile's edge, so the focus ring follows its corner.
								`block ${framed ? "rounded-[10.75%]" : "rounded-[6%/4.5%]"} hover:brightness-110`
							: filled
								? "block overflow-hidden rounded-lg bg-gray-700 ring-1 ring-gray-600 hover:ring-2 hover:ring-brand/70"
								: `flex items-center justify-center overflow-hidden rounded-lg border border-dashed text-gray-500 ${
										disabled
											? "cursor-not-allowed border-gray-700/70 bg-gray-900/30 text-gray-700"
											: "border-gray-600 bg-gray-900/50 hover:border-brand hover:bg-brand/5 hover:text-brand"
									}`
					}`}
				>
					{filled && framed ? (
						<FramedUma src={art} layers={layers} oshi={favorite} className="w-full" />
					) : filled && card ? (
						<FramedCard card={card} className="h-full w-full" />
					) : filled ? (
						art ? (
							<img src={art} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
						) : (
							<span className="block h-full w-full bg-gray-700" aria-hidden="true" />
						)
					) : (
						empty
					)}
				</button>
				<ReleaseFlag status={flag} />
				{/* Top left, the one corner nothing else uses: the card's type icon
				    is top right, the book bottom right, the release flag bottom left. */}
				{badge && (
					<span className="pointer-events-none absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-black">
						{badge}
					</span>
				)}
				{/* A sibling of the tile's button (a link inside a button is invalid).
				    A click opens the card over the page (hover), a tap or the keyboard
				    follows the link. Smaller on a phone, where a card is about 55px wide. */}
				{filled && page && (
					<EncyclopediaIconLink
						href={page.href}
						name={page.name}
						hover={page.hover}
						className="absolute bottom-0.5 right-0.5 max-sm:h-5 max-sm:w-5"
					/>
				)}
				{onClear && (
					<button
						type="button"
						aria-label={clearLabel}
						onClick={onClear}
						className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-gray-500 bg-gray-900 text-gray-300 opacity-0 shadow transition hover:bg-gray-700 hover:text-gray-100 focus-visible:opacity-100 group-hover:opacity-100"
					>
						<X className="h-3 w-3" />
					</button>
				)}
			</div>
			{caption && (
				<p
					className={`mt-1 hidden truncate text-center text-[11px] leading-tight sm:block ${
						filled ? "text-gray-300" : "text-gray-500"
					}`}
					title={captionHref ? undefined : caption}
				>
					<PageName href={captionHref} name={caption} hover={captionHover} />
				</p>
			)}
		</div>
	)
}

/**
 * A name that links to its Encyclopedia page when it has one (the Rankings
 * pattern, EncyclopediaName), else the same text. It inherits the size and
 * colour of the line it sits in, so the header and the caption keep their look
 * and only the hover says it's a link. Shared with CompactTeamGrid.
 *
 * With `hover` (hoverCardProps) a mouse click opens the uma's or card's card
 * instead, and the card's "Open Encyclopedia" goes on to the page. The team's
 * tiles can't open it themselves: their click opens the picker.
 */
export function PageName({ href, name, hover }: { href: string | null; name: string; hover?: Record<string, string> }) {
	if (!href) return <>{name}</>
	return (
		<Link
			to={href}
			{...hover}
			title={hover ? `${name}: ${CARD_LINK_TITLE.toLowerCase()}` : `Open ${name} in the Encyclopedia`}
			className="transition-colors hover:text-brand hover:underline"
		>
			{name}
		</Link>
	)
}

/**
 * "Turf A · Medium S · Front B": the letters this race asks of her. A and S
 * in gold, D and below in red, so a poor fit stands out before race day.
 */
function AptitudeLetters({ apt, course, style }: {
	apt: CatalogueUma["apt"]
	course: Pick<RaceEvent, "surface_type" | "distance" | "length">
	style: MemberStyle
}) {
	const aptitudes = aptitudeKeysForEvent(course, style)
	if (aptitudes.length === 0) return null
	return (
		<p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-gray-400" aria-label="Aptitudes for this race">
			{aptitudes.map((aptitude) => {
				const value = apt[aptitude.key]
				const letter = aptitudeLetter(value) ?? "?"
				const tone = value == null ? "text-gray-500" : value >= 7 ? "text-brand" : value <= 4 ? "text-highlight" : "text-gray-200"
				return (
					<span key={aptitude.key}>
						{aptitude.label} <span className={`font-bold ${tone}`}>{letter}</span>
					</span>
				)
			})}
		</p>
	)
}

/**
 * A card on the team that arrives mid-event ("During", gold), after it
 * ("Too late", red) or is not on global at all ("Not out", red); the last
 * two can only be on a team from before the rule or a date that moved.
 * The tooltip has the date. utils/cardRelease.ts has the rule.
 */
export function ReleaseFlag({ status }: { status: ReleaseStatus | undefined }) {
	if (!status || status.kind === "available") return null
	const during = status.kind === "during"
	const text = during ? releaseNote(status) : releaseBlockReason(status)
	return (
		<span
			className={`pointer-events-none absolute bottom-0.5 left-0.5 rounded px-1 text-[9px] font-bold uppercase leading-tight ${
				during ? "bg-brand text-black" : "bg-highlight text-black"
			}`}
			title={text ?? undefined}
		>
			<span aria-hidden="true">{during ? "During" : status.kind === "unreleased" ? "Not out" : "Too late"}</span>
			<span className="sr-only">{text}</span>
		</span>
	)
}

/**
 * The heart on a favorite uma in the share picture; the rainbow frame around
 * it is FramedUma's. My team has only the frame (owner, 2026-10-30).
 * `className` places it.
 */
export function FavoriteHeart({ className = "" }: { className?: string }) {
	return (
		<span
			className={`pointer-events-none flex h-5 w-5 items-center justify-center rounded-full bg-gray-950/85 ${className}`}
			title="Your favorite uma"
		>
			<Heart className="h-3 w-3 fill-oshi text-oshi" aria-label="Your favorite uma" />
		</span>
	)
}
