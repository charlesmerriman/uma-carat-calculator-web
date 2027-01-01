/**
 * The furniture every Encyclopedia page is built from: the breadcrumbs, the
 * hero and its facts and tags, the jump bar, a section card, a segmented
 * switch, and the loading, missing and failed states.
 *
 * The look is encyclopedia.css (the redesign of 2026-11-17, canvas
 * https://claude.ai/artifact/6zATpMXYXQJzPBCfbisQr1). This file holds
 * structure and wording only; what an aptitude grid or a skill row looks like
 * lives beside it in facts.tsx and skillRows.tsx.
 */

import { useAdminTarget, type AdminLockedProps, type AdminTargetProps } from "../../hooks/useAdminTarget"
import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react"
import { Link, type LinkProps } from "react-router-dom"
import { Check, ChevronRight } from "lucide-react"
import { EmptyBox } from "../EmptyBox"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { useReading } from "../../hooks/useReading"
import { CARD_TYPE_COLORS, CARD_TYPE_LABELS } from "../../utils/cardTypes"
import { RARITY_TAG_CLASS, RARITY_WORDS, colourStyle } from "../../utils/encyclopedia"
import { UMA_LIST_PATH } from "../../utils/encyclopediaRoutes"
import { UMATL_URL } from "../../utils/skillSearch"
import { scrollBehavior } from "../../services/motionStore"

// ── Finding your way ────────────────────────────────────────────────────────

export function Crumbs({ list, listPath, name }: { list: string; listPath: string; name: string }) {
	return (
		<nav aria-label="Breadcrumb" className="enc-crumbs">
			<Link to={UMA_LIST_PATH}>Encyclopedia</Link>
			<ChevronRight aria-hidden="true" />
			<Link to={listPath}>{list}</Link>
			<ChevronRight aria-hidden="true" />
			<span className="truncate">{name}</span>
		</nav>
	)
}

export interface JumpItem {
	/** The section's element id. */
	id: string
	label: string
	count?: number
}

/**
 * One word per section the page has, stuck to the top of the scroller so a
 * long page is one tap from any part of it. A button, not a #hash link: a
 * hash would add a history entry per jump, and Back should leave the page.
 * The green line stands under the part that is being read.
 */
export function JumpBar({ items }: { items: JumpItem[] }) {
	const row = useRef<HTMLElement>(null)
	const { reading, press } = useReading(row, items.map((item) => item.id))
	// A page with one or two sections has nothing to jump between.
	if (items.length < 3) return null
	return (
		<nav ref={row} aria-label="On this page" className="enc-jump">
			{items.map((item) => (
				<button
					key={item.id}
					type="button"
					className="page-tab"
					aria-current={item.id === reading ? "location" : undefined}
					onClick={() => {
						press(item.id)
						const part = document.getElementById(item.id)
						if (!part) return
						// Clear of this bar, which takes two lines on a phone when a page has many parts.
						if (row.current) part.style.scrollMarginTop = `${row.current.offsetHeight + 16}px`
						part.scrollIntoView({ behavior: scrollBehavior(), block: "start" })
					}}
				>
					{item.label}
					{item.count !== undefined && <span className="page-tab__count">{item.count}</span>}
				</button>
			))}
		</nav>
	)
}

// ── The hero ────────────────────────────────────────────────────────────────

/**
 * A detail page's root: it carries the page's two colours (`--c1`, `--c2`),
 * which the hero, the section flags and the tracks all read. With no pair
 * (a JP-only character the files don't cover, a skill that is nobody's) the
 * stylesheet's defaults stand: the theme's accent and a grey.
 */
export function Page({ colours, labelledBy, children }: {
	colours?: readonly string[] | null
	/** The id of the heading that names the page, when the article should be named by it. */
	labelledBy?: string
	children: ReactNode
}) {
	return <article className="enc-page" aria-labelledby={labelledBy} style={colourStyle(colours)}>{children}</article>
}

