/**
 * A plan's card picker: the team builder's (PvpCardPicker) in the game's
 * skin, with what Team Trials adds to it (notes/team-trials-plan-3.md, items
 * 4 and 5, the team 2026-12-18). Its own file so the plan column only opens
 * it, and the PvP pickers stay as they are.
 *
 *   - WHICH CARDS, under the header: Global only, By her release, All
 *     (utils/teamTrialsCards.ts cardPasses, on utils/globalAvailability.ts).
 *     "By her release" is the default: for an uma out on Global it lists
 *     what Global has now (the same as Global only), and for one coming it
 *     adds the cards out by her first Global date. With no date for her yet
 *     it can't be read, so it isn't offered and the list starts on Global only. A card not out
 *     carries the uma list's tag (availabilityTag): when it comes out, or
 *     JP only.
 *   - GOLD SKILLS under each card's name (cardGolds): the skill's icon and
 *     name. A card not out on Global has no skill links in the catalogue, so
 *     it shows none (unknown, not "none"); the tile's book opens its card,
 *     whose skills come from its Encyclopedia page. `CardGolds` is also the
 *     deck's: a chosen card carries the same chips over its art.
 *   - THE BOOK on each tile (`pageLinks`): a plan saves every edit, so
 *     leaving for the Encyclopedia loses nothing, the rule that gates it.
 *
 * The deck rules are PvP's own (cardBlockReason): a card twice, her own
 * card, two of one uma; the server checks the same.
 *
 * Inside the /app loading gate: it reads the clock and the banners.
 */

import { useMemo, useState } from "react"
import { useGlobalAvailability } from "../../hooks/useGlobalAvailability"
import type { CatalogueSkill, CatalogueUma } from "../../types/pvpTeam"
import type { TrialsPlannedRunner } from "../../types/teamTrials"
import { availabilityTag } from "../../utils/globalAvailability"
import { cardBlockReason } from "../../utils/pvpTeams"
import type { OwnedForPicker } from "../../utils/roster"
import { CARD_RELEASE_OPTIONS, cardGolds, cardPasses, umaReadyAt, type CardReleaseFilter } from "../../utils/teamTrialsCards"
import type { TrialsBook } from "../../utils/teamTrialsLineup"
import { PvpCardPicker } from "../pvp/PvpCardPicker"
import type { DeckCatalogue } from "./PlannedRunnerColumn"

const NO_PICKS = new Set<number>()
/** Read only for an uma's letters; a support card has none. */
const NO_EVENT = { surface_type: "", distance: "", length: "" }

/**
 * The release filter last picked, kept until the page reloads (like the team
 * pickers' rarity and type). Null until one is picked: the default.
 */
let rememberedRelease: CardReleaseFilter | null = null

export function TrialsCardPicker({ book, runner, plan, slot, borrowed, title, cards, skillsById, owned, selectedId, onPick, onRemove, onClose }: {
	book: TrialsBook
	/** Her outfit: "By her release" reads her Global date. */
	runner: CatalogueUma
	plan: Pick<TrialsPlannedRunner, "uma" | "style" | "cards">
	slot: number
	/** The borrowed slot: a friend's card, so Owned only starts off there. */
	borrowed: boolean
	title: string
	cards: DeckCatalogue
	skillsById: Map<number, CatalogueSkill>
	owned: OwnedForPicker | null
	selectedId: number | null
	onPick: (id: number) => void
	onRemove?: () => void
	onClose: () => void
}) {
	// Each card's and her standing on Global, read at the clock of this opening.
	const global = useGlobalAvailability()
	const readyAt = umaReadyAt(global.uma(runner), global.releases.umas.get(runner.id), global.now)
	const [picked, setPicked] = useState<CardReleaseFilter | null>(rememberedRelease)
	// Her date unknown: "By her release" can't be read (and isn't offered), so it falls to Global only.
	const wanted = picked ?? "hers"
	const filter: CardReleaseFilter = wanted === "hers" && readyAt === null ? "global" : wanted
	const choose = (next: CardReleaseFilter) => {
		setPicked(next)
		rememberedRelease = next
	}
	const items = useMemo(
		() => cards.list.filter((card) => cardPasses(filter, global.card(card), global.releases.supports.get(card.id), readyAt)),
		[cards.list, filter, global, readyAt]
	)

	return (
		<PvpCardPicker
			pool="support"
			items={items}
			owned={owned}
			place={borrowed ? "borrow" : "card"}
			title={title}
			skillsById={skillsById}
			event={NO_EVENT}
			style={null}
			recommended={NO_PICKS}
			// The deck rules a PvP team's deck follows (the server checks the same: pvp_teams.check_deck).
			blockReason={(id) => cardBlockReason({ position: 0, uma: plan.uma, style: plan.style, cards: plan.cards }, slot, id, { umasById: book.umasById, cardsById: cards.byId })}
			noteFor={(id) => {
				// A card not out on Global: when it comes out (maybe predicted), or JP only.
				const card = cards.byId.get(id)
				return card ? availabilityTag(global.card(card), global.releases.supports.get(id), global.now) : null
			}}
			tileExtra={(id) => {
				const card = cards.byId.get(id)
				return card ? <CardGolds golds={cardGolds(card, skillsById)} /> : null
			}}
			tabs={<ReleaseSwitch value={filter} hers={readyAt !== null} onChange={choose} />}
			pageLinks
			selectedId={selectedId}
			onPick={onPick}
			onRemove={onRemove}
			skin="g-cards"
			onClose={onClose}
		/>
	)
}

/**
 * Global only, By her release, All: a segmented switch in the picker's own
 * look (its rarity switch's). With no Global date for her, "By her release"
 * can't be read and is left out (not drawn dimmed).
 */
function ReleaseSwitch({ value, hers, onChange }: { value: CardReleaseFilter; hers: boolean; onChange: (next: CardReleaseFilter) => void }) {
	return (
		<div className="flex w-fit gap-0.5 rounded-lg bg-gray-900/70 p-0.5" role="group" aria-label="Release">
			{CARD_RELEASE_OPTIONS.filter((option) => hers || option.value !== "hers").map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className={`rounded-md px-2.5 py-0.5 text-xs font-medium transition ${
						value === option.value ? "bg-gray-700 text-brand shadow-sm" : "text-gray-400 hover:bg-gray-800 hover:text-gray-100"
					}`}
				>
					{option.label}
				</button>
			))}
		</div>
	)
}

/**
 * A card's gold skills under its name: the game's icon and the name, on a light gold tint.
 * The plan's deck draws the same chips over a chosen card's art (PlannedRunnerColumn.tsx PlanKit).
 */
export function CardGolds({ golds }: { golds: CatalogueSkill[] }) {
	if (golds.length === 0) return null
	return (
		<span className="g-golds">
			{golds.map((skill) => (
				<span key={skill.id} className="g-gold" title={skill.description}>
					<span className="sr-only">Gold skill:</span>
					{skill.image && <img src={skill.image} alt="" loading="lazy" decoding="async" />}
					<span>{skill.name}</span>
				</span>
			))}
		</span>
	)
}
