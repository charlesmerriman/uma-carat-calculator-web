import type { CSSProperties } from "react"
import { Award, Handshake } from "lucide-react"
import type { RaceEvent } from "../../../types"
import type { AptitudeKey, CatalogueSupportCard, CatalogueUma, MemberStyle, PvpNote, PvpNoteColor, PvpTeamMember } from "../../../types/pvpTeam"
import type { TrainedUma } from "../../../types/trainedUma"
import { aptitudeKeysForEvent, aptitudeLetter } from "../../../utils/courseAptitude"
import { CARD_TYPE_COLORS, CARD_TYPE_LABELS } from "../../../utils/cardTypes"
import { formatDate } from "../../../utils/dateFormat"
import { STYLE_LABELS, styleColor } from "../../../utils/pvpGuide"
import { splitEventName } from "../../../utils/pvpEvent"
import { PVP_BORROW_SLOT, PVP_TEAM_SIZE, memberAt, standInWord } from "../../../utils/pvpTeams"
import { splitHighlights } from "../../../utils/remarkHighlight"
import { coursePairs } from "../../../utils/courseDetails"
import { STRAIGHT_STYLES, STYLE_ON_STRAIGHT, breakableName, splitUmaName, teamShape } from "../../../utils/teamPicture"
import { STAT_KEYS, STAT_LABELS } from "../../../utils/trainedUmas"
import { formatScore, gradeLabel } from "../../../utils/veteranGrade"
import { Avatar } from "../../account/Avatar"
import { FramedUma } from "../../FramedUma"
import { PictureFooter, PictureHeadline, PictureMark } from "../../share/PictureParts"
import { FavoriteHeart } from "../TeamGrid"
import { DebufferMark } from "../DebufferMark"
import type { PortraitLayers } from "../../../types/portraitLayers"

/**
 * A PvP team as a picture, made to be posted (notes/team-picture-plan.md; the
 * owner picked the lineup, mock notes/team-picture/mocks/07).
 *
 * The pull plan's poster (PlanPicture) is its sibling: the same 960px frame
 * drawn at 2x, the theme's own glow, the racecourse in the corner, a headline
 * that says whose it is and a row of headline tiles, which here are the race
 * (course, distance, surface, weather) rather than totals.
 *
 * Then it is its own thing: the three umas stand side by side like a sports
 * lineup, so the picture reads as a team before anyone reads a word. Above
 * them the team shape strip puts each face where her style runs, Runaway to
 * End, beside the count of each style, one to a line.
 * Each column has her portrait, her letters for THIS race, her veteran (only
 * when the player ticks the box) and her deck.
 *
 * The event's own art, when it has some, sits behind the top, heavily faded
 * and fading out to the south (`.share-picture-art`), and the theme's glow is
 * painted over it. The tiles and the strip go a little see-through so the
 * art reads behind them; the columns stay solid.
 *
 * No text is under 13px, card names and a veteran's stat names aside: a feed
 * shows the picture about 400px wide.
 *
 * Draws only; the caller picks the team, the options and the account's
 * veterans. Every colour is a theme token, drawn while mounted in the page.
 */
