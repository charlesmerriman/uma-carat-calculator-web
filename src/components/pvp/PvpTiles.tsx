/**
 * The small building blocks of a PvP guide: a tile for an uma or a support
 * card, a skill cell (and the editor's chip), and a one-line note that
 * understands ==highlights==.
 *
 * Hover detail (an uma's note, a skill's description) uses the same three
 * triggers as the Timeline's FeaturedTileArt: hover, keyboard focus, and a tap
 * on touch screens. Written fresh here rather than shared, so the Timeline's
 * tile stays untouched by guide work. The popup is drawn on <body>
 * (useHoverPopup), and nothing inside a tile with a detail opens a detail of
 * its own (InsideHoverContext). The popup itself lives in hoverPopup.tsx,
 * which the Encyclopedia's skill rows share.
 */

import { useContext, useId, type CSSProperties, type ReactNode } from "react"
import { Star } from "lucide-react"
import { plainNoteText, splitNoteText, type NotePiece } from "../../utils/remarkHighlight"
import { useSkillMentions, useUmaMentions } from "./skillMentionsContext"
import type { PvpSkillRef, PvpSupportCardRef, PvpUmaRef } from "../../types/pvpGuide"
import { GOLD_SKILL_RARITY, type UmaAptitude } from "../../utils/pvpGuide"
import { JpOnlyTag, SkillDetail } from "./SkillDetail"
import { SkillPageCard } from "../encyclopedia/SkillHover"
import { InsideHoverContext, useHoverPopup } from "./hoverPopup"
import { useSkillsPreview } from "../../hooks/useSkillsPreview"
import { FramedUma } from "../FramedUma"
import { FramedCard } from "../FramedCard"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useEncyclopediaHrefs, useEncyclopediaLookup } from "../../hooks/useEncyclopediaHrefs"
import { HoverCardContent } from "../hovercards/HoverCardContent"
import { CARD_LINK_TITLE, hoverCardProps } from "../../utils/hoverCards"
import { OpenPageLink } from "../EncyclopediaLinks"
import { Link } from "react-router-dom"
import { splitOutfit } from "../../utils/umaName"
import { DECK_STAT_LABELS, noteOnlyType, parseSlotNote, rarityLabel, type DeckStatType } from "../../utils/deckNotes"
import { clearCourseFocus, LIT_SLOT_COLOURS, setCourseFocus, toggleCoursePin, useCourseMapOnPage, usePinSlot, type CourseFocus } from "../../services/courseMapStore"
import CourseVerdict from "../course/CourseVerdict"
import { nameLang } from "../../utils/skillList"
import { STAT_ICON_PATHS } from "../../utils/statIcons"

/**
 * A skill name with its trailing mark (○ ◎ × ☆ ♡) held to the word before it
 * by a no-break space, so a wrapped name never leaves the mark alone on the
 * last line ("Corner Acceleration / ○").
 */
function keepMarkWithName(name: string): string {
	return name.replace(/ (?=[○◎×☆♡]$)/u, "\u00a0")
}

function NotePieces({ pieces, umaNames = false }: { pieces: NotePiece[]; umaNames?: boolean }) {
	return (
		<>
			{pieces.map((piece, index) =>
				piece.kind === "text" ? (
					<span key={index}>{piece.text}</span>
				) : piece.kind === "skill" ? (
					<SkillMention key={index} name={piece.name} scenarioLink={piece.scenarioLink} />
				) : piece.kind === "uma" ? (
					<UmaMention key={index} name={piece.name} named={umaNames} />
				) : (
					<mark key={index} className="bg-transparent font-semibold text-highlight">
						<NotePieces pieces={piece.pieces} umaNames={umaNames} />
					</mark>
				)
			)}
		</>
	)
}

/**
 * A `((Uma name))` mention inside text: her framed picture, sized to the text
 * around it (2.4em: about the style ranking's faces in a guide paragraph, as
 * the team asked, and smaller in an 11px deck note), opening her card like every
 * uma tile. Her name is its accessible name and its title. A name the guide's
 * map does not hold renders as plain text.
 *
 * `named` (the guide's changelog) writes the name after a smaller face, no
 * taller than a skill's pill leaves its line: a list of changes has to say who
 * at a glance. The name is then the text a screen reader reads, so the face is
 * decoration, and the whole of it opens her card.
 */
export function UmaMention({ name, named = false }: { name: string; named?: boolean }) {
	const uma = useUmaMentions()[name.toLowerCase()]
	const oshiIds = useOshiIds()
	if (!uma) return <>{name}</>
	if (named) {
		// The face stays on the line of the name's first word; the rest may wrap.
		const [first] = name.split(" ", 1)
		return (
			<span className="font-medium text-gray-100" {...hoverCardProps("uma", uma.id, { tap: true })}>
				<span className="whitespace-nowrap">
					{/* In a box of its own: the frame's stylesheet makes it a block. */}
					<span className="mr-1 inline-block w-[1.35em] align-middle">
						<FramedUma src={uma.portrait} layers={uma.portrait_layers} alt="" oshi={oshiIds.has(uma.id)} />
					</span>
					{first}
				</span>
				{name.slice(first.length)}
			</span>
		)
	}
	return (
		<span className="inline-block align-middle" role="img" aria-label={uma.name} {...hoverCardProps("uma", uma.id, { tap: true })}>
			<FramedUma src={uma.portrait} layers={uma.portrait_layers} alt="" title={uma.name} oshi={oshiIds.has(uma.id)} className="w-[2.4em]" />
		</span>
	)
}

/** A one-line note: `==words==` in red, `[[Skill name]]` as a skill, `((Uma))` as her picture (with her name beside it under `umaNames`), line breaks kept. */
export function InlineNote({ text, className = "", umaNames = false }: { text: string; className?: string; umaNames?: boolean }) {
	if (!text) return null
	return (
		<span className={`whitespace-pre-wrap ${className}`}>
			<NotePieces pieces={splitNoteText(text)} umaNames={umaNames} />
		</span>
	)
}

// The skills a note's pieces mention that the guide's map holds, each once,
// in the order the note names them. Walks into ==highlights==, which can hold
// a mention of their own.
function mentionedSkills(pieces: NotePiece[], mentions: Record<string, PvpSkillRef>, found = new Map<number, PvpSkillRef>()): PvpSkillRef[] {
	for (const piece of pieces) {
		if (piece.kind === "highlight") mentionedSkills(piece.pieces, mentions, found)
		else if (piece.kind === "skill") {
			const skill = mentions[piece.name.toLowerCase()]
			if (skill && !found.has(skill.id)) found.set(skill.id, skill)
		}
	}
	return [...found.values()]
}

/**
 * The skills a note mentions, listed at the bottom of the detail the note sits
 * in: icon, name, whose unique it is, the description. Inside a hover a
 * mention is a bare pill, so this is where the reader learns what it does (the
 * owner's pick, 2026-11-02: one box, never a popup on a popup). Under a rule,
 * each icon hanging; a skill's other versions (SkillDetail) take a bar down
 * the left instead, so the two lists read apart. `skip` leaves out the skill
 * the detail is already about, when a skill's note names itself.
 */
