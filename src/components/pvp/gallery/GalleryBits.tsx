/**
 * The small pieces the gallery's feed, post panel and comments share: who
 * posted (picture, name, tier and creator chips), a comment's title, the upvote, the Save
 * button, an uma's picture and style, and a read-only team.
 */

import { useState, type CSSProperties, type ReactNode } from "react"
import { ArrowBigDown, ArrowBigUp, Bookmark, Copy, Files, Heart, Video } from "lucide-react"
import { toast } from "sonner"
import { Avatar } from "../../account/Avatar"
import { STYLE_LABELS } from "../../../utils/pvpGuide"
import { PVP_BORROW_SLOT, PVP_TEAM_SIZE, memberAt } from "../../../utils/pvpTeams"
import { posterName, splitText } from "../../../utils/galleryText"
import { failureText, useGallerySave, useGalleryVote } from "../../../services/galleryQueries"
import { useSignInPrompt } from "../../../hooks/useSignInPrompt"
import { useAccount } from "../../../services/AuthContext"
import { useOshiIds } from "../../../hooks/useOshiIds"
import { FramedUma } from "../../FramedUma"
import { Link } from "react-router-dom"
import { useEncyclopediaHrefs } from "../../../hooks/useEncyclopediaHrefs"
import { ProfileCard } from "./ProfileCard"
import type { PvpCatalogueIndex } from "../../../hooks/usePvpCatalogue"
import type { GalleryPoster, GalleryRowBase, GalleryTeamMember, GalleryWinRates, ProfileCardTarget } from "../../../types/gallery"
import { isGuidePost, isPlanPost } from "../../../utils/galleryPost"
import type { CatalogueUma, MemberStyle } from "../../../types/pvpTeam"
import { hoverCardProps } from "../../../utils/hoverCards"
import { FramedCard } from "../../FramedCard"
import { DebufferMark } from "../DebufferMark"
import { WinRate, WinnerTrophy } from "./GalleryWin"
import { PostParents } from "./PostParents"
import { useVoteHop } from "./useVoteHop"

/**
 * The tier chip: the tier's NAME on the look's colours. The name is the
 * signal, so it never rests on colour alone. Nothing at all without a tier.
 */
export function TierChip({ poster }: { poster: Pick<GalleryPoster, "tier_name" | "gallery_style"> }) {
	if (!poster.tier_name || !poster.gallery_style) return null
	return (
		<span className="gallery-chip" data-gallery-style={poster.gallery_style}>
			{poster.gallery_style === "rose" && <Heart className="h-3 w-3 fill-current" aria-hidden="true" />}
			{poster.tier_name}
		</span>
	)
}

/**
 * "Content Creator" beside somebody staff marked as one
 * (notes/content-creators-plan.md). The comment titles' neutral edge and
 * lettering, with a camera and no fill: a title says someone helps make the
 * site, and this must not read as one.
 */
export function CreatorChip() {
	return (
		<span className="gallery-chip gallery-chip--creator">
			<Video className="h-3 w-3" aria-hidden="true" />
			Content Creator
		</span>
	)
}

/**
 * The title beside the name of anyone who helps make the site, on their
 * comments. The words are the admin's, drawn as they were typed (backend
 * comment_flair.py: a group's name). Never decided here from a name.
 *
 * The tier chip's own lettering, on neutral colours (App.css): the two can sit
 * side by side, and the filled or pink ones are what a supporter pays for.
 * It was a solid gold plate in capitals until 2026-12-26, which out-shouted
 * both the name and the tiers.
 */
export function CommentTitle({ title }: { title: string }) {
	return <span className="gallery-chip gallery-chip--title">{title}</span>
}

/** "You" beside your own post or comment, so it is findable in a list. */
export function YouChip() {
	return <span className="tag tag-tint text-brand">You</span>
}

/**
 * Picture, name and the tier and creator chips, in one line when they fit; `extra` follows
 * them. When they don't, the chips and `extra` wrap to a second line and the
 * name keeps its room: it used to be the only thing allowed to shrink, so a
 * phone feed showed "K..." and "Moon...", and comment headers "Kor..." even on
 * desktop. The name truncates only when it and the picture outgrow the line. The
 * picture is the poster's first favorite uma, framed like every uma: the
 * rainbow frame on your own (`mine`), since it is yours.
 *
 * `avatarClassName` and `nameClassName` add to the small defaults, for a
 * caller that draws the line bigger somewhere (the feed's wide row does, by
 * container query).
 *
 * `card` makes the picture and name open the person's card. The feed passes
 * none: its whole row is already a link to the post.
 */