/**
 * The top of a detail page: the art standing on a slanted field of the
 * page's main colour with a stripe of its second (racing silks), the name, a
 * line of tags, and the facts (release dates, cost) beside them. `accent`
 * overrides the field's colour for a page that has no character: a skill's
 * own colour.
 *
 * The Rankings page's tabs open on one too (kit/RankHero.tsx): its name is an
 * h2 there, under the page's own h1, and `className` sizes it (rankings.css).
 */
export function Hero({ accent, shape = "uma", level = 1, className = "", art, entry, ghost, eyebrow, name, nameId, nameLang, title, japanese, tags, lead, owned, facts, adminTarget }: {
	accent?: string
	/** How much room the art needs: a square portrait, a tall card, a small icon. */
	shape?: "uma" | "card" | "skill"
	/** The name's heading level: 1 on a detail page, 2 where the page has a title of its own. */
	level?: 1 | 2
	/** Extra classes on the hero: a page's own size for it (`enc-hero--rank`). */
	className?: string
	art: ReactNode
	/** The game's own number for it, in the corner: "No. 1006 · 01". */
	entry?: string
	/** The Japanese name, drawn large and faint behind the hero. Decoration: the readable one is `japanese`. */
	ghost?: string
	/** What kind of thing this is: "Trainee", "Support card", "Skill". */
	eyebrow: ReactNode
	name: string
	nameId?: string
	nameLang?: string
	/** The line under the name: a card's bracket title, or a Rankings figure with its parts in bold. */
	title?: ReactNode
	japanese?: ReactNode
	tags?: ReactNode
	lead?: ReactNode
	/** The "You own this" line, when the player does. */
	owned?: ReactNode
	/** <Fact> elements. */
	facts?: ReactNode
	/** Admin view's mark for the record the page is (hooks/useAdminTarget.ts): nothing while it is off. */
	adminTarget?: AdminTargetProps
}) {
	const Name = level === 2 ? "h2" : "h1"
	return (
		<header {...adminTarget} className={`enc-hero enc-hero--${shape}${className ? ` ${className}` : ""}`} style={accent ? ({ "--c1": accent } as CSSProperties) : undefined}>
			<span className="enc-hero__field" aria-hidden="true"><i /><i /></span>
			{/* Its length sizes it to fit beside the art (encyclopedia.css, .enc-hero__ghost). */}
			{ghost && (
				<span className="enc-hero__ghost" lang="ja" aria-hidden="true" style={{ "--chars": [...ghost].length } as CSSProperties}>
					{ghost}
				</span>
			)}
			{entry && <span className="enc-hero__no">{entry}</span>}
			<div className="enc-hero__artbox">{art}</div>
			<div className="enc-hero__body">
				<span className="enc-hero__eyebrow">{eyebrow}</span>
				{/* One long word can't wrap ("Matikanetannhauser"), so it is set smaller to fit beside the facts. */}
				<Name id={nameId} className="enc-hero__name" data-long={longestWord(name) > 13} lang={nameLang}>{name}</Name>
				{title && <p className="enc-hero__title">{title}</p>}
				{japanese}
				{tags && <div className="enc-hero__tags">{tags}</div>}
				{lead && <p className="enc-hero__lead">{lead}</p>}
				{owned}
			</div>
			{facts && <dl className="enc-hero__facts">{facts}</dl>}
		</header>
	)
}

/** The length of a name's longest word: what decides whether it fits the hero on one line. */
function longestWord(name: string): number {
	return Math.max(0, ...name.split(/\s+/).map((word) => word.length))
}

/** One fact in the hero: a small caps label over its value. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="enc-fact">
			<dt className="enc-fact__label">{label}</dt>
			<dd className="enc-fact__value">{children}</dd>
		</div>
	)
}

/** A small pill. `dot` is a kind's own colour, always beside its word. */
export function Tag({ children, dot, className = "" }: { children: ReactNode; dot?: string; className?: string }) {
	return (
		<span className={`enc-tag ${className}`}>
			{dot && <span className="enc-dot" style={{ "--dot": dot } as CSSProperties} aria-hidden="true" />}
			{children}
		</span>
	)
}