function MentionedSkills({ text, skip }: { text: string; skip?: number }) {
	const mentions = useSkillMentions()
	const skills = mentionedSkills(splitNoteText(text), mentions).filter((skill) => skill.id !== skip)
	if (skills.length === 0) return null
	return (
		<span className="mt-1 block border-t border-gray-700/70 pt-1 text-gray-300">
			{skills.map((skill) => (
				<span key={skill.id} className="mt-0.5 flex items-start gap-1">
					{skill.image ? (
						<img src={skill.image} alt="" className="mt-px h-3.5 w-3.5 shrink-0" loading="lazy" decoding="async" />
					) : (
						<span className="mt-px h-3.5 w-3.5 shrink-0 rounded-full bg-gray-700" aria-hidden="true" />
					)}
					<span>
						<span className="font-medium text-gray-100" lang={nameLang(skill.name)}>{skill.name}</span>
						{skill.unique_of && <span className="text-gray-400"> ({skill.unique_of})</span>}
						{skill.description && <span className="block text-gray-400">{skill.description}</span>}
					</span>
				</span>
			))}
			{/* UmaTL's text is credited wherever it shows (.claude/rules/backend-models.md). */}
			{skills.some((skill) => skill.uses_translation) && (
				<span className="mt-1 block text-[0.9em] text-gray-500">English text: UmaTL fan translation.</span>
			)}
		</span>
	)
}

/**
 * A `[[Skill name]]` mention inside text: the skill's icon and name, with its
 * description on hover, focus or tap. Inline (a span), so it sits in a
 * sentence. A name the guide's map does not hold renders as plain text.
 * Inside a tile or chip with a detail of its own it is the pill alone
 * (InsideHoverContext).
 *
 * Sized to the text it sits in, because it sits in very different lines: a
 * deck note is 11px at leading-tight (a 13.75px line) in a column about 120px
 * wide, a guide paragraph is 14px at leading-relaxed. `leading-none`, no
 * vertical padding and an icon of 1.1em keep the pill inside the shortest of
 * those lines; at a fixed 16px icon with padding it stood taller than a deck
 * note's line and crowded the card name above it. It may wrap (`max-w-full`,
 * no `nowrap`): a long name such as "Professor of Curvature" is wider than a
 * deck column, and unbreakable it ran into the next slot's note.
 *
 * `scenarioLink`: the guide wrote "& Scenario Link" after it (the parser
 * decides, utils/remarkHighlight.ts), so it gets a red ring to stand out
 * (the team, 2026-10-17). A ring, not a border colour: a gold skill's
 * .skill-gold border would win over a border utility.
 *
 * A unique's inherited copy, written [[Name (inherited)]], takes the violet
 * frame its chip has, so a sentence naming both versions shows which is which
 * (owner, 2026-11-20). Only the copy: a unique mention stays on the plain
 * surface, as every other mention does.
 *
 * `fullCard`: the popup is the Encyclopedia's whole card, fetched when it
 * opens, for everyone (a player's note, where the catalogue knows only the
 * name and the description). On a guide the card stays the guide's own, whose
 * details are early access (useSkillsPreview).
 */
export function SkillMention({ name, scenarioLink = false, fullCard = false }: { name: string; scenarioLink?: boolean; fullCard?: boolean }) {
	const skill = useSkillMentions()[name.toLowerCase()]
	const insideHover = useContext(InsideHoverContext)
	const detailId = useId()
	// For early access the card ends in a link to the skill's page, so it has
	// to be reachable with the pointer (hoverPopup.tsx, `interactive`).
	const preview = useSkillsPreview()
	const { referenceProps, popup } = useHoverPopup("bottom-start", {
		onOpenChange: (open) => skill && lightOnCourseMap(skill, open),
		interactive: (fullCard || preview) && skill?.game_id != null,
		onPress: () => skill && pinOnCourseMap(skill),
	})
	const canPin = useCourseMapOnPage()
	const pinMark = usePinMark(skill?.id)
	if (!skill) return <>{name}</>
	const surface = skillSurface(skill, `${skill.is_inherited ? "border-step-up-border/70" : "border-gray-600"} bg-gray-800 text-gray-100`)
	const ring = scenarioLink ? "ring-2 ring-highlight" : ""
	const pill = `inline-flex max-w-full items-center gap-1 rounded border pl-0.5 pr-1.5 align-middle text-[0.95em] font-medium leading-none ${surface} ${ring} ${pinMark.className}`
	const face = (
		<>
			{skill.image ? (
				<img src={skill.image} alt="" className="h-[1.1em] w-[1.1em] shrink-0" loading="lazy" decoding="async" />
			) : (
				<span className="h-[1.1em] w-[1.1em] shrink-0 rounded-full bg-gray-700" aria-hidden="true" />
			)}
			<span lang={nameLang(skill.name)}>{keepMarkWithName(skill.name)}</span>
		</>
	)
	// Not focusable either: there is nothing for focus to open.
	if (insideHover) return <span className={pill} style={pinMark.style}>{face}</span>
	return (
		<span
			{...referenceProps}
			role="group"
			aria-label={skill.name}
			aria-describedby={detailId}
			tabIndex={0}
			// The pill's own outline is the pin's mark, so `outline-none` only while unpinned.
			className={`${canPin ? "cursor-pointer" : ""} focus-visible:ring-2 focus-visible:ring-brand ${pinMark.className ? "" : "outline-none"} ${pill}`}
			style={pinMark.style}
		>
			{face}
			<span id={detailId} role="tooltip" className="sr-only">
				<SkillDetail skill={skill} full={fullCard} />
			</span>
			{popup(
				<>
					{fullCard ? <SkillPageCard gameId={skill.game_id ?? null} start={skill} link /> : <SkillDetail skill={skill} />}
					<CourseVerdict skillId={skill.id} />
				</>,
				"w-80",
			)}
		</span>
	)
}

/**
 * A skill's card lights it on the course map while it is open, and unlights
 * it on close unless something else lit another skill meanwhile
 * (notes/course-map-plan-2.md, section 8).
 */
function lightOnCourseMap(skill: PvpSkillRef, open: boolean) {
	if (open) setCourseFocus(courseFocusOf(skill))
	else clearCourseFocus(skill.id)
}

/** What the course map needs to draw a guide's skill and head its verdict card. */
function courseFocusOf(skill: PvpSkillRef): CourseFocus {
	// A unique, or its inherited copy, says whose it is on the verdict card, as
	// the Skills list does (the team, board "Two types of popup", 2026-11-19).
	const owner = skill.sources?.umas.find((row) => row.source === "unique" || row.source === "inherited")
	return {
		skillId: skill.id,
		name: skill.name,
		image: skill.image,
		...(owner && { owner: { name: owner.name, portrait: null, inherited: owner.source === "inherited", id: owner.id } }),
	}
}

