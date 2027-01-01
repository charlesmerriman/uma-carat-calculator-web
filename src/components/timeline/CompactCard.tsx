import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { ChevronDown, Trophy, type LucideIcon } from "lucide-react"
import PredictedBadge from "../PredictedBadge"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"
import { MarkFlag } from "../legend-races/MarkFlag"
import type { AdminTargetProps } from "../../hooks/useAdminTarget"
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { FOCUS_SCROLL_MARGIN } from "../../hooks/useFocusScroll"
import { useLegendRaceMarks } from "../../hooks/useLegendRaceMarks"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useAdminTimelineEvents } from "../../services/adminTimelineEvents"
import { cardFrameArt } from "../../utils/cardFrame"
import { formatDate } from "../../utils/dateFormat"
import { SMALL_PICTURE_WIDTH, smallCopy } from "../../utils/smallArt"
import { cardHref, umaHref } from "../../utils/encyclopediaRoutes"
import { CARD_LINK_TITLE, hoverCardProps } from "../../utils/hoverCards"
import { storyEventLabel, storyEventName, storyEventUmas } from "../../utils/storyEvents"
import type { LegendRaceEvent, StoryEvent } from "../../types"
import type { PortraitLayers } from "../../types/portraitLayers"
import type { JpDated } from "../../services/jpDatesSlot"
import { JpDates } from "./JpDates"
import { TimelineCountdown } from "./TimelineCard"
import {
	TIMELINE_FOCUS_HIGHLIGHT,
	getCountdownLabel,
	getCountdownState,
	type TimelineFocusProps,
} from "./timelineShared"

/**
 * THE COMPACT VIEW'S ROW, and the parts its four kinds share
 * (CompactBannerCard, CompactEventCards).
 *
 * A row says what a reader scanning the calendar needs and nothing else: a
 * small picture, the dates, who is on it, what is free, and the Stage button.
 * Its two banners sit in a tinted box each, in the site's colours for the two
 * kinds, so a glance down the list tells umas from support cards.
 * Everything it leaves out is behind its arrow, which swaps the row for the
 * full card in place (Timeline.tsx holds which rows are open; the way back is
 * CollapseRow, the same arrow at the same place on screen). So a row never needs a "more" of its own
 * for any one thing it hides.
 *
 * PILLS ARE FOR WHAT STANDS OUT. Nearly every upcoming row is estimated and
 * days away, so those two are plain words here; a window that is open or
 * closing keeps its pill, and so do free pulls.
 *
 * Every size is in timeline.css, section 4 ("The compact view"): the columns
 * are fixed tracks, so the pictures, the dates, the faces and the buttons each
 * keep one edge down the whole list.
 */
export function CompactCard({
	focusRef,
	isFocused = false,
	panelClassName = "",
	adminTarget,
	children,
	foot,
}: TimelineFocusProps & {
	panelClassName?: string
	adminTarget?: AdminTargetProps
	/** One CompactLine per banner or event. */
	children: ReactNode
	/** The shelf under the lines: the events running with a banner, and what else there is to say about it. */
	foot?: ReactNode
}) {
	return (
		<div ref={focusRef} className={`tl-anchor tl-mini-anchor w-full tl-gutter ${FOCUS_SCROLL_MARGIN}`}>
			<div
				{...adminTarget}
				className={`tl-card tl-mini card-panel ${panelClassName} ${isFocused ? TIMELINE_FOCUS_HIGHLIGHT : ""}`}
			>
				{children}
				{foot && <div className="tl-mini-foot">{foot}</div>}
			</div>
		</div>
	)
}

/** One line of a row: picture, dates, what it holds, and (on the first line) the arrow. */
export function CompactLine({ art, when, onOpen, name, adminTarget, children }: {
	art: ReactNode
	when: ReactNode
	/** Opens the full card. Absent on a row's second line: one arrow opens the whole card. */
	onOpen?: () => void
	/** Who or what the card is about, for the arrow's label. */
	name: string
	adminTarget?: AdminTargetProps
	children: ReactNode
}) {
	return (
		<div {...adminTarget} className="tl-mini-line">
			{art}
			{when}
			<div className="tl-mini-body">{children}</div>
			{onOpen && (
				<button
					type="button"
					data-row-toggle=""
					aria-expanded={false}
					aria-label={`Show more: ${name}`}
					title="Show more"
					onClick={onOpen}
					className="tl-mini-toggle rounded-md text-brand transition hover:bg-gray-700"
				>
					<ChevronDown aria-hidden="true" className="h-5 w-5" />
				</button>
			)}
		</div>
	)
}

