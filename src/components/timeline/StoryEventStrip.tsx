import { useAdminTarget } from "../../hooks/useAdminTarget"
import { useAdminTimelineEvents, type AdminTimelineEvents } from "../../services/adminTimelineEvents"
import { useId, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowUpRight, ChevronDown } from "lucide-react"
import type { StoryEvent, StoryEventCard, StoryEventUma } from "../../types"
import PredictedBadge from "../PredictedBadge"
import { FramedUma } from "../FramedUma"
import { useHoverPopup } from "../pvp/hoverPopup"
import { useOshiIds } from "../../hooks/useOshiIds"
import { cardHref, umaHref } from "../../utils/encyclopediaRoutes"
import { hoverCardProps, type HoverCardKind } from "../../utils/hoverCards"
import { HoverCardContent } from "../hovercards/HoverCardContent"
import {
	FREE_CARD_COPIES,
	rarityLabel,
	starLabel,
	storyEventLabel,
	storyEventLine,
	storyEventName,
	storyEventRewards,
	storyEventUmas,
} from "../../utils/storyEvents"
import { FramedCard } from "../FramedCard"
import { cardFrameArt } from "../../utils/cardFrame"
import { useToggleRoom } from "./rowCollapseContext"

/**
 * The rows that sit flush BENEATH a banner's Timeline card: each free card
 * event running with that banner (a story event, a main story chapter, an
 * anniversary's missions, a special event), its picture, what it pays, and the
 * free cards and umas it gives. notes/story-events-plan.md, -plan-2.md, and
 * the mocks in notes/story-events/mocks/ and notes/story-events/plan-2/mocks/.
 *
 * The mirror of AnniversaryEventStrip, which sits flush ABOVE: outside the
 * card's panel, so nothing here can change the size of the banner art or the
 * feature panels. The caller squares the panel's bottom corners to match.
 *
 * Display only. The rewards are the event's own, for reading; the planner's
 * income comes from the API's ledger, so nothing here is counted twice.
 */
export function StoryEventStrip({ events, lead, withoutBanner = false }: {
	events: StoryEvent[]
	/** Rows drawn first in the same strip: the banner's "Also on rate-up" row (RateUpRow). */
	lead?: ReactNode
	/** No card above it (EventStripCard): all four corners, and each event gives its own days. */
	withoutBanner?: boolean
}) {
	// Under a banner it is nowhere near the card's top corner.
	const toggleRoom = useToggleRoom("events")
	return (
		<div
			{...(withoutBanner ? toggleRoom : {})}
			className={`flex flex-col divide-y divide-gray-700/70 border border-edge bg-gray-800 shadow-(--card-shadow) ${
				withoutBanner ? "rounded-xl" : "rounded-b-xl border-t-0"
			}`}
		>
			{lead}
			{events.map((event) => (
				<StoryEventRow key={event.id} event={event} withoutBanner={withoutBanner} />
			))}
		</div>
	)
}