/**
 * PINNING A SKILL (owner, 2026-11-28). Hovering a skill lights it on the
 * course map only while its card is open, and the card can sit over the very
 * map it lights. A CLICK on the skill keeps it lit with no card: move the
 * pointer away and it stays. Click it again to unpin. Two skills can be
 * pinned at once, each in its own colour on the map, which is how a reader
 * compares two; a third click takes the older pin's place (courseMapStore,
 * "PINS AND WHAT IS LIT").
 *
 * The only thing the page shows for a pin is `usePinMark`: an outline in the
 * pin's map colour on EVERY drawing of that skill (its chip, its cell, its
 * mentions, its face on an uma's tile), so the colour ties chip to map row.
 */
function pinOnCourseMap(skill: PvpSkillRef) {
	toggleCoursePin(courseFocusOf(skill))
}

/**
 * The pinned skill's mark, for the element that draws the skill's face.
 * An OUTLINE, just outside the face's edge: a wider border would move the
 * text, and a gold skill's own border wins over a border colour
 * (.skill-gold). Outside, so it shows against the page: the first slot's
 * colour is the theme's brand, pale gold on the default theme, which drawn
 * inside a gold skill's face could not be seen.
 */
function usePinMark(skillId: number | undefined): { className: string; style: CSSProperties | undefined } {
	const slot = usePinSlot(skillId)
	if (slot === -1) return { className: "", style: undefined }
	return { className: "outline-2", style: { outlineColor: LIT_SLOT_COLOURS[slot] } }
}

/**
 * An uma's tile lights her unique while its detail is open, with her as its
 * owner on the verdict card (course-map-plan-2.md, "Left for later", 1; the
 * owner's yes, 2026-11-04). Her ref carries the unique (the guide payload).
 */
function lightUniqueOnCourseMap(uma: PvpUmaRef, open: boolean) {
	if (!uma.unique) return
	if (open) {
		setCourseFocus({
			skillId: uma.unique.id,
			name: uma.unique.name,
			image: uma.unique.image,
			owner: { name: uma.name, portrait: uma.portrait ?? uma.image, inherited: false },
		})
	} else {
		clearCourseFocus(uma.unique.id)
	}
}

/**
 * Wraps a tile or chip whose extra detail shows on hover, focus or tap. With
 * no `detail` it renders the child plainly and is not focusable. With a
 * `card`, a click on the tile turns the popup into that card and keeps it open.
 */
function WithDetail({ label, detail, card, children, className = "", detailClassName = "w-64", onOpenChange, interactive = false, hover = true, onPress }: {
	label: string
	detail: ReactNode
	/**
	 * An uma's or a card's full card (components/hovercards) for early access,
	 * with the guide's words in its top slot. Hover shows `detail`, the same
	 * small note everyone gets; a CLICK on the tile draws this in the popup
	 * instead and pins it open (useHoverPopup `pin`; owner, 2026-11-18). It
	 * mounts only while pinned, so a guide full of tiles fetches nothing until
	 * one is clicked. The screen reader's copy is always `detail`.
	 */
	card?: ReactNode
	children: ReactNode
	className?: string
	/** The detail box's width; a card's art wants a narrower box than text. */
	detailClassName?: string
	/** Hears the detail open and close (a skill chip lights the course map). */
	onOpenChange?: (open: boolean) => void
	/** The detail holds a link (a skill card's "Open Encyclopedia"): let the pointer reach it. */
	interactive?: boolean
	/** False: resting the pointer on the tile opens nothing (useHoverPopup `hover`). */
	hover?: boolean
	/** A click on the tile, or Enter (useHoverPopup `onPress`): a skill pins itself on the course map. */
	onPress?: () => void
}) {
	const detailId = useId()
	const { referenceProps, popup, pinned } = useHoverPopup("bottom", { onOpenChange, interactive, pin: card !== undefined, hover, onPress })
	if (!detail) return <div className={`relative ${className}`}>{children}</div>
	return (
		<div
			{...referenceProps}
			role="group"
			aria-label={label}
			aria-describedby={detailId}
			tabIndex={0}
			className={`relative outline-none focus-visible:ring-2 focus-visible:ring-brand ${card !== undefined || onPress ? "cursor-pointer" : ""} ${className}`}
		>
			<InsideHoverContext.Provider value={true}>{children}</InsideHoverContext.Provider>
			{/* The screen reader's copy, always in the DOM; the popup
			    draws its own while open (useHoverPopup). */}
			<div id={detailId} role="tooltip" className="sr-only">
				<InsideHoverContext.Provider value={true}>{detail}</InsideHoverContext.Provider>
			</div>
			{popup(pinned && card !== undefined ? card : detail, detailClassName)}
		</div>
	)
}

function TileArt({ src, alt }: { src: string | null; alt: string }) {
	return src ? (
		<img src={src} alt={alt} loading="lazy" decoding="async" className="block aspect-square h-auto w-full object-contain" />
	) : (
		// No art uploaded yet: an empty square. The name is already printed
		// under the tile, so the box does not repeat it.
		<div className="aspect-square w-full bg-gray-700" aria-hidden="true" />
	)
}

// Gold, the recommended token: red is the site's warning colour, and a star
// rating is no warning (guide-visuals-plan.md, 2026-10-23).
export function Stars({ count }: { count: number }) {
	if (count <= 0) return null
	return (
		<span className="flex items-center justify-center gap-px text-recommended" aria-label={`${count} of 5 stars`}>
			{Array.from({ length: count }, (_, index) => (
				<Star key={index} className="h-3 w-3 fill-current" aria-hidden="true" />
			))}
		</span>
	)
}

// A weak letter in the warning colours: C amber, D and below red.
function aptitudeClass(value: number): string {
	if (value >= 7) return "text-gray-100"
	if (value === 6) return "text-gray-300"
	if (value === 5) return "text-staging"
	return "text-highlight"
}

/**
 * "Sprint A  Pace A", the letters bold and coloured by how good they are.
 * Each pair stays whole and the line wraps between pairs, never cuts: a tile
 * is about 90px inside on a phone and on the All tab, where "Medium A · Front
 * A", or a weak surface's third pair ("Turf E"), did not fit one line and lost
 * its last letter (2026-10-24). A gap, not a dot, between pairs, so a wrapped
 * line never starts with one. UmaTile keeps its neighbours level when this
 * wraps (the note slot is pinned to the bottom).
 */
function AptitudeLine({ aptitudes }: { aptitudes: UmaAptitude[] }) {
	const words = aptitudes.map((aptitude) => `${aptitude.label} ${aptitude.letter}`).join(", ")
	return (
		<div className="flex min-h-4 flex-wrap justify-center gap-x-2 text-[11px] leading-4 text-gray-400" title={words || undefined}>
			{aptitudes.map((aptitude) => (
				<span key={aptitude.label} className="whitespace-nowrap">
					{aptitude.label} <b className={`font-display font-semibold ${aptitudeClass(aptitude.value)}`}>{aptitude.letter}</b>
				</span>
			))}
		</div>
	)
}