/**
 * The row's small picture, set into the card's left edge, or its kind's icon in
 * the same box while there is no art.
 *
 * A banner's art is 16:9 like its box and fills it, trimmed at the sides when a
 * wrapped line makes the box taller. `whole` is for a picture of another shape
 * (a scenario's cut-out), which is shown entire on the box's own fill.
 */
export function CompactArt({ src, small, icon: Icon, whole = false }: {
	src: string | null | undefined
	/** Its small copy (utils/smallArt), for the pictures that have one. */
	small?: string | null
	icon: LucideIcon
	whole?: boolean
}) {
	if (!src) {
		return (
			<span aria-hidden="true" className="tl-mini-art bg-gray-700 text-gray-400">
				<Icon className="h-5 w-5" />
			</span>
		)
	}
	// Decoration here: the names beside it say what it shows.
	return (
		<img
			// 140px at the widest (--tl-mini-art-w), and a little over where a wrapped line makes the box taller.
			{...smallCopy(small, src, SMALL_PICTURE_WIDTH, 160)}
			src={src}
			alt=""
			loading="lazy"
			decoding="async"
			data-whole={whole || undefined}
			className="tl-mini-art bg-gray-700"
		/>
	)
}

/** The dates over how far off they are. The times of day are the full card's. */
export function CompactWhen({ tags, start, end = null, isPredicted, today, jpRows }: {
	/** What the window belongs to (a campaign, a Golden Week), over its dates. */
	tags?: ReactNode
	start: string
	/** Null for a scenario, which only opens: then there is no countdown either. */
	end?: string | null
	isPredicted: boolean
	/** Absent where the full card has no countdown (a scenario or a campaign). */
	today?: Date
	/** The records these dates are of, where the API sends their JP dates too: Admin mode can show those. */
	jpRows?: readonly JpDated[]
}) {
	const state = end && today ? getCountdownState(start, end, today) : null
	const label = end && today ? getCountdownLabel(start, end, today) : ""
	return (
		<div className="tl-mini-when">
			{tags && <div className="tl-mini-tags">{tags}</div>}
			<p className="text-[13px] leading-snug font-semibold text-gray-100">
				{formatDate(start)}
				{end && ` to ${formatDate(end)}`}
			</p>
			{jpRows && <JpDates place="line" rows={jpRows} />}
			<div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-snug text-gray-300 empty:hidden">
				{end && today && (state === "open" || state === "closing")
					? <TimelineCountdown size="xs" start={start} end={end} today={today} />
					: label && <span>{label}</span>}
				{isPredicted && <PredictedBadge plain />}
			</div>
		</div>
	)
}

/** What a small framed picture needs: a banner's uma or card, a free reward, a race's uma. */
export type MiniArt = {
	id: number
	name: string
	image: string | null
	portrait?: string | null
	portrait_layers?: PortraitLayers | null
	portrait_layers_small?: PortraitLayers | null
	image_borderless?: string | null
	card_type?: string | null
	rarity?: number | null
}

/**
 * One uma or support card at the row's size (or the strip's, `small`), in the
 * site's frames like everywhere else. A click opens her card, as a full card's
 * tile does; `tap` lets a tap do the same.
 */