function StoryEventRow({ event, withoutBanner }: { event: StoryEvent; withoutBanner: boolean }) {
	const name = storyEventName(event)
	const label = storyEventLabel(event)
	const line = storyEventLine(event, withoutBanner)
	const rewards = storyEventRewards(event)
	const umas = storyEventUmas(event)
	const oshiIds = useOshiIds()
	const adminTarget = useAdminTarget("storyevent", event.id)
	const admin = useAdminTimelineEvents()
	const [open, setOpen] = useState(false)
	const detailsId = useId()
	const hasTiles = event.cards.length + umas.length > 0
	// On a phone the rewards and the free cards wait behind a "Rewards" toggle,
	// so a row is its picture, tag and name (the owner's pick, 2026-12-14,
	// from the team board's "Events Mobile Layout"; the canvas is
	// https://claude.ai/artifact/MRPP3U58rA4nLgBET3UsfL). From md they always
	// show and the toggle is gone.
	const foldable = rewards.length > 0 || hasTiles
	const folded = foldable && !open ? "max-md:hidden" : ""
	return (
		<section
			{...adminTarget}
			aria-label={`${label}: ${name}`}
			// A phone lays the row out as a grid: the picture is a thumbnail in
			// the first column, the words stack in the second (the column below
			// goes `contents` on a phone, so each line is a grid item), and the
			// rewards and the free cards span both. From md it is the flex row it
			// always was: only max-md: classes (and md: ones that put a phone
			// value back) change here, so nothing moves from md up.
			className={`${
				event.image ? "max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)] max-md:gap-x-3" : "max-md:flow-root"
			} p-3 sm:px-4 md:flex md:flex-row md:items-center md:gap-5`}
		>
			{/* Every kind's picture in the one slot, at one size: the art is 2:1
			    for all of them (the team, 2026-11-20). None, no box. */}
			{event.image && (
				<img
					src={event.image}
					alt=""
					loading="lazy"
					decoding="async"
					className="h-14 w-28 max-w-full shrink-0 object-contain max-md:row-span-4 md:h-24 md:w-auto"
				/>
			)}
			<div className="min-w-0 flex-1 max-md:contents">
				<div className="flex flex-wrap items-center gap-2">
					<span data-size="xs" className="tl-pill border-brand/50 font-semibold uppercase tracking-wide text-brand">
						{label}
					</span>
					{event.is_predicted && <PredictedBadge />}
					{admin && (
						<AdminEventControls admin={admin} id={event.id} shown={!admin.hidden.some((hidden) => hidden.id === event.id)} />
					)}
				</div>
				<h4 className="mt-1 text-base leading-snug font-semibold text-balance text-gray-100 md:text-lg">{name}</h4>
				{/* No claim date: players read it as the event's start (a tester,
				    2026-11-18). The row sits under its banner, which carries the dates. */}
				{line && <p className="mt-0.5 text-sm text-gray-400">{line}</p>}
				{foldable && (
					<button
						type="button"
						aria-expanded={open}
						aria-controls={detailsId}
						onClick={() => setOpen((was) => !was)}
						className="mt-1.5 inline-flex items-center gap-1 justify-self-start text-sm font-semibold text-brand md:hidden"
					>
						Rewards
						<ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
					</button>
				)}
				{/* Under the thumbnail, the full width of the row. */}
				<EventRewards rewards={rewards} id={detailsId} className={`max-md:col-span-2 ${folded}`} />
			</div>
			{hasTiles && (
				<div
					className={`flex shrink-0 flex-col gap-2.5 max-md:col-span-2 max-md:mt-3 sm:flex-row sm:flex-wrap md:flex-nowrap ${folded}`}
				>
					{event.cards.map((card) => (
						<FreeCardTile key={`card-${card.id}`} card={card} eventName={name} />
					))}
					{umas.map((uma) => (
						<FreeUmaTile key={`uma-${uma.id}`} uma={uma} eventName={name} oshi={oshiIds.has(uma.id)} />
					))}
				</div>
			)}
		</section>
	)
}

/**
 * "Event rewards" and what the event pays, a chip each (storyEventRewards
 * words them). Shared by every row of the strip that pays something: a story
 * event's row and each race of a Legend Race event (LegendRaceEventRow).
 * Nothing when it pays nothing.
 */
export function EventRewards({ rewards, id, className = "" }: {
	rewards: string[]
	/** The story row's "Rewards" toggle names it (aria-controls). */
	id?: string
	className?: string
}) {
	if (rewards.length === 0) return null
	return (
		<div id={id} className={`mt-2 flex flex-wrap items-center gap-1.5 ${className}`}>
			<span className="mr-0.5 text-xs font-semibold text-gray-400">Event rewards</span>
			{rewards.map((reward) => (
				<span
					key={reward}
					data-size="xs"
					className="tl-pill border-gray-600 bg-gray-700 px-2.5 text-[13px] font-semibold whitespace-nowrap text-gray-100"
				>
					{reward}
				</span>
			))}
		</div>
	)
}

/** One free support card, in the game's frame (FramedCard), as on a banner's Timeline tiles (frontend-ui.md, "Card frames"). */
function FreeCardTile({ card, eventName }: { card: StoryEventCard; eventName: string }) {
	const rarity = rarityLabel(card.rarity)
	const freeFrom = `${rarity} support card. Free from ${eventName}, ${FREE_CARD_COPIES} copies.`
	return (
		<FreeRewardTile
			kind="card"
			id={card.id}
			href={card.game_id ? cardHref(card.game_id) : null}
			art={
				card.image || card.image_borderless ? (
					<FramedCard card={cardFrameArt(card)} className="w-16" />
				) : (
					<div aria-hidden="true" className="aspect-[3/4] w-16 shrink-0 rounded-md bg-gray-700" />
				)
			}
			name={card.name}
			title={card.title}
			purpose={card.purpose}
			mustGet={card.must_get}
			tag={`${rarity}, free, ${FREE_CARD_COPIES} copies${card.note && `. ${card.note}`}`}
			freeFrom={freeFrom}
			popupLine={`Free from ${eventName}, ${FREE_CARD_COPIES} copies.`}
		/>
	)
}