// The first [[skill]] a note names, if any.
const FIRST_MENTION = /\[\[([^[\]\n]+)\]\]/

/**
 * A recommended uma, every tile the same size and shape (the team, 2026-10-23:
 * the tiles changed height with what each uma had). Fixed rows, top to bottom:
 * the framed portrait (a role tag, if any, on its corner), the stars if the
 * caller shows them, the name on up to two lines, the outfit on its own line
 * (left blank when there is none), the course's aptitude letters (one line,
 * two when they do not fit), then the note's slot: its first [[skill]] as a
 * small skill face, else the note's words on up to two lines, else nothing.
 * The whole note is on hover, focus or tap.
 *
 * The guide groups its tiles under a stars header, so it passes
 * `showStars={false}`; the editor and the New-cards list keep the stars on
 * the tile. The width is the caller's (`className`); the rows are fixed.
 */
export function UmaTile({ uma, stars, role, note, showStars = true, noteSlot = true, aptitudes = null, tier = false, className = "w-[7.5rem] shrink-0" }: {
	uma: PvpUmaRef
	stars: number
	role: string
	note: string
	showStars?: boolean
	/** False when no tile beside this one has a note: the row is left out on all of them. */
	noteSlot?: boolean
	/**
	 * This course's aptitude letters (guideUmaAptitudes). Null leaves the row
	 * out; an empty list keeps an empty row, so the tiles beside stay level.
	 */
	aptitudes?: UmaAptitude[] | null
	/**
	 * The guide's tier look (pvp.css, "Recommended umas"): a plain tile under
	 * its star plate, larger art, and a foot strip that names the skill the
	 * note picks or, with none, her unique. Elsewhere (the editor, new cards)
	 * the compact tile.
	 */
	tier?: boolean
	className?: string
}) {
	const oshiIds = useOshiIds()
	const mentions = useSkillMentions()
	// Her Encyclopedia page, for early access: "Open Encyclopedia" ends the popup,
	// as on a skill card, since the tile itself opens the popup.
	const page = useEncyclopediaHrefs().uma(uma.id)
	const { base, outfit } = splitOutfit(uma.name)
	const mentioned = FIRST_MENTION.exec(note)?.[1]
	const skill = mentioned ? mentions[mentioned.trim().toLowerCase()] : undefined
	// For early access a click turns the popup into her full card, with the
	// guide's note and her unique's verdict on top (the card names her unique itself).
	const known = useEncyclopediaLookup().uma(uma.id) !== null
	const words = note || uma.unique
		? (
			<>
				{note && <><InlineNote text={note} /><MentionedSkills text={note} /></>}
				{uma.unique && <CourseVerdict skillId={uma.unique.id} />}
			</>
		)
		: null
	return (
		<WithDetail
			label={uma.name}
			card={known ? <HoverCardContent kind="uma" id={uma.id} top={words} /> : undefined}
			// Her unique's verdict rides in the popup, with its zone bar, so the
			// answer is at the pointer when the map is scrolled away (owner,
			// 2026-11-04); with no note, the unique's name is the detail.
			detail={note || uma.unique || page
				? (
					<>
						{note && <><InlineNote text={note} /><MentionedSkills text={note} /></>}
						{uma.unique && <p className={`text-xs text-gray-300 ${note ? "mt-1.5" : ""}`}>Unique: {uma.unique.name}</p>}
						{uma.unique && <CourseVerdict skillId={uma.unique.id} />}
						{page && <OpenPageLink href={page} className={note || uma.unique ? "mt-1.5" : ""} />}
					</>
				)
				: null}
			className={className}
			onOpenChange={(open) => lightUniqueOnCourseMap(uma, open)}
			interactive={page !== null}
			// No hover popup when a click opens her card: the card has the
			// note and the unique's verdict on top, and opening it lights the
			// course map too (a tester, 2026-11-19: a tap works better with
			// the map). Focus still opens the small one for the keyboard.
			hover={!known}
		>
			{tier ? (
				<div className="pvp-utile">
					{role && <span className="pvp-utile__role">{role}</span>}
					<FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} alt={uma.name} oshi={oshiIds.has(uma.id)} className="pvp-utile__face" />
					<span className="pvp-utile__name" title={uma.name}><span>{base}</span></span>
					<span className="pvp-utile__outfit">{outfit ?? "\u00a0"}</span>
					{aptitudes && <AptitudeLine aptitudes={aptitudes} />}
					{noteSlot && (
						<span className="pvp-utile__foot">
							{skill ? (
								<>
									{skill.image && <img src={skill.image} alt="" loading="lazy" decoding="async" />}
									<span>{skill.name}</span>
								</>
							) : note ? (
								<span>{plainNoteText(note)}</span>
							) : uma.unique ? (
								<>
									{uma.unique.image && <img src={uma.unique.image} alt="" loading="lazy" decoding="async" />}
									<span>{uma.unique.name}</span>
								</>
							) : null}
						</span>
					)}
				</div>
			) : (
			// h-full: in a grid the tile fills its row, so when one tile's
			// letters wrap the others grow with it and every note slot, pinned
			// to the bottom (mt-auto), stays level.
			<div className="flex h-full flex-col gap-0.5 overflow-hidden rounded-lg border border-gray-600 bg-gray-700 p-1.5 text-center">
				{/* Her layered art's ears (FramedUma) land in this strip, inside the tile. */}
				{uma.portrait_layers && <div aria-hidden="true" className="-mb-0.5 aspect-[6/1] w-full shrink-0" />}
				<div className="relative">
					<FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} alt={uma.name} oshi={oshiIds.has(uma.id)} className="w-full" />
					{role && (
						<span className="absolute left-0.5 top-0.5 max-w-[calc(100%-0.25rem)] truncate rounded border border-gray-600 bg-gray-800/95 px-1.5 py-0.5 text-[10px] font-semibold text-brand">
							{role}
						</span>
					)}
				</div>
				{showStars && stars > 0 && (
					<div className="mt-0.5">
						<Stars count={stars} />
					</div>
				)}
				<div className="flex h-[1.875rem] items-center justify-center">
					<span className="line-clamp-2 text-xs font-semibold leading-[0.9375rem] text-gray-100" title={uma.name}>
						{base}
					</span>
				</div>
				<div className="h-[0.9375rem] truncate text-[11px] leading-[0.9375rem] text-gray-400">{outfit ?? "\u00a0"}</div>
				{aptitudes && <AptitudeLine aptitudes={aptitudes} />}
				{noteSlot && (
					<div className="mt-auto flex h-[2.125rem] items-center justify-center">
						{skill ? (
							<SkillFace skill={skill} size="small" />
						) : note ? (
							<span className="line-clamp-2 text-[11px] leading-tight text-gray-300">{plainNoteText(note)}</span>
						) : null}
					</div>
				)}
			</div>
			)}
		</WithDetail>
	)
}

