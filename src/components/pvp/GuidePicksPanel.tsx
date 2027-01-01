/**
 * "Guide picks": the event guide's recommended umas and support cards, beside
 * the team builder, so a player can build against the guide without
 * switching back to the Recommendations view.
 *
 * Two flat lists, each uma and card once (utils/pvpGuide.ts guidePicks): the
 * guide's per-style split lives on the Recommendations view, and here it only
 * repeated the same faces. The styles show in each tile's tooltip.
 *
 * Docked in the left column from xl, a drawer from the left below that
 * (components/pvp/SidePanel.tsx has both placements).
 *
 * A tile shows the pick, its stars or the guide's notes on hover, and a tick
 * when it is already on the team. Clicking it opens an action row under its
 * row of tiles (inline, not a popover, which the panel's scroll area would
 * clip) with the ways to add it: the caller (TeamBuilder) works those out,
 * since it holds the team and its rules.
 */

import { Fragment, useMemo, useState, type ReactNode } from "react"
import { Check, Star } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import { STYLE_LABELS, guidePicks } from "../../utils/pvpGuide"
import type { PvpGuideState } from "../../hooks/usePvpGuide"
import type { PvpStyle } from "../../types/pvpGuide"
import type { PvpTeamMember } from "../../types/pvpTeam"
import { memberStyleFrom, type UmaDrag } from "../../utils/pvpTeams"
import { DraggableCard, DraggableUma } from "./CardDrag"
import { FramedUma } from "../FramedUma"
import { FramedCard, type FramedCardArt } from "../FramedCard"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { OpenPageLink } from "../EncyclopediaLinks"
import type { PortraitLayers } from "../../types/portraitLayers"

/** One button in a pick's action row. A disabled one says why. */
export interface PickButton {
	label: string
	disabledReason: string | null
	/** With the pick's tile, for what leaves it. */
	run: (tile: HTMLElement | null) => void
}

/** One line of a pick's action row: "Spot 2 · Gold Ship" [Replace]. */
export interface PickAction {
	key: string
	label: string
	buttons: PickButton[]
}

/** How to add a pick to the team, worked out by the caller. */
export interface GuidePickActions {
	/** `styles` are the guide's styles for her, so she can join on the first. */
	uma: (umaId: number, styles: PvpStyle[]) => PickAction[]
	card: (cardId: number) => PickAction[]
	/** Shown instead of rows when there is nothing to add a card to. */
	emptyCardHint: string | null
	/** A line under "Add X": when it is out, if that matters for this event. */
	note?: (pool: "uma" | "support", id: number) => string | null
}

interface GuidePicksProps {
	guideState: PvpGuideState
	/** The selected team's members, to tick picks already on it. */
	members: PvpTeamMember[]
	actions: GuidePickActions
	/** The docked panel: its cards drag into the slots beside it, its umas onto the spots (CardDrag.tsx). */
	draggable?: boolean
}

/** A grid row is four tiles; the action row follows the clicked tile's row. */
const COLUMNS = 4