export function TeamPicture({ event, members, teamName, notes, umasById, cardsById, isFavorite, veterans, ownerName, ownerPicture, ownerPictureLayers = null, now }: {
	event: RaceEvent
	members: PvpTeamMember[]
	/** The name the player gave the team, or null for an unnamed one ("Team 1" on the bar). */
	teamName: string | null
	/** The team's notes, or [] to leave them off ("Show notes" unticked). */
	notes: PvpNote[]
	umasById: ReadonlyMap<number, CatalogueUma>
	cardsById: ReadonlyMap<number, CatalogueSupportCard>
	/** The player's favorites, framed in the rainbow. */
	isFavorite: (umaId: number) => boolean
	/** The account's veterans when "Show my veterans" is ticked, else null: no
	 *  veteran block, and every uma shows her base letters. */
	veterans: TrainedUma[] | null
	/** Shown only when the player ticks the box; null reads "My ... team". */
	ownerName: string | null
	/** The account's picture (its first favorite uma), under the same box. */
	ownerPicture: string | null
	/** The same picture's layered art (FramedUma `layers`). */
	ownerPictureLayers?: PortraitLayers | null
	now: Date
}) {
	const { kicker, title } = splitEventName(event)
	// A tile needs its headline; one still "TBD" is left off the picture.
	const tiles = coursePairs(event).filter((pair) => pair.value !== null)
	const art = event.image
	// See-through over the art, so it reads behind the tiles; solid without it.
	const fill = art ? "bg-[color-mix(in_srgb,var(--card-fill)_78%,transparent)]" : "bg-(--card-fill)"
	const dates = `${formatDate(event.start_date)} to ${formatDate(event.end_date)}`
	const positions = Array.from({ length: PVP_TEAM_SIZE }, (_, position) => position)

	return (
		<div className={`share-picture ${art ? "share-picture--art" : ""} relative w-[960px] overflow-hidden text-gray-100`}>
			{art && (
				<>
					<img src={art} alt="" className="share-picture-art" />
					<div className="share-picture-glow" />
				</>
			)}
			{/* A racecourse rail in the corner, in the theme's accent: decoration only. */}
			<div className="share-picture-track" />

			<header className="relative px-10 pt-9">
				<div className="flex items-start justify-between gap-8">
					<div className="flex min-w-0 items-center gap-4">
						{ownerPicture && <Avatar src={ownerPicture} layers={ownerPictureLayers} size="lg" oshi />}
						<div className="min-w-0">
							{kicker && <p className="text-[14.5px] font-bold tracking-[0.12em] text-brand uppercase">{kicker}</p>}
							<PictureHeadline under>
								{ownerName ? `${ownerName}'s ${title} Team` : `My ${title} Team`}
							</PictureHeadline>
							<p className="mt-2 text-[16.5px] text-gray-300">{teamName ? `${teamName} · ${dates}` : dates}</p>
						</div>
					</div>
					<PictureMark />
				</div>

				{tiles.length > 0 && (
					<div className="mt-6 flex gap-3">
						{tiles.map((tile) => (
							<div key={tile.label} className={`min-w-0 flex-1 rounded-xl border border-edge px-4 py-3 ${fill}`}>
								<p className="text-[13.5px] font-semibold tracking-wider text-gray-300 uppercase">{tile.label}</p>
								<p className="share-picture-fact font-display mt-1.5 truncate leading-none font-bold text-gray-50">{tile.value}</p>
								{tile.detail && <p className="mt-1.5 truncate text-[13.5px] text-gray-300">{tile.detail}</p>}
							</div>
						))}
					</div>
				)}
			</header>

			<ShapeStrip members={members} umasById={umasById} isFavorite={isFavorite} fill={fill} />

			{/* mt-8: the members' layered ears (a sixth of each ~252 px portrait, FramedUma)
			    rise past their columns' tops and would touch the shape strip at mt-4. */}
			<div className="relative mx-10 mt-8 grid grid-cols-3 grid-rows-[auto_auto_1fr] gap-x-4 gap-y-3">
				{positions.map((position) => {
					const member = memberAt(members, position)
					const uma = member ? umasById.get(member.uma) : undefined
					return member ? (
						<MemberColumn
							key={position}
							member={member}
							uma={uma}
							event={event}
							cardsById={cardsById}
							favorite={uma ? isFavorite(uma.id) : false}
							veteran={veterans?.find((candidate) => candidate.id === member.trained_uma) ?? null}
						/>
					) : (
						<OpenSpot key={position} />
					)
				})}
			</div>

			{notes.length > 0 && (
				<div className="relative mx-10 mt-5">
					<p className="text-[13.5px] font-semibold tracking-wider text-gray-300 uppercase">Notes</p>
					<div className="mt-2 grid grid-cols-3 gap-2.5">
						{notes.map((note, index) => (
							<p key={index} className={`rounded-[10px] border-l-[3px] px-3 py-2.5 text-[14.5px] leading-snug whitespace-pre-line text-gray-100 ${NOTE_COLORS[note.color]}`}>
								{splitHighlights(note.text).map((piece, at) =>
									piece.highlighted ? (
										<span key={at} className="font-bold text-highlight">
											{piece.text}
										</span>
									) : (
										piece.text
									)
								)}
							</p>
						))}
					</div>
				</div>
			)}

			<PictureFooter lead="Build your team at" now={now} />
		</div>
	)
}

/** TeamNotes' colours (literal strings, so Tailwind sees each one). */
const NOTE_COLORS: Record<PvpNoteColor, string> = {
	yellow: "bg-note-yellow border-note-yellow-edge",
	pink: "bg-note-pink border-note-pink-edge",
	blue: "bg-note-blue border-note-blue-edge",
	green: "bg-note-green border-note-green-edge",
}

/** A style's colour, as the variable `.style-ink` and the fills read. */
function styleVars(style: MemberStyle): CSSProperties {
	return { "--style-color": styleColor(style) } as CSSProperties
}

/**
 * One straight of the course with each uma's face where her style runs,
 * Runaway on the left to End on the right (STYLE_ON_STRAIGHT), and the team's
 * shape beside it. Two of one style stand side by side; the clamp keeps a face
 * inside the rails at either end. No goal post: it read the styles backwards
 * and looked tacky (the team, 2026-10-29).
 */