/** The game's stat icons (public/0N_CM*.png), for the stats table and an "or any Wit card" line. */
const STAT_ICONS: Record<DeckStatType, { label: string; icon: string }> = {
	speed: { label: DECK_STAT_LABELS.speed, icon: STAT_ICON_PATHS.speed },
	stamina: { label: DECK_STAT_LABELS.stamina, icon: STAT_ICON_PATHS.stamina },
	power: { label: DECK_STAT_LABELS.power, icon: STAT_ICON_PATHS.power },
	guts: { label: DECK_STAT_LABELS.guts, icon: STAT_ICON_PATHS.guts },
	wit: { label: DECK_STAT_LABELS.wit, icon: STAT_ICON_PATHS.wit },
}

/**
 * The scenario link mark: a small gold "Link" tag in the top-left corner of
 * the card's art (owner's pick from the mock, placed where the team asked,
 * 2026-10-23), replacing the red ring on the skill (web #160). It names the
 * scenario on hover and to a screen reader, since the band that explains it
 * may not be on screen. The brand fill with black ink is the site's primary
 * pairing, which the light themes already remap.
 */
function LinkBadge({ scenarioName }: { scenarioName: string | null }) {
	const words = scenarioName ? `Linked to ${scenarioName}` : "Linked to the scenario"
	return (
		// role="img" so a screen reader reads the label rather than skipping a
		// labelled span.
		<span
			role="img"
			title={words}
			aria-label={words}
			className="absolute left-1 top-1 rounded bg-brand px-1 py-0.5 text-[9.5px] font-bold uppercase leading-none tracking-wide text-black shadow-md"
		>
			Link
		</span>
	)
}

/**
 * What a slot's note says, drawn (utils/deckNotes.ts): each skill as a small
 * same-size cell with its detail on hover, the fixed tags ("2SP", "Stats",
 * "Hints", "Initial Friendship") as pills, then any other words the guide
 * wrote. Nothing is red or bold (the team, 2026-10-23). "Scenario Link" is the
 * card's Link badge and "or any Wit" a line of its own, so neither shows here.
 */
export function SlotReasons({ note, faces = false }: {
	note: string
	/** Bare skill faces with no hover of their own, for inside another hover (a card's on the All tab). */
	faces?: boolean
}) {
	const mentions = useSkillMentions()
	const { skills, tags, rest } = parseSlotNote(note)
	if (skills.length === 0 && tags.length === 0 && !rest) return null
	return (
		<div className="flex w-full flex-col items-center gap-0.5">
			{skills.map((name, index) => {
				const skill = mentions[name.toLowerCase()]
				return skill ? (
					faces ? <SkillFace key={index} skill={skill} size="small" /> : <SkillCell key={index} skill={skill} note="" size="small" />
				) : (
					<div key={index} className="flex h-[2.125rem] w-full items-center justify-center rounded border border-gray-600 bg-gray-800 px-1 text-[11px] leading-tight text-gray-100">
						<span className="line-clamp-2">{name}</span>
					</div>
				)
			})}
			{tags.length > 0 && (
				<div className="flex flex-wrap justify-center gap-0.5">
					{tags.map((tag) => (
						<span key={tag} className="rounded-full bg-gray-700 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-gray-200">
							{tag}
						</span>
					))}
				</div>
			)}
			{rest && (
				<div className="text-center text-[11px] leading-tight text-gray-400">
					<InlineNote text={rest} />
				</div>
			)}
		</div>
	)
}

/** "or any [Wit icon] Wit card": any card of the type will do instead. */
export function AnyTypeLine({ type }: { type: DeckStatType }) {
	const { label, icon } = STAT_ICONS[type]
	return (
		// Inline, not flex, so in a narrow phone column it wraps as one sentence.
		<div className="text-center text-[11px] leading-tight text-gray-400">
			or any <img src={icon} alt="" className="inline-block h-3.5 w-3.5 align-[-0.2em]" /> {label} card
		</div>
	)
}

/**
 * A card's art as a link to its Encyclopedia page, for the tiles with no
 * popup of their own (SupportTile, SwapInCard). A mouse click opens the
 * card's card (`hover`), whose "Open Encyclopedia" goes on to the page; the
 * keyboard follows the link, and so does a tap unless `hover` was built with
 * `tap` (SupportTile's). The art's own alt (the card's name) names
 * the link. No href: the art alone.
 */
function PageArt({ href, hover, className, children }: {
	href: string | null
	/** The card's card (utils/hoverCards.ts hoverCardProps); like the link, early access only. */
	hover?: Record<string, string>
	className: string
	children: ReactNode
}) {
	if (!href) return <>{children}</>
	return (
		<Link
			to={href}
			{...hover}
			title={hover ? CARD_LINK_TITLE : "Open in the Encyclopedia"}
			className={`block transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${className}`}
		>
			{children}
		</Link>
	)
}

/**
 * A support card in a deck slot: art (with the Link badge when the note says
 * "Scenario Link"), name, then the note's reasons (SlotReasons). `scenarioName`
 * is the guide's scenario, for the badge's words. `limitBreak` is the least the
 * guide recommends, drawn as the game's diamonds on the card.
 */