/** "SSR", "SR" or "R" in the game's metals. Nothing for a card with no rarity. */
export function RarityTag({ rarity }: { rarity: number | null }) {
	const word = RARITY_WORDS[rarity ?? 0]
	if (!word) return null
	return <span className={`enc-tag ${RARITY_TAG_CLASS[rarity ?? 0]}`}>{word}</span>
}

/** A card's type with its colour dot. */
export function TypeTag({ type }: { type: string | null }) {
	const word = CARD_TYPE_LABELS[type ?? ""]
	if (!word) return null
	return <Tag dot={CARD_TYPE_COLORS[type ?? ""]}>{word}</Tag>
}

/** "On global" with the running green, or the "JP only" tag. */
export function WhereTag({ onGlobal }: { onGlobal: boolean }) {
	return onGlobal ? <Tag dot="var(--color-status-running)">On global</Tag> : <JpTag />
}

export function JpTag() {
	return <span className="enc-tag enc-tag--jp">JP only</span>
}

/** The Japanese name under the English one, marked as Japanese for screen readers and fonts. */
export function JapaneseName({ name, title }: { name: string; title: string }) {
	if (!name && !title) return null
	return <p className="enc-hero__jp" lang="ja">{[title, name].filter(Boolean).join(" ")}</p>
}

/**
 * "You own this" with the player's stars or limit break, and a way to their
 * Collection. Read from the Collection (useOwned); nothing here writes, so no
 * "saved" wording. Nothing for a guest or for something they don't own.
 */
export function OwnedLine({ detail, tab }: { detail: string; tab: "umas" | "cards" }) {
	return (
		<p className="enc-owned">
			<b><Check aria-hidden="true" />You own this</b>
			{detail && <span>{detail}</span>}
			<Link to={`/app/collection?tab=${tab}`} className="transition hover:opacity-75">Open your Collection</Link>
		</p>
	)
}

/**
 * A list tile's link (the Umas and Support cards lists). In Admin view it is
 * the record's admin target (hooks/useAdminTarget.ts): a click opens its
 * editor and Alt-click follows the link. With the view off the hook adds
 * nothing, so a player's tile, and the prerendered page, are the plain Link.
 *
 * A component and not a call in the list's map: a hook can't run in a loop.
 */
export function TileLink({ resource, recordId, ...link }: { resource: "uma" | "supportcard"; recordId: number } & LinkProps) {
	return <Link {...link} {...useAdminTarget(resource, recordId)} />
}

/** The tick in an owned tile's corner. The word is for a screen reader. */
export function OwnedMark() {
	return (
		<span className="enc-tile__owned" title="Owned">
			<Check aria-hidden="true" />
			<span className="sr-only">Owned</span>
		</span>
	)
}

export function Stars({ count }: { count: number | null }) {
	if (!count) return null
	return <span className="enc-stars" aria-label={`${count} stars`}>{"★".repeat(count)}</span>
}

// ── A section ───────────────────────────────────────────────────────────────

/**
 * A titled card. Leave a section out when it has nothing: never draw it
 * empty. `count` sits small beside the title; `aside` (a switch) on its right.
 */
export function Section({ id, title, count, aside, children, admin, className = "" }: {
	id?: string
	className?: string
	title: string
	count?: number | string
	aside?: ReactNode
	children: ReactNode
	/** Admin view: a record's mark, or the game files' grey "not editable here" (useAdminLocked). Nothing while it is off. */
	admin?: AdminTargetProps | AdminLockedProps
}) {
	return (
		<section {...admin} id={id} className={`enc-section ${className}`.trim()}>
			<div className="enc-section__head">
				<h2 className="enc-section__title">
					{title}
					{/* The space keeps the heading's name readable ("Skills 11"); the gap is the CSS's. */}
					{count !== undefined && <>{" "}<span className="enc-section__count">{count}</span></>}
				</h2>
				{aside}
			</div>
			{children}
		</section>
	)
}

/** A group's heading inside a section ("Innate skills"), ruled off to the right. */
export function SubHeading({ children }: { children: ReactNode }) {
	return <h3 className="enc-sub">{children}</h3>
}