function ShapeStrip({ members, umasById, isFavorite, fill }: {
	members: PvpTeamMember[]
	umasById: ReadonlyMap<number, CatalogueUma>
	isFavorite: (umaId: number) => boolean
	fill: string
}) {
	if (members.length === 0) return null
	const placed = [...members].sort((a, b) => a.position - b.position)
	const used = new Set(placed.map((member) => member.style))
	return (
		<div className={`relative mx-10 mt-4 flex items-stretch gap-5 rounded-xl border border-edge py-3 pr-[18px] pl-4 ${fill}`}>
			{/* A minimum, not a width: Winning Live's display face is about 40% wider. */}
			<div className="flex min-w-[132px] shrink-0 flex-col justify-center">
				<p className="text-[13.5px] font-semibold tracking-wider text-gray-300 uppercase">Team shape</p>
				<p className="font-display mt-1.5 flex flex-col gap-1 text-[1.375rem] leading-none font-bold whitespace-nowrap text-gray-50">
					{teamShape(placed).map((line) => (
						<span key={line}>{line}</span>
					))}
				</p>
			</div>
			<div className="relative flex-1 self-center">
				<div className="relative mt-0.5 h-[62px] rounded-full border-2 border-brand/30 bg-brand/5">
					<div className="absolute inset-[7px] rounded-full border border-dashed border-brand/20" />
					{placed.map((member) => {
						const same = placed.filter((other) => other.style === member.style)
						const offset = (same.indexOf(member) - (same.length - 1) / 2) * 54
						const uma = umasById.get(member.uma)
						return (
							<div
								key={member.position}
								className="absolute top-1/2 z-[1] w-12 -translate-x-1/2 -translate-y-1/2"
								style={{ left: `clamp(32px, calc(${STYLE_ON_STRAIGHT[member.style]}% + ${offset}px), calc(100% - 32px))` }}
							>
								<FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} oshi={uma ? isFavorite(uma.id) : false} word={standInWord(uma)} className="w-full" />
							</div>
						)
					})}
				</div>
				<div className="relative mt-[5px] h-[18px] text-[13px] font-semibold tracking-wider whitespace-nowrap uppercase">
					{STRAIGHT_STYLES.map((style) => (
						<span
							key={style}
							className={`absolute -translate-x-1/2 ${used.has(style) ? "style-ink" : "text-gray-500"}`}
							style={{ ...styleVars(style), left: `${STYLE_ON_STRAIGHT[style]}%` }}
						>
							{STYLE_LABELS[style]}
						</span>
					))}
				</div>
			</div>
		</div>
	)
}

/** The tone TeamGrid gives a letter: S and A in the accent, D and below red. */
function letterTone(value: number | null | undefined): string {
	return value == null ? "text-gray-500" : value >= 7 ? "text-brand" : value <= 4 ? "text-highlight" : "text-gray-200"
}

/**
 * One uma's column. Its three rows are the lineup's own (a subgrid), so an
 * outfit that needs two lines moves the letters and the decks of all three
 * columns down together: portrait and name, outfit and style, the rest.
 */