export function SupportTile({ card, note, borrow = false, slot = false, scenarioName = null, limitBreak = null, pageLink = true }: {
	card: PvpSupportCardRef
	note: string
	borrow?: boolean
	/**
	 * Drawn as a guide deck's slot (the 2026-12-15 restyle, pvp.css "Example
	 * decks"): the card fills its section's width at its own 3:4, and the name
	 * is in the display face. The slot's section draws the borrow plate.
	 */
	slot?: boolean
	scenarioName?: string | null
	limitBreak?: number | null
	/**
	 * The art opens the card's Encyclopedia page (early access). False in the
	 * guide editor, where a stray click would leave the guide mid-edit.
	 */
	pageLink?: boolean
}) {
	const linked = parseSlotNote(note).scenarioLink
	const hrefs = useEncyclopediaHrefs()
	const page = pageLink ? hrefs.card(card.id) : null
	return (
		<div className="flex min-w-0 flex-col items-center gap-1">
			{/* The card is its own frame (FramedCard), so no box of ours round it:
			    only a slot with no art yet gets the grey square. The card (3:4) is
			    drawn full height in a square, centred (in a 3:4 box as a deck's
			    slot, so it fills the width), and the borrow tab wraps the card
			    itself, not the square, so it is as wide as the card. */}
			{card.image || card.image_borderless ? (
				<div className={`flex w-full justify-center ${slot ? "aspect-[3/4]" : "aspect-square"}`}>
					<BorrowTab borrow={borrow} className="h-full">
						<span className="relative block h-full">
							{/* `tap`: a phone's tap opens the card here too, as the All
							    tab's MiniCard does (the team, 2026-11-19). */}
							<PageArt href={page} hover={hoverCardProps("card", card.id, { tap: true })} className="h-full">
								<FramedCard card={card} limitBreaks={limitBreak} alt={card.name} className="h-full" />
							</PageArt>
							{linked && <LinkBadge scenarioName={scenarioName} />}
						</span>
					</BorrowTab>
				</div>
			) : (
				<BorrowTab borrow={borrow} className="w-full">
					<div className="relative overflow-hidden rounded-lg border border-gray-600 bg-gray-700">
						<TileArt src={null} alt={card.name} />
						{linked && <LinkBadge scenarioName={scenarioName} />}
					</div>
				</BorrowTab>
			)}
			{/* The name on up to two balanced lines, in a box two lines tall so
			    every card's reasons start level, like the uma tiles. One line
			    cut "Marvelous Sun…" on a phone (2026-10-24). The rarity rides
			    the last word (a no-break space), so it wraps with the name and
			    is never the part cut. */}
			<div
				className={`flex w-full items-center justify-center ${slot ? "pvp-slot__name h-9 font-display font-bold leading-[1.125rem]" : "h-8 text-xs font-medium leading-4"}`}
				title={card.name}
			>
				<span className="line-clamp-2 text-balance text-center text-gray-100">
					{card.name}
					{rarityLabel(card.rarity) && <span className="text-gray-400">{" "}{rarityLabel(card.rarity)}</span>}
				</span>
			</div>
			<SlotReasons note={note} />
		</div>
	)
}

/**
 * One card of a swap-in row (a deck the editor marks "Swap-ins", the guide's
 * Honorable Mentions): smaller art, the name, the reasons. No slot, no borrow.
 */
export function SwapInCard({ card, note, scenarioName, limitBreak = null }: {
	card: PvpSupportCardRef
	note: string
	scenarioName: string | null
	limitBreak?: number | null
}) {
	const linked = parseSlotNote(note).scenarioLink
	const page = useEncyclopediaHrefs().card(card.id)
	return (
		<div className="pvp-mention flex min-w-0 flex-col items-center gap-1 text-center">
			<span className="relative block w-[4.75rem]">
				{card.image || card.image_borderless ? (
					<PageArt href={page} hover={hoverCardProps("card", card.id)} className="w-full">
						<FramedCard card={card} limitBreaks={limitBreak} alt={card.name} className="w-full" />
					</PageArt>
				) : (
					<span className="block aspect-[3/4] w-full rounded-lg border border-gray-600 bg-gray-700" aria-hidden="true" />
				)}
				{linked && <LinkBadge scenarioName={scenarioName} />}
			</span>
			{/* Two lines' room for every name, balanced ("Sakura / Bakushin O",
			    never "Sakura Bakushin / O"), so the reasons in a row start level. */}
			<span className="flex h-7 w-full min-w-0 items-center justify-center">
				<span className="line-clamp-2 text-balance font-display text-xs font-bold leading-tight text-gray-100" title={card.name}>
					{card.name}
				</span>
			</span>
			<SlotReasons note={note} />
		</div>
	)
}

/**
 * A slot's alternative, under its main card: "or <name>" and its note. The
 * name shows the card's art on hover, focus or tap, so a reader can tell which
 * version of the card is meant (the team, 2026-10-22: until cards get a page of
 * their own). A note-only alternative is just the note.
 *
 * The name sits on its own line and the note below it, each a block, so the
 * line can't ride up into the main card's note (the team's phone showed it drawn
 * over a two-line skill mention above it).
 */
export function AlternateCard({ card, note }: { card: PvpSupportCardRef | null; note: string }) {
	const page = useEncyclopediaHrefs().card(card?.id)
	const known = useEncyclopediaLookup().card(card?.id) !== null
	return (
		<div className="text-center text-[11px] leading-tight text-gray-400">
			{card && (
				<div>
					or{" "}
					<WithDetail
						label={card.name}
						detail={
							<>
								<FramedCard card={card} className="mx-auto w-3/4" />
								<span className="mt-1 block text-center font-medium text-gray-100">{card.name}</span>
								{page && <span className="mt-1 block text-center"><OpenPageLink href={page} /></span>}
							</>
						}
						card={known && card ? <HoverCardContent kind="card" id={card.id} /> : undefined}
						className="inline-block max-w-full cursor-pointer align-baseline"
						detailClassName="w-36"
						interactive={page !== null}
					>
						<span className="text-gray-200 underline decoration-gray-500 decoration-dotted underline-offset-2">{card.name}</span>
					</WithDetail>
					{rarityLabel(card.rarity) && <span className="text-gray-300"> {rarityLabel(card.rarity)}</span>}
				</div>
			)}
			{note && <SlotReasons note={note} />}
		</div>
	)
}

/** A slot with no card, only advice ("Any Wit"). Drawn plain: nothing on a card is red. */
export function NoteOnlyTile({ note, borrow = false }: { note: string; borrow?: boolean }) {
	return (
		<BorrowTab borrow={borrow}>
			<div className="flex aspect-square w-full items-center justify-center rounded-lg border border-dashed border-gray-600 bg-gray-800 p-1 text-center text-xs text-gray-300">
				<InlineNote text={note.replace(/==/g, "")} />
			</div>
		</BorrowTab>
	)
}

/**
 * The All tab's small pieces (owner, 2026-10-24: the All tab is a quick
 * preview of every style, `guide-visuals-plan-2.md`). Each is the picture
 * alone at the line's cell width; everything else a full tile prints (the
 * name, outfit, stars, role, notes) moves into its hover, focus or tap.
 */

/** An uma as her framed face, everything else in the hover. */
export function FaceTile({ uma, stars, role, note }: { uma: PvpUmaRef; stars: number; role: string; note: string }) {
	const oshiIds = useOshiIds()
	const page = useEncyclopediaHrefs().uma(uma.id)
	const { base, outfit } = splitOutfit(uma.name)
	const detail = (
		<div className="flex flex-col gap-1">
			<div>
				<div className="font-semibold text-gray-100">{base}</div>
				{outfit && <div className="text-gray-400">{outfit}</div>}
			</div>
			{stars > 0 && (
				<div className="w-fit">
					<Stars count={stars} />
				</div>
			)}
			{role && <div className="font-semibold text-brand">{role}</div>}
			{note && <InlineNote text={note} />}
			{note && <MentionedSkills text={note} />}
			<OpenPageLink href={page} />
		</div>
	)
	const known = useEncyclopediaLookup().uma(uma.id) !== null
	const words = stars > 0 || role || note
		? (
			<div className="flex flex-col gap-1">
				{stars > 0 && <div className="w-fit"><Stars count={stars} /></div>}
				{role && <div className="font-semibold text-brand">{role}</div>}
				{note && <InlineNote text={note} />}
				{note && <MentionedSkills text={note} />}
			</div>
		)
		: null
	return (
		<WithDetail
			label={uma.name}
			detail={detail}
			card={known ? <HoverCardContent kind="uma" id={uma.id} top={words} /> : undefined}
			className="w-full"
			detailClassName="w-48"
			interactive={page !== null}
		>
			<FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} alt={uma.name} oshi={oshiIds.has(uma.id)} className="w-full" />
		</WithDetail>
	)
}