export function MiniTile({ kind, item, href, small = false, tap = false }: {
	kind: "uma" | "card"
	item: MiniArt
	/** Its Encyclopedia page; null draws plain art that still opens the card. */
	href: string | null
	small?: boolean
	tap?: boolean
}) {
	const oshiIds = useOshiIds()
	const hover = hoverCardProps(kind, item.id, { tap })
	const shape = { className: "tl-mini-tile", "data-kind": kind, "data-size": small ? "small" : undefined }
	const alt = href ? "" : item.name
	const plain = href ? undefined : hover
	const art = kind === "uma" ? (
		<FramedUma
			src={item.portrait ?? item.image}
			layers={item.portrait_layers} small={item.portrait_layers_small} sizes={54}
			oshi={oshiIds.has(item.id)}
			alt={alt}
			className="w-full"
			hover={plain}
		/>
	) : (
		<FramedCard card={cardFrameArt(item)} alt={alt} className="w-full" hover={plain} />
	)
	if (href === null) return <span {...shape} title={item.name}>{art}</span>
	return (
		<Link
			to={href}
			aria-label={item.name}
			title={CARD_LINK_TITLE}
			{...hover}
			{...shape}
			className="tl-mini-tile rounded-md outline-none focus-visible:outline-2 focus-visible:outline-brand"
		>
			{art}
		</Link>
	)
}

/**
 * A name beside its face. An outfit in brackets is part of the name, one step
 * quieter, so the character is what the eye lands on.
 */
export function MiniName({ name }: { name: string }) {
	const outfit = /^(.+) (\([^()]+\))$/.exec(name)
	return (
		<span className="tl-mini-name font-semibold text-gray-100">
			{outfit ? (
				<>
					{outfit[1]} <span className="inline-block text-xs font-normal text-gray-300">{outfit[2]}</span>
				</>
			) : name}
		</span>
	)
}

/** An event's free cards and umas, at the strip's size. */
export function StoryEventMinis({ event }: { event: StoryEvent }) {
	return (
		<>
			{event.cards.map((card) => (
				<MiniTile key={`card-${card.id}`} small tap kind="card" item={card} href={card.game_id ? cardHref(card.game_id) : null} />
			))}
			{storyEventUmas(event).map((uma) => (
				<MiniTile key={`uma-${uma.id}`} small tap kind="uma" item={uma} href={umaHref(uma.game_id)} />
			))}
		</>
	)
}

/** Admin view only: an event the players don't see, said on its compact form too. */
function HiddenPill() {
	return (
		<span data-size="xs" className="tl-pill border-admin font-semibold whitespace-nowrap text-admin">
			Hidden from players
		</span>
	)
}

/** An event running with a banner, in the strip under its line: picture, name, what it gives away. */
export function StoryEventMini({ event }: { event: StoryEvent }) {
	const adminTarget = useAdminTarget("storyevent", event.id)
	const admin = useAdminTimelineEvents()
	const name = storyEventName(event)
	const label = storyEventLabel(event)
	return (
		<span {...adminTarget} className="tl-mini-event">
			{event.image && <img src={event.image} alt="" loading="lazy" decoding="async" className="tl-mini-event-art" />}
			<span className="min-w-0">
				{name !== label && <span className="sr-only">{label}: </span>}
				{name}
			</span>
			<StoryEventMinis event={event} />
			{admin?.hidden.some((hidden) => hidden.id === event.id) && <HiddenPill />}
		</span>
	)
}

/** A limited-time Legend Race event in the same strip: its name and the umas to beat. */
export function LegendRaceEventMini({ event }: { event: LegendRaceEvent }) {
	const adminTarget = useAdminTarget("storyevent", event.id)
	const { marked } = useLegendRaceMarks()
	return (
		<span {...adminTarget} className="tl-mini-event">
			<Trophy aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-legend-race" />
			<span className="min-w-0">{event.name || "Legend Race Event"}</span>
			<LegendRaceMinis event={event} />
			<MarkFlag count={event.races.filter((race) => marked.has(race.uma_id)).length} size="xs" />
			{event.on_timeline === false && <HiddenPill />}
		</span>
	)
}

export function LegendRaceMinis({ event }: { event: LegendRaceEvent }) {
	return event.races.map((race) => (
		<MiniTile
			key={race.id}
			small
			tap
			kind="uma"
			// `image` is the race's own picture, never her portrait.
			item={{ id: race.uma_id, name: race.name, image: null, portrait: race.portrait, portrait_layers: race.portrait_layers, portrait_layers_small: race.portrait_layers_small }}
			href={race.game_id === null ? null : umaHref(race.game_id)}
		/>
	))
}