/** The panel's contents. TeamBuilder wraps it in a DockedPanel or a SideDrawer (SidePanel.tsx). */
export function GuidePicksBody({ guideState, members, actions, draggable = false }: GuidePicksProps) {
	const picks = useMemo(() => (guideState.status === "ready" ? guidePicks(guideState.guide) : null), [guideState])
	// The one pick whose action row is open, as "uma-41" / "card-302".
	const [openKey, setOpenKey] = useState<string | null>(null)
	const toggle = (key: string) => setOpenKey((current) => (current === key ? null : key))
	const onTeamUmas = new Set(members.map((member) => member.uma))
	const onTeamCards = new Set(members.flatMap((member) => member.cards.map((card) => card.support_card)))
	// Each pick's Encyclopedia page (early access), linked from its action row:
	// the tile itself is a button (and a drag handle), and at four a row it has
	// no room for a corner button.
	const pages = useEncyclopediaHrefs()

	if (guideState.status === "loading" || guideState.status === "idle") {
		return (
			// All of the drawer's height, so she is in its middle; the docked panel has none to give.
			<OguriLoading in="panel" className="h-full min-h-40">Loading the guide…</OguriLoading>
		)
	}
	if (guideState.status === "error") return <p className="text-sm text-gray-400">The guide didn't load.</p>
	if (guideState.status === "none") return <p className="text-sm text-gray-400">No guide for this event yet.</p>
	// My team is open on a Supporters guide's event to everyone since
	// 2026-12-03 (notes/guide-visibility-plan-2.md), but the guide and its
	// picks are not: the API's 403 arrives here as `locked`.
	if (guideState.status === "locked") return <p className="text-sm text-gray-400">This event's guide is in early access, so its picks are too.</p>
	if (!picks || (picks.umas.length === 0 && picks.cards.length === 0)) {
		return <p className="text-sm text-gray-400">This event's guide has no uma or card picks yet.</p>
	}

	return (
		<div className="flex flex-col gap-4">
			{picks.umas.length > 0 && (
				<section aria-labelledby="guide-picks-umas">
					<h3 id="guide-picks-umas" className={SECTION_HEADING}>
						Recommended Umas <span className="font-normal text-gray-400">({picks.umas.length})</span>
					</h3>
					<PickGrid
						items={picks.umas.map((pick) => ({
							key: `uma-${pick.ref.id}`,
							umaDrag: draggable ? { umaId: pick.ref.id, style: memberStyleFrom(pick.styles) } : undefined,
							name: pick.ref.name,
							image: pick.ref.image,
							uma: { id: pick.ref.id, portrait: pick.ref.portrait ?? pick.ref.image, portrait_layers: pick.ref.portrait_layers, portrait_layers_small: pick.ref.portrait_layers_small },
							card: null,
							detail: describe(pick.styles, pick.notes),
							stars: pick.stars,
							onTeam: onTeamUmas.has(pick.ref.id),
							actions: () => actions.uma(pick.ref.id, pick.styles),
							emptyHint: null,
							note: actions.note?.("uma", pick.ref.id) ?? null,
							page: pages.uma(pick.ref.id),
						}))}
						shape="square"
						openKey={openKey}
						onToggle={toggle}
						onDone={() => setOpenKey(null)}
					/>
				</section>
			)}
			{picks.cards.length > 0 && (
				<section aria-labelledby="guide-picks-cards">
					<h3 id="guide-picks-cards" className={SECTION_HEADING}>
						Recommended Support Cards <span className="font-normal text-gray-400">({picks.cards.length})</span>
					</h3>
					<PickGrid
						items={picks.cards.map((pick) => ({
							key: `card-${pick.ref.id}`,
							cardId: draggable ? pick.ref.id : undefined,
							name: pick.ref.name,
							image: pick.ref.image,
							uma: null,
							card: pick.ref,
							detail: describe(pick.styles, pick.notes),
							stars: 0,
							onTeam: onTeamCards.has(pick.ref.id),
							actions: () => actions.card(pick.ref.id),
							emptyHint: actions.emptyCardHint,
							note: actions.note?.("support", pick.ref.id) ?? null,
							page: pages.card(pick.ref.id),
						}))}
						shape="card"
						openKey={openKey}
						onToggle={toggle}
						onDone={() => setOpenKey(null)}
					/>
				</section>
			)}
		</div>
	)
}

const SECTION_HEADING = "card-heading mb-2"

/** "Front, Pace. Use as runaway." for the tooltip; the guide's markup made plain. */
function describe(styles: PvpStyle[], notes: string[]): string {
	const plain = notes.map((text) => text.replace(/==/g, "").replace(/\[\[([^\]]+)\]\]/g, "$1"))
	return [styles.map((style) => STYLE_LABELS[style]).join(", "), ...plain].filter(Boolean).join(". ")
}

interface PickItem {
	key: string
	/** Set on a card that can be dragged into a slot. */
	cardId?: number
	/** Set on an uma that can be dragged onto a spot. */
	umaDrag?: UmaDrag
	name: string
	image: string | null
	/** Set for an uma: drawn in the site's frame (FramedUma), the rainbow one for a favorite. */
	uma: { id: number; portrait: string | null; portrait_layers?: PortraitLayers | null; portrait_layers_small?: PortraitLayers | null } | null
	/** Set for a support card: drawn as the game draws it (FramedCard). */
	card: FramedCardArt | null
	detail: string
	stars: number
	onTeam: boolean
	/** Called only for the open pick, so the rows are worked out on demand. */
	actions: () => PickAction[]
	emptyHint: string | null
	/** "Out 2026/11/5, during this event", or null. */
	note: string | null
	/** Its Encyclopedia page (useEncyclopediaHrefs), or null for none to open. */
	page: string | null
}

/** Four tiles a row, with the open pick's action row after its row. */
function PickGrid({ items, shape, openKey, onToggle, onDone }: {
	items: PickItem[]
	shape: "square" | "card"
	openKey: string | null
	onToggle: (key: string) => void
	onDone: () => void
}) {
	const openIndex = items.findIndex((item) => item.key === openKey)
	// The last tile of the open pick's row (or of the list, on a short last row).
	const rowEnd = openIndex < 0 ? -1 : Math.min(Math.floor(openIndex / COLUMNS) * COLUMNS + COLUMNS - 1, items.length - 1)
	return (
		// gap-y-3.5 for umas: a row's layered ears (a sixth of the tile, FramedUma) rise into the gap.
		<ul className={`grid grid-cols-4 gap-x-1.5 ${shape === "square" ? "gap-y-3.5" : "gap-y-1.5"}`}>
			{items.map((item, index) => (
				<Fragment key={item.key}>
					<PickTile item={item} shape={shape} open={item.key === openKey} onClick={() => onToggle(item.key)} />
					{index === rowEnd && openIndex >= 0 && (
						<ActionRow item={items[openIndex]} onDone={onDone} />
					)}
				</Fragment>
			))}
		</ul>
	)
}