export function PosterLine({ poster, extra, mine = false, card, avatarClassName = "", nameClassName = "" }: {
	poster: GalleryPoster
	extra?: ReactNode
	mine?: boolean
	card?: ProfileCardTarget
	avatarClassName?: string
	nameClassName?: string
}) {
	const [cardOpen, setCardOpen] = useState(false)
	const chips = (
		<>
			<TierChip poster={poster} />
			{poster.creator && <CreatorChip />}
		</>
	)
	const who = (
		<>
			<Avatar src={poster.portrait} layers={poster.portrait_layers} small={poster.portrait_layers_small} size="sm" oshi={mine} className={avatarClassName} />
			<span className={`min-w-0 truncate text-sm font-semibold text-gray-100 ${nameClassName}`}>{posterName(poster)}</span>
		</>
	)
	return (
		<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
			{/* Picture and name never part: as one group they wrap together, and
			    the name truncates only when the pair is wider than the line. */}
			{card ? (
				<button
					type="button"
					aria-haspopup="dialog"
					onClick={() => setCardOpen(true)}
					className="flex min-w-0 max-w-full items-center gap-2 rounded text-left outline-none decoration-gray-400 underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-brand"
				>
					{who}
				</button>
			) : (
				<span className="flex min-w-0 max-w-full items-center gap-2">{who}</span>
			)}
			{chips}
			{extra}
			{card && cardOpen && (
				<ProfileCard target={card} name={posterName(poster)} chips={poster.tier_name || poster.creator ? chips : null} onClose={() => setCardOpen(false)} />
			)}
		</div>
	)
}

/**
 * An uma in the site's frame (FramedUma): the borderless art, silver for
 * everyone and the rainbow frame for the viewer's own favorites, the same
 * as on every other page. A grey square inside the frame when the uma has
 * no picture or has left the catalogue. Takes a catalogue uma (`portrait`
 * first) or a /umas entry (`image`, already the borderless cut).
 */
export function UmaPortrait({ uma, className }: {
	uma: (Pick<CatalogueUma, "id" | "image"> & Partial<Pick<CatalogueUma, "portrait" | "portrait_layers" | "portrait_layers_small">>) | undefined
	className: string
}) {
	const oshiIds = useOshiIds()
	return (
		<FramedUma
			src={uma?.portrait ?? uma?.image}
			layers={uma?.portrait_layers} small={uma?.portrait_layers_small}
			oshi={uma !== undefined && oshiIds.has(uma.id)}
			className={className}
		/>
	)
}

/**
 * An uma's running style as a dot in the style's colour and the word (the
 * 2026-12-15 restyle: colour as a dot, never a filled chip), and the guides'
 * red "D" beside it when she is the team's debuffer.
 */
export function StyleChip({ style, debuffer = false }: { style: MemberStyle; debuffer?: boolean }) {
	return (
		<span className="pvp-style" style={{ "--style-color": `var(--color-style-${style})` } as CSSProperties}>
			{STYLE_LABELS[style]}
			{debuffer && <DebufferMark />}
		</span>
	)
}

/**
 * A post's vote: an up arrow, the score and a down arrow (the team, 2026-10-26).
 * Pressing the arrow you already chose takes the vote back; pressing the
 * other one switches. A guest is asked to sign in; your own post shows the
 * score alone. Staff see the real split in the score's title, since the
 * score never shows below 0.
 *
 *   column  the feed: up, score, down, stacked at the row's edge
 *   row     the post panel, beside the other numbers
 *
 * A team's and a Community plans post's vote are the same (decision 9 of
 * notes/pull-plan-database-plan.md); only the words name what is voted on.
 */