/**
 * One free uma outfit (a main story chapter's): FramedUma from her `portrait`,
 * as every uma on the site (frontend-ui.md, "Every uma ... is FramedUma"),
 * rainbow for the viewer's favorites. An outfit is one character, so no copies.
 */
function FreeUmaTile({ uma, eventName, oshi }: { uma: StoryEventUma; eventName: string; oshi: boolean }) {
	const stars = starLabel(uma.rarity)
	return (
		<FreeRewardTile
			kind="uma"
			id={uma.id}
			href={umaHref(uma.game_id)}
			art={
				// The frame's ears need room above: the tile's padding gives it.
				<FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} oshi={oshi} className="w-16 shrink-0" />
			}
			name={uma.name}
			title={uma.title}
			purpose={uma.purpose}
			mustGet={uma.must_get}
			tag={`${stars} uma, free${uma.note && `. ${uma.note}`}`}
			freeFrom={`${stars} uma. Free from ${eventName}.`}
			popupLine={`Free from ${eventName}.`}
		/>
	)
}

/**
 * The tile both rewards share: compact, art on the left. A reward with a page
 * gets more than the tile (for everyone, since the Encyclopedia opened on
 * 2026-11-18):
 *
 *   - on a computer, a click opens the site's shared hover card (hoverCardProps,
 *     drawn by HoverCardLayer, the same card every other tile opens), whose
 *     "Open Encyclopedia" goes to the page; from the keyboard the link goes
 *     straight there;
 *   - on a touch screen, which that layer ignores, a tap opens the SAME card
 *     (HoverCardContent) in this row's own popup, its "Open Encyclopedia" inside,
 *     and never navigates (owner, 2026-11-17: the Timeline's cards get the
 *     same hover cards, and on a phone a tap opens it). A banner tile does the
 *     opposite (a tap follows its link), which is why the click is held back
 *     only for a touch.
 *
 * The row's popup is `tapOnly` (its hover and focus are off), so a mouse or a
 * keyboard never opens it beside the shared card. The layer takes a mouse's
 * click before React sees it, so `onClick` below only ever runs for a tap or
 * the keyboard.
 */