/**
 * A deck's card as its art alone: the Link badge and the borrow tab stay,
 * since they say something about the card itself; its name, rarity and the
 * slot's reasons (and any "or" the slot offers, `extra`) move to the hover.
 */
export function MiniCard({ card, note, borrow = false, scenarioName, extra = null, limitBreak = null }: {
	card: PvpSupportCardRef
	note: string
	borrow?: boolean
	scenarioName: string | null
	extra?: ReactNode
	limitBreak?: number | null
}) {
	const linked = parseSlotNote(note).scenarioLink
	const page = useEncyclopediaHrefs().card(card.id)
	const rarity = rarityLabel(card.rarity)
	const detail = (
		<div className="flex flex-col items-center gap-1 text-center">
			<div className="font-semibold text-gray-100">
				{card.name}
				{rarity && <span className="font-normal text-gray-400">{"\u00a0"}{rarity}</span>}
			</div>
			<SlotReasons note={note} faces />
			{extra}
			<OpenPageLink href={page} />
		</div>
	)
	const known = useEncyclopediaLookup().card(card.id) !== null
	const reasons = note || extra
		? (
			<div className="flex flex-col items-start gap-1">
				<SlotReasons note={note} faces />
				{extra}
			</div>
		)
		: null
	return (
		<WithDetail
			label={card.name}
			detail={detail}
			card={known ? <HoverCardContent kind="card" id={card.id} top={reasons} /> : undefined}
			className="w-full"
			detailClassName="w-44"
			interactive={page !== null}
		>
			<BorrowTab borrow={borrow}>
				<span className="relative block">
					{card.image || card.image_borderless ? (
						<FramedCard card={card} limitBreaks={limitBreak} alt={card.name} className="w-full" />
					) : (
						<span className="block aspect-[3/4] w-full rounded-md border border-gray-600 bg-gray-700" aria-hidden="true" />
					)}
					{linked && <LinkBadge scenarioName={scenarioName} />}
				</span>
			</BorrowTab>
		</WithDetail>
	)
}

/**
 * A slot with no card, at a card's size: the stat icon for "Any Wit", else
 * the note's first words; the whole note in the hover. No note: an empty
 * dashed slot.
 */
export function MiniNoteSlot({ note, borrow = false }: { note: string; borrow?: boolean }) {
	const anyType = noteOnlyType(note)
	const box = (
		<BorrowTab borrow={borrow}>
			<span className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-md border border-dashed border-gray-600 bg-gray-800 p-0.5 text-center text-[10px] leading-tight text-gray-300">
				{anyType ? (
					<img src={STAT_ICONS[anyType].icon} alt={`Any ${STAT_ICONS[anyType].label}`} className="h-5 w-5" />
				) : (
					<span className="line-clamp-4 break-words">{plainNoteText(note)}</span>
				)}
			</span>
		</BorrowTab>
	)
	if (!note) return <span aria-hidden="true">{box}</span>
	return (
		<WithDetail label={plainNoteText(note)} detail={<><InlineNote text={note.replace(/==/g, "")} /><MentionedSkills text={note} /></>} className="w-full" detailClassName="w-40">
			{box}
		</WithDetail>
	)
}


/**
 * The borrowed card's marker: a grey tab behind the card, peeking out above
 * its top edge, like the game's "Friend" tag (the team,
 * 2026-10-16). The card's own bottom edge stays free for the limit-break
 * diamonds.
 *
 * The part behind the card is a share of its height (12%), not a fixed
 * depth: FramedCard's corners grow with the card (about 6% of its height), so
 * a depth that covered them on a small card would leave a gap on a big one
 * (the canvas's version 5, owner 2026-11-02).
 *
 * The tab can't live inside the tile: the art box clips its overflow, and the
 * note tile's own background would paint over a tab put behind it. So it wraps
 * the tile from outside. `isolate` opens a stacking context, which keeps the
 * tab's -z-10 behind the tile but in front of the page and panel underneath.
 * Grey tokens, not the brand gold, so it stays neutral on every theme.
 */
function BorrowTab({ borrow, className = "", children }: { borrow: boolean; className?: string; children: ReactNode }) {
	if (!borrow) return <>{children}</>
	return (
		<div className={`relative isolate ${className}`}>
			{/* As wide as the card (owner, 2026-10-23), showing 14px above it.
			    The rest (down to 12% of the card) runs behind the card, deeper
			    than its rounded corners, so the grey fills in behind those
			    corners and no square tab corner shows where the two meet. */}
			<span className="absolute inset-x-0 -top-3.5 bottom-[88%] -z-10 rounded-t-lg bg-gray-600 pt-px text-center text-[10px] font-bold uppercase leading-3 tracking-wide text-gray-200">
				Borrow
			</span>
			{children}
		</div>
	)
}

// The game's skill rarities: 1 white, 2 gold, 3 to 6 the unique kinds. A gold
// skill is drawn the way the game draws it, on the gold gradient (.skill-gold
// in App.css). The rest take theme tokens, not stock palette classes, so the
// frame reads on light themes too: the step-up violet for uniques, and for a
// unique's inherited copy, which the game stores as a white (rarity 1) but a
// player reads as the unique it came from.
/** An evolved skill is drawn on the pink (.skill-evolved), whatever its rarity
 * says; otherwise `fallback`, the chip's or mention's own surface. */
function skillSurface(skill: { is_evolved: boolean }, fallback: string): string {
	return skill.is_evolved ? "skill-evolved" : fallback
}

/** Whether the skill sits on one of the game's own fills, the gold or the pink.
 *  They bring their own dark text on every theme, so the grey text classes step
 *  aside there (light grey on the pink couldn't be read, 2026-12-24). */
function hasOwnInk(skill: Pick<PvpSkillRef, "rarity" | "is_evolved">): boolean {
	return skill.is_evolved || skill.rarity === GOLD_SKILL_RARITY
}

function skillSurfaceClass(skill: Pick<PvpSkillRef, "rarity" | "is_inherited">): string {
	if (skill.rarity === GOLD_SKILL_RARITY) return "skill-gold"
	if (skill.rarity >= 3 || skill.is_inherited) return "border-step-up-border/70 bg-gray-800"
	return "border-gray-600 bg-gray-800"
}