export function GalleryVote({ post, layout }: { post: GalleryRowBase; layout: "column" | "row" }) {
	const vote = useGalleryVote()
	const thing = isPlanPost(post) ? "plan" : isGuidePost(post) ? "guide" : "team"
	const { prompt } = useSignInPrompt()
	const score = post.stats.score
	const { scoreRef, hop } = useVoteHop(score)
	const split = splitText(post.stats.split)
	const shape = layout === "column" ? "w-12 flex-col py-1" : "gap-0.5 px-1"
	const box = `flex shrink-0 items-center rounded-lg border text-sm font-semibold tabular-nums ${shape}`
	// The total only. Staff keep the split in the hover title (notes/thumbs-down-plan.md);
	// the grey line under it is gone (the team, 2026-11-26), as on a comment's score.
	const number = (
		<span className="px-1 leading-tight" title={split}>
			<span ref={scoreRef} data-figure="">{score}{null}</span>
		</span>
	)

	if (post.is_mine) {
		return (
			<span title={split ?? `Your own ${thing}`} aria-label={`Score ${score} on your ${thing}`} className={`${box} border-gray-700 text-gray-400`}>
				<ArrowBigUp className="h-5 w-5" aria-hidden="true" />
				{number}
			</span>
		)
	}

	const press = (choice: "up" | "down", button: HTMLElement) => {
		if (post.my_vote === null) {
			prompt(`Sign in to vote on ${thing}s.`)
			return
		}
		const next = post.my_vote === choice ? "none" : choice
		hop(button, choice, next === "none")
		vote.mutate(
			{ publicId: post.public_id, choice: next, previous: post.my_vote },
			{ onError: (error) => toast.error(failureText(error, "Your vote didn't go through. Try again in a moment.")) }
		)
	}
	const arrow = (choice: "up" | "down") => {
		const chosen = post.my_vote === choice
		const Icon = choice === "up" ? ArrowBigUp : ArrowBigDown
		const word = choice === "up" ? "upvote" : "downvote"
		return (
			<button
				type="button"
				aria-pressed={chosen}
				aria-label={chosen ? `Take back your ${word} (score ${score})` : `${choice === "up" ? "Upvote" : "Downvote"} (score ${score})`}
				disabled={vote.isPending}
				onClick={(event) => press(choice, event.currentTarget)}
				className={`rounded-md p-0.5 transition disabled:cursor-wait ${
					chosen ? (choice === "up" ? "text-brand" : "text-gray-100") : "text-gray-400 enabled:hover:text-gray-100"
				}`}
			>
				<Icon className={`h-5 w-5 ${chosen ? "fill-current" : ""}`} aria-hidden="true" />
			</button>
		)
	}

	return (
		<span className={`${box} ${post.my_vote === "up" ? "border-brand bg-brand/10" : "border-gray-600"} text-gray-200`}>
			{arrow("up")}
			{number}
			{arrow("down")}
		</span>
	)
}

/**
 * Save the open post, to find it again on the Your posts page (the team's ask,
 * notes/saved-posts-plan.md). On the open post's action row only, before Copy
 * link, for every kind and your own posts too. A guest is asked to sign in.
 * Nothing shows how many people saved a post: a save is the saver's alone.
 * An API older than saves sends no `my_save`, and gets no button.
 */
export function SaveButton({ post }: { post: GalleryRowBase }) {
	const save = useGallerySave()
	const { prompt } = useSignInPrompt()
	if (post.my_save === undefined) return null
	const saved = post.my_save === true

	const press = () => {
		if (post.my_save === null) {
			prompt("Sign in to save posts.")
			return
		}
		save.mutate(
			{ publicId: post.public_id, save: !saved },
			{ onError: (error) => toast.error(failureText(error, "That didn't save. Try again in a moment.")) }
		)
	}

	return (
		<button type="button" aria-pressed={saved} disabled={save.isPending} onClick={press} className="btn">
			<Bookmark className={`h-4 w-4 ${saved ? "fill-current text-brand" : ""}`} aria-hidden="true" />
			{saved ? "Saved" : "Save"}
		</button>
	)
}

/** The way to what you posted, from the Library's header (/app/posts). Signed in only. */
export function YourPostsLink({ className = "btn" }: { className?: string }) {
	const { isLoggedIn } = useAccount()
	if (!isLoggedIn) return null
	return (
		<Link to="/app/posts" className={className}>
			<Files className="h-4 w-4" aria-hidden="true" />
			Your Posts
		</Link>
	)
}

/**
 * The way to your saved posts from a gallery's header: the Your posts page's
 * Saved tab. Signed in only (a guest has nothing saved).
 */
export function SavedLink({ className = "btn" }: { className?: string }) {
	const { isLoggedIn } = useAccount()
	if (!isLoggedIn) return null
	return (
		<Link to="/app/posts?tab=saved" className={className}>
			<Bookmark className="h-4 w-4" aria-hidden="true" />
			Saved
		</Link>
	)
}

const POSITIONS = Array.from({ length: PVP_TEAM_SIZE }, (_, index) => index)
const SLOTS = [1, 2, 3, 4, 5, PVP_BORROW_SLOT]

/**
 * A posted team, read-only: each uma with its name and running style, then
 * its six cards with their names (the borrowed card last, set apart). Drawn
 * from the catalogue; an id the catalogue no longer has shows as an empty
 * tile, and an empty slot (only a debuffer's deck has one) as the builder's
 * dashed one. The deck is capped in width so a wide pane does not blow the cards
 * up to poster size.
 *
 * On a phone the deck is three by two (design polish item 26a). Six across
 * beside the uma left each card about 45px wide, and the names under them
 * cut to "Kawaka Princ...". Three across they are about 80px, and two lines
 * of name fit. The gap before the borrowed card would cost a whole cell in
 * that grid, so it shows from sm only; the name says "(borrowed)" anyway.
 *
 * `onCopyDeck` puts a "Copy deck" button under each uma who has cards
 * (CopyDeckDialog). The uma who won the Finals, when the author shows it, has
 * the trophy by her name and an edge round her column; `rates`, when they are
 * shown, put "Won 12 of 20" under each uma's style. Her parents, when they are
 * shown, are a row under her deck that opens (PostParents.tsx).
 */