function FreeRewardTile({ kind, id, href, art, name, title, purpose, mustGet, tag, freeFrom, popupLine }: {
	kind: HoverCardKind
	/** The row id the hover card looks up. */
	id: number
	/** Its Encyclopedia page; null draws a plain tile (a placeholder card). */
	href: string | null
	art: ReactNode
	name: string
	title: string
	purpose: string
	mustGet: boolean
	/** The tile's small line: "SSR, free, 5 copies", "3★ uma, free". */
	tag: string
	/** The screen reader's and the fallback popup's sentence. */
	freeFrom: string
	/** The line on top of the shared hover card in the tap popup. */
	popupLine: string
}) {
	const detailId = useId()
	const { referenceProps, popup } = useHoverPopup("top", { interactive: true, tapOnly: true, fit: true })
	// A ref, not a variable: the tap's pointerup opens the popup, and that
	// re-render lands before the click, which must still see "touch".
	const lastPointer = useRef("")
	const blurb = purpose.trim()

	const face = (
		<>
			{art}
			<div className="flex min-w-0 flex-col items-start gap-0.5">
				{mustGet && (
					<span data-size="xs" className="tl-pill border-brand/55 bg-brand/10 py-px text-xs font-bold text-brand">
						Must get
					</span>
				)}
				<span className="text-[15px] leading-tight font-semibold text-gray-100">{name}</span>
				{title && <span className="text-xs leading-snug text-gray-400">{title}</span>}
				<span className="text-xs leading-snug text-gray-400">{tag}</span>
			</div>
		</>
	)
	const tileClass =
		"flex min-w-0 items-center gap-2.5 rounded-lg border border-gray-600 bg-gray-700 p-2 pr-3 text-left md:max-w-[19rem]"

	if (href === null) {
		return <div className={tileClass}>{face}</div>
	}

	// `tapOnly`: the popup's hover and focus are off, so these are its tap
	// toggle and dismissal only. Ours call through to its handlers.
	const ownProps = referenceProps as typeof referenceProps & {
		onPointerDown?: (event: PointerEvent<HTMLElement>) => void
		onClick?: (event: MouseEvent<HTMLElement>) => void
	}
	const tapProps = {
		...referenceProps,
		onPointerDown(event: PointerEvent<HTMLElement>) {
			lastPointer.current = event.pointerType
			ownProps.onPointerDown?.(event)
		},
		onClick(event: MouseEvent<HTMLElement>) {
			// A tap opens the details (the pointerup); it must not also follow
			// the link underneath.
			if (lastPointer.current === "touch") event.preventDefault()
			ownProps.onClick?.(event)
		},
	}
	const interactiveClass = `${tileClass} transition hover:border-brand/60 focus-visible:outline-2 focus-visible:outline-brand`

	// Drawn only while the catalogue doesn't know the reward yet; otherwise the
	// tap opens the site's own card (below).
	const fallback = (
		<div className="flex flex-col gap-1.5 text-[13px]">
			<div>
				<div className="text-sm font-semibold text-gray-100">{name}</div>
				{title && <div className="text-gray-400">{title}</div>}
			</div>
			{blurb && <p className="text-gray-200">{blurb}</p>}
			<p className="text-gray-300">{freeFrom}</p>
			<Link
				to={href}
				className="mt-0.5 flex items-center justify-between border-t border-gray-700 pt-1.5 font-semibold text-brand underline-offset-2 hover:underline"
			>
				Open Encyclopedia
				<ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
			</Link>
		</div>
	)

	return (
		<>
			<Link
				to={href}
				aria-describedby={detailId}
				className={interactiveClass}
				{...hoverCardProps(kind, id)}
				{...tapProps}
			>
				{face}
			</Link>
			{/* The screen reader's copy: always present, since the drawn popup is aria-hidden. */}
			<span id={detailId} role="tooltip" className="sr-only">
				{[title, blurb, freeFrom].filter(Boolean).join(" ")}
			</span>
			{/* The same card a computer's hover opens (HoverCardContent, what
			    HoverCardLayer draws), with this event's line on top. */}
			{popup(
				<HoverCardContent
					kind={kind}
					id={id}
					top={<p className="mb-1 text-[13px] text-gray-300">{popupLine}</p>}
					fallback={fallback}
				/>,
				"w-80"
			)}
		</>
	)
}

/**
 * Admin view only (`admin` is null for a player): whether players see this
 * event, its switch, and "start a new event from this one". The admin's own
 * controls (`data-admin-chrome`), so a click on them is theirs and a click
 * anywhere else on the row still opens the editor card. Nothing is dimmed: the
 * chip and the switch say it (notes/carat-data-sheet-plan.md, PR 8). `shown`
 * is the caller's: a story event is shown unless it is in Admin view's hidden
 * list, a Legend Race event by its own `on_timeline` (its payload sends all).
 */
export function AdminEventControls({ admin, id, shown }: { admin: AdminTimelineEvents; id: number; shown: boolean }) {
	const [busy, setBusy] = useState(false)
	const flip = async () => {
		setBusy(true)
		try {
			await admin.setShown(id, !shown)
		} finally {
			setBusy(false)
		}
	}
	return (
		<span data-admin-chrome="" className="ml-auto flex items-center gap-3 text-xs font-semibold">
			{!shown && (
				<span className="rounded-full border border-admin px-2 py-px whitespace-nowrap text-admin">
					Hidden from players
				</span>
			)}
			<button
				type="button"
				onClick={() => admin.startFrom(id)}
				className="whitespace-nowrap text-gray-300 transition hover:text-admin"
			>
				New from this
			</button>
			<button
				type="button"
				role="switch"
				aria-checked={shown}
				disabled={busy}
				onClick={() => void flip()}
				className="flex items-center gap-2 whitespace-nowrap text-gray-200 disabled:opacity-60"
			>
				Show on Timeline
				<span aria-hidden="true" className={`relative h-5 w-9 rounded-full transition ${shown ? "bg-admin" : "bg-gray-600"}`}>
					<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${shown ? "translate-x-4" : "translate-x-0.5"}`} />
				</span>
			</button>
		</span>
	)
}