/** One pick: a button showing the art, a tick when it is on the team, stars, the name. */
function PickTile({ item, shape, open, onClick }: {
	item: PickItem
	shape: "square" | "card"
	open: boolean
	onClick: () => void
}) {
	const aspect = shape === "card" ? "aspect-[3/4]" : "aspect-square"
	const oshiIds = useOshiIds()
	// The open ring is a state, drawn round whatever the art is; on an uma or
	// a card it follows the frame's corner (App.css "Uma frames", "Card
	// frames"). On the team is the tick alone: a ring there read as the
	// picker's "recommended" edge (the team, 2026-11-25).
	const ring = open ? "ring-2 ring-brand" : ""
	return (
		<li className="min-w-0" data-pick={item.key}>
			<PickDrag item={item}>
				<button
					type="button"
					aria-expanded={open}
					title={item.detail ? `${item.name}: ${item.detail}` : item.name}
					onClick={onClick}
					className="group block w-full rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-brand"
				>
					<span
						className={
							item.uma
								? `relative block rounded-[10.75%] transition ${ring}`
								: item.card
									? `relative block rounded-[6%/4.5%] transition ${ring}`
									: `relative block overflow-hidden rounded-md bg-gray-700 transition ${ring || "ring-1 ring-gray-600 group-hover:ring-gray-400"}`
						}
					>
						{item.uma ? (
							<FramedUma src={item.uma.portrait} layers={item.uma.portrait_layers} small={item.uma.portrait_layers_small} sizes="(min-width: 64rem) 96px, 25vw" alt={item.name} oshi={oshiIds.has(item.uma.id)} className="w-full" />
						) : item.card ? (
							<FramedCard card={item.card} alt={item.name} className="w-full" />
						) : item.image ? (
							<img src={item.image} alt={item.name} loading="lazy" decoding="async" className={`${aspect} block w-full object-cover`} />
						) : (
							<span className={`${aspect} block w-full`} aria-hidden="true" />
						)}
						{item.onTeam && (
							<span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand text-black" title="On your team" data-tick="">
								<Check className="h-3 w-3" aria-label="On your team" />
							</span>
						)}
					</span>
					{item.stars > 0 && (
						<span className="mt-0.5 flex justify-center gap-px text-highlight" aria-label={`${item.stars} of 5 stars`}>
							{Array.from({ length: item.stars }, (_, index) => (
								<Star key={index} className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
							))}
						</span>
					)}
					<span className={`mt-0.5 block truncate text-center text-[10px] leading-tight ${open ? "text-brand" : "text-gray-300"}`}>
						{item.name}
					</span>
				</button>
			</PickDrag>
		</li>
	)
}

/** What a pick drags as: an uma onto a spot, a card into a slot, or nothing (the drawer). */
function PickDrag({ item, children }: { item: PickItem; children: ReactNode }) {
	if (item.umaDrag) {
		return (
			<DraggableUma id={`pick-${item.key}`} drag={item.umaDrag}>
				{children}
			</DraggableUma>
		)
	}
	return (
		<DraggableCard id={`pick-${item.key}`} drag={item.cardId === undefined ? null : { from: "pick", cardId: item.cardId }}>
			{children}
		</DraggableCard>
	)
}

/** The ways to add the open pick, one line per spot or per uma. */
function ActionRow({ item, onDone }: { item: PickItem; onDone: () => void }) {
	const rows = item.actions()
	return (
		<li data-adds="" className="col-span-4 rounded-lg border border-brand/40 bg-gray-900/80 p-2" aria-label={`Add ${item.name}`}>
			<div className="mb-1.5 flex items-baseline gap-2">
				<p className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-100">Add {item.name}</p>
				<OpenPageLink href={item.page} className="shrink-0" />
			</div>
			{item.note && <p className="-mt-1 mb-1.5 text-[11px] font-medium text-brand">{item.note}</p>}
			{rows.length === 0 ? (
				<p className="text-xs text-gray-400">{item.emptyHint}</p>
			) : (
				<ul className="flex flex-col gap-1">
					{rows.map((row) => (
						<li key={row.key} className="flex items-center gap-1.5">
							<span className="min-w-0 flex-1 truncate text-xs text-gray-300" title={row.label}>
								{row.label}
							</span>
							{row.buttons.map((button) => (
								<button
									key={button.label}
									type="button"
									disabled={button.disabledReason !== null}
									title={button.disabledReason ?? undefined}
									aria-label={`${button.label}: ${row.label}`}
									onClick={(event) => {
										button.run(event.currentTarget.closest("[data-adds]")!.parentElement!.querySelector<HTMLElement>(`[data-pick="${item.key}"]`))
										onDone()
									}}
									className="btn btn-sm"
								>
									{button.label}
								</button>
							))}
						</li>
					))}
				</ul>
			)}
		</li>
	)
}