export function GalleryTeam({ members, rates, index, onCopyDeck }: {
	members: GalleryTeamMember[]
	rates?: GalleryWinRates | null
	index: Pick<PvpCatalogueIndex, "umasById" | "cardsById">
	onCopyDeck?: (member: GalleryTeamMember) => void
}) {
	// Each uma and card opens its Encyclopedia page (early access). The post is
	// a frozen snapshot of row ids, which the catalogue maps to the game's ids.
	const hrefs = useEncyclopediaHrefs()
	return (
		<ul className="flex flex-col gap-4" aria-label="Team">
			{POSITIONS.map((position) => {
				const member = memberAt(members, position)
				if (!member) return null
				const uma = index.umasById.get(member.uma)
				const umaPage = uma ? hrefs.uma(uma.id) : null
				const umaFace = (
					<>
						<UmaPortrait uma={uma} className="w-20" />
						<span className={`line-clamp-2 text-xs font-medium text-gray-100 ${umaPage ? "transition-colors group-hover:text-brand" : ""}`}>
							{member.won && <WinnerTrophy inline />}
							{uma?.name ?? "Unknown uma"}
						</span>
					</>
				)
				return (
					<li key={position} className="flex flex-col gap-2.5">
						<div className="flex items-start gap-3">
							<div data-won={member.won || undefined} className="pvp-post-uma flex w-20 shrink-0 flex-col items-center gap-1 text-center">
								{umaPage ? (
									<Link to={umaPage} className="group flex flex-col items-center gap-1 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-brand" {...hoverCardProps("uma", member.uma)}>
										{umaFace}
									</Link>
								) : (
									umaFace
								)}
								<StyleChip style={member.style} debuffer={member.is_debuffer === true} />
								<WinRate rates={rates} uma={member.uma} />
								{onCopyDeck && member.cards.length > 0 && (
									<button
										type="button"
										aria-label={`Copy ${uma?.name ?? "this uma"}'s deck`}
										onClick={() => onCopyDeck(member)}
										// A little wider than the portrait above it, so every theme's font keeps it on one line.
										className="btn btn-quiet btn-sm -mx-1 gap-1 px-0"
									>
										<Copy aria-hidden="true" />
										Copy deck
									</button>
								)}
							</div>
							<ul
								className="grid min-w-0 max-w-xl flex-1 grid-cols-3 gap-1.5 sm:grid-cols-[repeat(5,minmax(0,1fr))_2px_minmax(0,1fr)]"
								aria-label={`${uma?.name ?? "Uma"}'s deck`}
							>
								{SLOTS.map((slot) => {
									const card = member.cards.find((entry) => entry.slot === slot)
									const art = card ? index.cardsById.get(card.support_card) : undefined
									const borrowed = slot === PVP_BORROW_SLOT
									const cardPage = art ? hrefs.card(art.id) : null
									const cardFace = (
										<>
											{art?.image || art?.image_borderless ? (
												<FramedCard card={art} className="w-full" />
											) : card ? (
												<div className="aspect-[3/4] w-full rounded-md bg-gray-700" />
											) : (
												// An empty slot (a debuffer's deck may have them), drawn as the builder draws one.
												<div className="aspect-[3/4] w-full rounded-md border border-dashed border-gray-600 bg-gray-900/50" />
											)}
											<span className={`line-clamp-2 text-[10px] leading-tight text-gray-400 ${cardPage ? "transition-colors group-hover:text-brand" : ""}`} title={art?.name}>
												{art ? (borrowed ? `${art.name} (borrowed)` : art.name) : "Empty"}
											</span>
										</>
									)
									return [
										borrowed ? <li key="divider" aria-hidden="true" className="hidden h-full w-0.5 rounded bg-gray-600 sm:block" /> : null,
										<li key={slot} className="flex min-w-0 flex-col gap-0.5">
											{cardPage ? (
												<Link to={cardPage} className="group flex min-w-0 flex-col gap-0.5 rounded-md outline-none focus-visible:outline-2 focus-visible:outline-brand" {...hoverCardProps("card", card?.support_card)}>
													{cardFace}
												</Link>
											) : (
												cardFace
											)}
										</li>,
									]
								})}
							</ul>
						</div>
						{uma && member.parents && (
							<div className="pvp-post-kin">
								<PostParents member={member} uma={uma} umasById={index.umasById} />
							</div>
						)}
					</li>
				)
			})}
		</ul>
	)
}