export function SectionNote({ children }: { children: ReactNode }) {
	return <p className="enc-section__note">{children}</p>
}

/** A segmented switch for a section's heading: the star level, "Hide R". */
export function Switch<T extends string | number>({ label, options, value, onChange, oneStop = false }: {
	label: string
	options: { value: T; label: string }[]
	value: T
	onChange: (value: T) => void
	/** One stop for the Tab key, with the arrow keys picking, like a dropdown: for a page with a switch per column (Compare). */
	oneStop?: boolean
}) {
	const arrows = (event: KeyboardEvent<HTMLDivElement>) => {
		const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
		if (by === undefined) return
		event.preventDefault()
		const next = (options.findIndex((option) => option.value === value) + by + options.length) % options.length
		onChange(options[next].value)
		;(event.currentTarget.children[next] as HTMLElement).focus()
	}
	return (
		<div role={oneStop ? "radiogroup" : "group"} aria-label={label} className="switch-tray" onKeyDown={oneStop ? arrows : undefined}>
			{options.map((option) => {
				const on = option.value === value
				return (
					<button
						key={option.value} type="button" onClick={() => onChange(option.value)}
						{...(oneStop ? { role: "radio", "aria-checked": on, tabIndex: on ? 0 : -1 } : { "aria-pressed": on })}
					>
						{option.label}
					</button>
				)
			})}
		</div>
	)
}

// ── States ──────────────────────────────────────────────────────────────────

/**
 * A detail page's wait (an uma, a card, a skill): Oguri, who hops off once
 * `ready`. It stays beside the page with nothing in it, never a hook in the page's own
 * body: her code landing draws what holds the hook again, and that would be the whole
 * page, a second time, just as it opens (hooks/useEncyclopediaMotion.ts).
 */
export function DetailLoading({ kind, ready, children }: { kind: "uma" | "card" | "skill"; ready: boolean; children: ReactNode }) {
	const oguri = useOguriLeaves(`encyclopedia/${kind}`, ready)
	return ready ? null : <OguriLoading in="page" ref={oguri}>{children}</OguriLoading>
}

/** Compare's shape while its data loads, shimmering. */
export function PageSkeleton({ label }: { label: string }) {
	return (
		<div role="status" aria-label={label} className="flex flex-col gap-4">
			<div className="enc-skeleton h-4 w-56" />
			<div className="enc-skeleton h-44 sm:h-52" />
			<div className="enc-skeleton h-36" />
			<div className="enc-skeleton h-56" />
		</div>
	)
}

/** A list's shape while it loads: a grid of blank tiles. */
export function GridSkeleton({ label, tall = false }: { label: string; tall?: boolean }) {
	return (
		<div role="status" aria-label={label} className="enc-grid">
			{Array.from({ length: 14 }, (_, index) => <div key={index} className={`enc-skeleton ${tall ? "h-52" : "h-40"}`} />)}
		</div>
	)
}

/**
 * The UmaTL credit, under a page or list showing any of its English (a title,
 * a unique effect, a race name). UmaTL's terms ask for credit wherever its
 * text shows (notes/encyclopedia-jp-fills-plan.md); the API says when a page
 * does (`uses_translation`).
 */
export function TranslationCredit({ what = "Some English text on this page is" }: { what?: string }) {
	return (
		<p className="enc-foot">
			{what}{" "}
			<a href={UMATL_URL} target="_blank" rel="noreferrer">UmaTL</a>
			's fan translation, shown until Global has its own.
		</p>
	)
}

/** One line in a dashed box: nothing matched, or the page didn't load. */
export function EmptyNote({ children }: { children: ReactNode }) {
	return <EmptyBox>{children}</EmptyBox>
}

export function NotFound() {
	return (
		<EmptyNote>
			There's no page for that.{" "}
			<Link to={UMA_LIST_PATH} className="text-brand transition hover:text-brand/75">Back to the Encyclopedia</Link>
		</EmptyNote>
	)
}