function MemberColumn({ member, uma, event, cardsById, favorite, veteran }: {
	member: PvpTeamMember
	uma: CatalogueUma | undefined
	event: RaceEvent
	cardsById: ReadonlyMap<number, CatalogueSupportCard>
	favorite: boolean
	/** Her linked veteran, when the player shows veterans. */
	veteran: TrainedUma | null
}) {
	const { name, outfit } = splitUmaName(uma?.name ?? "Unknown uma")
	// Her veteran's letters once one is shown: inheritance may have fixed a D.
	// Letter by letter: a hand entry may leave one unknown (null), and then
	// the uma's own letter is the better answer than "?".
	const aptOf = (key: AptitudeKey) => veteran?.apt[key] ?? uma?.apt[key] ?? null
	const aptitudes = aptitudeKeysForEvent(event, member.style)
	const grade = veteran ? gradeLabel(veteran.rank_grade) : null
	const slots = [1, 2, 3, 4, 5, PVP_BORROW_SLOT].map((slot) => {
		const entry = member.cards.find((card) => card.slot === slot)
		return { slot, card: entry ? (cardsById.get(entry.support_card) ?? null) : null }
	})
	// "2 Speed, 1 Friend": the deck's types, in the order they first appear.
	const types = new Map<string, number>()
	for (const { card } of slots) if (card?.card_type) types.set(card.card_type, (types.get(card.card_type) ?? 0) + 1)

	return (
		<div className="row-span-3 grid grid-cols-1 grid-rows-subgrid rounded-2xl border border-edge bg-(--card-fill) p-3.5 shadow-(--card-shadow)">
			<div>
				<div className="relative">
					<FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} oshi={favorite} className="w-full" />
					{favorite && <FavoriteHeart className="absolute right-2 bottom-2" />}
				</div>
				{/* The name has the whole line: beside the style, "Matikanetannhauser" ran under it. */}
				<h3 className="share-picture-name font-display mt-3 -mb-1.5 leading-[1.1] font-semibold wrap-break-word text-gray-50">{name}</h3>
			</div>

			<div className="flex items-start justify-between gap-2">
				<p className="min-w-0 pt-1 text-[14.5px] leading-[1.35] text-gray-300">{outfit}</p>
				<span className="flex shrink-0 items-center gap-1.5">
					<span
						className="style-ink inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--style-color)_45%,transparent)] bg-[color-mix(in_srgb,var(--style-color)_12%,transparent)] py-1 pr-2.5 pl-2 text-[13.5px] leading-[1.35] font-bold tracking-wide uppercase"
						style={styleVars(member.style)}
					>
						<span className="h-[7px] w-[7px] rounded-full bg-(--style-color)" />
						{STYLE_LABELS[member.style]}
					</span>
					{member.is_debuffer && <DebufferMark size="lg" />}
				</span>
			</div>

			<div className="flex flex-col gap-3">
				{uma && !uma.placeholder && aptitudes.length > 0 && (
					<div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${aptitudes.length}, minmax(0, 1fr))` }}>
						{aptitudes.map((aptitude) => (
							<div key={aptitude.key} className="rounded-lg border border-edge bg-gray-950/35 pt-1.5 pb-[5px] text-center">
								<p className="text-[13px] font-semibold tracking-wider text-gray-300 uppercase">{aptitude.label}</p>
								<p className={`font-display mt-0.5 text-[22px] leading-none font-bold ${letterTone(aptOf(aptitude.key))}`}>
									{aptitudeLetter(aptOf(aptitude.key)) ?? "?"}
								</p>
							</div>
						))}
					</div>
				)}

				{veteran && (
					<div className="rounded-[10px] border border-edge bg-brand/[0.06] px-2.5 pt-2 pb-2.5">
						<div className="flex items-center justify-between gap-2">
							<p className="flex items-center gap-1.5 text-[13.5px] font-semibold tracking-wider text-gray-300 uppercase">
								<Award className="h-3.5 w-3.5" aria-hidden="true" />
								Veteran
							</p>
							{veteran.rank_score != null && (
								<p className="font-display text-[15px] font-bold text-gray-50 tabular-nums">
									{grade && <span className="mr-1 text-brand">{grade}</span>}
									{formatScore(veteran.rank_score)}
								</p>
							)}
						</div>
						<div className="mt-[7px] grid grid-cols-5 gap-[5px]">
							{STAT_KEYS.map((stat) => (
								<div key={stat} className="border-t-[3px] pt-1" style={{ borderColor: `var(--color-stat-${stat})` }}>
									<p className="text-[14.5px] leading-tight font-bold text-gray-50 tabular-nums">{veteran[stat].toLocaleString("en-US")}</p>
									<p className="text-[11px] text-gray-300">{STAT_LABELS[stat]}</p>
								</div>
							))}
						</div>
					</div>
				)}

				<div className="mt-auto">
					{types.size > 0 && (
						<p className="mb-[7px] flex flex-wrap gap-x-2 text-[13.5px] text-gray-300">
							{[...types].map(([type, count]) => (
								<span key={type} className="inline-flex items-center gap-1 whitespace-nowrap">
									<span className="h-[7px] w-[7px] rounded-full" style={{ background: CARD_TYPE_COLORS[type] ?? "var(--color-gray-400)" }} />
									{count} {CARD_TYPE_LABELS[type] ?? type}
								</span>
							))}
						</p>
					)}
					<div className="grid grid-cols-3 gap-2">
						{slots.map(({ slot, card }) => (
							<div key={slot} className="min-w-0">
								{/* Square corners: a support card's frame is drawn into its art. */}
								<div className={`relative aspect-[3/4] ${card ? "bg-gray-700" : "border border-dashed border-gray-600 bg-gray-800/40"}`}>
									{card?.image && <img src={card.image} alt="" className="h-full w-full object-cover" />}
									{slot === PVP_BORROW_SLOT && card && (
										<span className="absolute right-[3px] bottom-[3px] flex h-5 w-5 items-center justify-center rounded-full bg-brand text-black">
											<Handshake className="h-3 w-3" aria-label="Borrowed" />
										</span>
									)}
								</div>
								{/* Room for two lines whether or not she needs them, so the decks stay level. */}
								<p className="mt-1 min-h-[2.3em] text-center text-xs leading-[1.15] wrap-break-word text-gray-300">{card ? breakableName(card.name) : "–"}</p>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	)
}

/** A spot with no uma yet: the column stays, so the lineup keeps its three places. */
function OpenSpot() {
	return (
		<div className="relative row-span-3 flex min-h-[220px] items-center justify-center rounded-2xl border border-dashed border-gray-600 text-[16.5px] text-gray-300">
			Open spot
		</div>
	)
}
