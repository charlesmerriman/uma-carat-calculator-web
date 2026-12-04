/**
 * The ways into an uma or a card's Encyclopedia page. Where the tile itself
 * can be the link (a Timeline tile, a Legend Races face, a ranking row that
 * doesn't open), the tile is a plain <Link>, and EncyclopediaArt below is
 * that link for a tile with nothing else to do. The two small ones after it
 * are for places where the tile can't be the link. The hrefs come from
 * useEncyclopediaHrefs (or the payload's game_id); a null href draws nothing.
 */

import { useContext, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, BookOpen } from "lucide-react"
import { InsidePopupContext } from "./pvp/hoverPopup"
import { cardHref, umaHref } from "../utils/encyclopediaRoutes"
import { CARD_LINK_TITLE, hoverCardProps, type HoverCardKind } from "../utils/hoverCards"

/**
 * An uma's or a card's art as the link to its page, for art that has no job
 * of its own (a Pull Plan Library row's pictures). It behaves as every
 * Timeline tile does: on a computer a click opens the site's shared card
 * (hoverCardProps), whose "Open Encyclopedia" goes on to the page; a tap on a
 * phone and the keyboard follow the link straight there.
 *
 * With no page to open (no game id yet) the art stays plain, inside a span
 * that still opens the card, so the layout is the same either way.
 *
 * The art inside keeps its `alt` (the name): that is the link's accessible
 * name, and the plain span's too. `className` sizes the box; the art sizes
 * itself inside it.
 */
export function EncyclopediaArt({ kind, id, gameId, name, className = "", children }: {
	kind: HoverCardKind
	/** The site's row id (Uma.id or SupportCard.id), which the card opens by. */
	id: number
	/** The game's id, which keys the page. Null or absent: no page yet. */
	gameId: number | null | undefined
	name: string
	className?: string
	children: ReactNode
}) {
	const card = hoverCardProps(kind, id)
	if (gameId == null) {
		return (
			<span {...card} title={name} className={className}>
				{children}
			</span>
		)
	}
	return (
		<Link
			to={kind === "uma" ? umaHref(gameId) : cardHref(gameId)}
			{...card}
			title={CARD_LINK_TITLE}
			className={`${className} rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`}
		>
			{children}
		</Link>
	)
}

/**
 * A book button over a tile's corner, for tiles that are already a
 * button (pick, add, edit). It must be the tile's SIBLING inside a `relative`
 * box, never its child: a link inside a button is invalid HTML and the click
 * would do both. The caller places it with `className` (`absolute left-1 bottom-1`).
 *
 * With `hover` (utils/hoverCards.ts hoverCardProps) a mouse click opens the
 * uma's or card's card instead, and the card's "Open Encyclopedia" goes on to
 * the page; a tap or the keyboard still follows the link.
 *
 * A rounded square, its corner the card frame's type icon's (rx 31 on its
 * 151px square in src/assets/card-overlays, 20.5%), so it sits on a card like
 * the icon in the opposite corner (Daptrius, 2026-11-25; it was a circle).
 */
export function EncyclopediaIconLink({ href, name, className = "", hover }: {
	href: string | null
	name: string
	className?: string
	hover?: Record<string, string>
}) {
	if (!href) return null
	return (
		<Link
			to={href}
			{...hover}
			aria-label={`Open ${name} in the Encyclopedia`}
			title={hover ? CARD_LINK_TITLE : "Open in the Encyclopedia"}
			className={`flex h-6 w-6 items-center justify-center rounded-[20.5%] border border-gray-600 bg-gray-900/90 text-gray-300 transition hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-brand ${className}`}
		>
			<BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
		</Link>
	)
}

/**
 * A name in a list or chip that links to the page when there is one, else
 * the same bold text it always was (Rankings' search results, Players' picks,
 * Your team). Each sits in a row that carries the card's attributes
 * (hoverCardProps), so a mouse click on it opens the card.
 */
export function EncyclopediaName({ href, name, className }: { href: string | null; name: string; className: string }) {
	return href ? (
		<Link to={href} title={CARD_LINK_TITLE} className={`${className} transition-colors hover:text-brand hover:underline`}>
			{name}
		</Link>
	) : (
		<b className={className}>{name}</b>
	)
}

/**
 * "Open Encyclopedia", the line a skill card ends with (SkillDetail), for an uma
 * or card's hover card and a ranking row's breakdown. Inside a drawn popup it
 * takes clicks but leaves the Tab order: the popup is aria-hidden and the
 * screen reader's copy has the same link (hoverPopup.tsx).
 */
export function OpenPageLink({ href, className = "" }: { href: string | null; className?: string }) {
	const inPopup = useContext(InsidePopupContext)
	if (!href) return null
	return (
		<Link
			to={href}
			tabIndex={inPopup ? -1 : undefined}
			className={`inline-flex items-center gap-1 text-xs font-semibold text-brand transition hover:opacity-80 ${className}`}
		>
			Open Encyclopedia
			<ArrowRight className="h-3 w-3" aria-hidden="true" />
		</Link>
	)
}