/**
 * One skill at one size (the team, 2026-10-23, after Hakuraku's skill list): the
 * icon and the name, the name on up to two lines, or one line and a small
 * caption under it (the unique's owner, else the guide's note as plain words).
 * Every skill in a guide's lists is this cell, so a grid of them lines up
 * whatever the names' lengths. The gold, unique and evolved surfaces stay
 * (web #158).
 *
 * `SkillCell` is the cell with its hover detail; `SkillFace` is the face
 * alone, for inside something that already has a hover of its own (an uma
 * tile), where two popups would fight.
 */
export function SkillFace({ skill, sub = "", size = "regular" }: { skill: PvpSkillRef; sub?: string; size?: "regular" | "small" }) {
	const preview = useSkillsPreview()
	const ownInk = hasOwnInk(skill)
	const small = size === "small"
	const pinMark = usePinMark(skill.id)
	return (
		<div
			className={`flex w-full min-w-0 items-center border text-left leading-tight ${skillSurface(skill, skillSurfaceClass(skill))} ${
				small ? "h-[2.125rem] gap-1 rounded py-0.5 pl-0.5 pr-1 text-[11px]" : "h-10 gap-2 rounded-md pl-1 pr-2 text-[13px]"
			} ${pinMark.className}`}
			style={pinMark.style}
		>
			{skill.image ? (
				<img src={skill.image} alt="" className={`shrink-0 ${small ? "h-4 w-4" : "h-6 w-6"}`} loading="lazy" decoding="async" />
			) : (
				<span className={`shrink-0 rounded-full bg-gray-700 ${small ? "h-4 w-4" : "h-6 w-6"}`} aria-hidden="true" />
			)}
			{/* hyphens-auto (the page is lang="en"): a long word breaks as
			    "Concen-tration", never "Concentratio / n". */}
			{/* The name takes two lines when it needs them, and the caption
			    shows only while there is room under it: a column that wraps,
			    in a box the cell's height, so a caption that no longer fits
			    moves to a second column, outside the box, and is clipped. No
			    measuring, and no width rule: "Shooting Star of Dioskouroi" cut
			    to "Shooting Star of…" in a 13rem cell under the old 11rem one,
			    while a short name in a narrow cell lost its owner (2026-10-24).
			    The caption stays in the hover detail and for a screen reader. */}
			<span className="flex min-w-0 flex-1 flex-col flex-wrap content-start justify-center self-stretch overflow-hidden">
				<span className={`line-clamp-2 w-full hyphens-auto break-words ${ownInk ? "font-medium" : "text-gray-100"}`} lang={nameLang(skill.name)}>
					{keepMarkWithName(skill.name)}
				</span>
				{sub && <span className={`w-full truncate text-[11px] ${ownInk ? "opacity-80" : "text-gray-400"}`}>{sub}</span>}
			</span>
			{preview && skill.availability === "jp" && <JpOnlyTag className="shrink-0 text-[10px]" />}
		</div>
	)
}

export function SkillCell({ skill, note, size = "regular" }: { skill: PvpSkillRef; note: string; size?: "regular" | "small" }) {
	// A click pins it, where there is a map to pin it on ("PINNING A SKILL" above).
	const canPin = useCourseMapOnPage()
	const detail = (
		<>
			<SkillDetail skill={skill} note={note ? <InlineNote text={note} /> : undefined} />
			<MentionedSkills text={note} skip={skill.id} />
			<CourseVerdict skillId={skill.id} />
		</>
	)
	// A small cell (under a deck card) has no room for a caption.
	const sub = size === "small" ? "" : skill.unique_of ? `(${skill.unique_of})` : note ? plainNoteText(note) : ""
	// Its detail lights the skill on the course map while open, as the
	// editor's chip always did (the team, board "Allow user to pin track view",
	// 2026-11-24: "only works on edit tab"). With the map stuck to the top, a
	// skill read far down the guide shows where it fires.
	return (
		<WithDetail
			label={skill.name}
			detail={detail}
			className="w-full min-w-0"
			detailClassName="w-80"
			onOpenChange={(open) => lightOnCourseMap(skill, open)}
			onPress={canPin ? () => pinOnCourseMap(skill) : undefined}
			// Every reader's card takes the mouse, not just early access's (which
			// holds "Open Encyclopedia"): a tall card is capped under the stuck
			// course map and scrolls, and a card the mouse passes through can't be
			// scrolled (owner, 2026-12-16).
			interactive
		>
			<SkillFace skill={skill} sub={sub} size={size} />
		</WithDetail>
	)
}

/** A recommended skill: icon, name, whose unique it is, the full detail on hover. */
export function SkillChip({ skill, note }: { skill: PvpSkillRef; note: string }) {
	const preview = useSkillsPreview()
	const detail = (
		<>
			<SkillDetail skill={skill} note={note ? <InlineNote text={note} /> : undefined} />
			<MentionedSkills text={note} skip={skill.id} />
			<CourseVerdict skillId={skill.id} />
		</>
	)
	const ownInk = hasOwnInk(skill)
	const canPin = useCourseMapOnPage()
	const pinMark = usePinMark(skill.id)
	return (
		<WithDetail
			label={skill.name}
			detail={detail}
			detailClassName="w-80"
			onOpenChange={(open) => lightOnCourseMap(skill, open)}
			onPress={canPin ? () => pinOnCourseMap(skill) : undefined}
			// Every reader's card takes the mouse, not just early access's (which
			// holds "Open Encyclopedia"): a tall card is capped under the stuck
			// course map and scrolls, and a card the mouse passes through can't be
			// scrolled (owner, 2026-12-16).
			interactive
		>
			{/* rounded-lg, not a capsule: the square icon's corners stuck out
			    through a capsule's round ends. The skills panel's rows and the
			    mention pill are rounded rectangles too. */}
			<div className={`flex max-w-full items-center gap-1.5 rounded-lg border py-0.5 pl-0.5 pr-2.5 ${skillSurface(skill, skillSurfaceClass(skill))} ${pinMark.className}`} style={pinMark.style}>
				{skill.image ? (
					<img src={skill.image} alt="" className="h-6 w-6 shrink-0" loading="lazy" decoding="async" />
				) : (
					<span className="h-6 w-6 shrink-0 rounded-full bg-gray-700" aria-hidden="true" />
				)}
				<span className={`truncate text-sm ${ownInk ? "font-medium" : "text-gray-100"}`}>
					<span lang={nameLang(skill.name)}>{keepMarkWithName(skill.name)}</span>
					{skill.unique_of && <span className={ownInk ? "opacity-80" : "text-gray-400"}> ({skill.unique_of})</span>}
				</span>
				{/* No ◎ badge for "has a gold version": the game prints ○/◎ in the
				    name itself, so a badge in the same glyph read as a version that
				    doesn't exist. The hover detail lists the other versions. */}
				{preview && skill.availability === "jp" && <JpOnlyTag className="shrink-0 text-[10px]" />}
				{note && <InlineNote text={note} className={`hidden truncate text-xs sm:inline ${ownInk ? "opacity-80" : "text-gray-400"}`} />}
			</div>
		</WithDetail>
	)
}
