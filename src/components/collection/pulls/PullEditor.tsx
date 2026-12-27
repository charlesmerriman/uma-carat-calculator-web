/**
 * One banner's form, in the panel under its line of tiles: how many pulls, how they were paid
 * for, and the cards got. Nothing is saved until Save, and then the whole
 * record at once.
 *
 * What it asks depends on the banner: four counts on an ordinary one, tickets
 * on a ticket scout, a switch on a paid one (it sells a single ten-pull), and
 * only the card on a selector.
 */

import { useState, type ReactNode } from "react"
import { Loader2, Minus, Plus, Search } from "lucide-react"
import { NumberField } from "../../NumberField"
import { ToggleSwitch } from "../../ToggleSwitch"
import { CountStepper } from "../../carat-calculator/CountStepper"
import { DANGER_BUTTON, PRIMARY_BUTTON, SECONDARY_BUTTON } from "../../pvp/gallery/galleryStyles"
import { useCharacterNicknames } from "../../../hooks/useCharacterNicknames"
import { nicknamesOf } from "../../../utils/characterNicknames"
import { nameMatches } from "../../../utils/searchText"
import { pulledSoFarSteps, ticketSteps } from "../../../utils/countChips"
import {
	CARD_COPIES_MAX,
	PAID_PULLS,
	PULL_CARDS_MAX,
	PULL_COUNT_MAX,
	caratsSpent,
	totalPulls,
	withCard,
	type PullBanner,
	type PullCard,
} from "../../../utils/pullHistory"
import type { PullCounts, PulledCard, PullRecordContent } from "../../../types/pullRecord"
import { PullCardArt } from "./PullCardArt"

const LABEL = "text-xs font-semibold text-gray-300"
/** A search lists this many: past it, another letter is quicker than scrolling. */
const RESULTS_MAX = 12

/** The counts a banner takes, in the order the game spends them. */
function countsOf(row: PullBanner): Array<{ key: keyof PullCounts; label: string }> {
	if (row.kind === "ticket") return [{ key: "ticket_pulls", label: "Tickets" }]
	return [
		{ key: "full_price_pulls", label: "Full price" },
		{ key: "daily_pulls", label: "Daily" },
		{ key: "free_pulls", label: "Free" },
		{ key: "ticket_pulls", label: "Tickets" },
	]
}

const FULL_PRICE_STEPS = pulledSoFarSteps(PULL_COUNT_MAX)
const OTHER_STEPS = ticketSteps(PULL_COUNT_MAX)

function CountField({ label, value, coarse, onChange }: { label: string; value: number; coarse: boolean; onChange: (value: number) => void }) {
	const steps = coarse ? FULL_PRICE_STEPS : OTHER_STEPS
	const set = (next: number) => onChange(Math.min(next, PULL_COUNT_MAX))
	return (
		<div className="flex flex-col gap-1">
			<span className={LABEL}>{label}</span>
			<CountStepper value={value} onChange={set} chips={steps.chips} label={label} roomy>
				<NumberField value={value} onChange={set} {...steps.arrows} className="pull-input pull-input--neutral w-full sm:w-20" ariaLabel={label} />
			</CountStepper>
		</div>
	)
}

/** − n + on a card's copies. */
function Copies({ label, name, value, onChange }: { label?: string; name: string; value: number; onChange: (value: number) => void }) {
	const button = "flex h-9 w-9 items-center justify-center rounded-md text-gray-200 hover:bg-gray-700 disabled:text-gray-600 disabled:hover:bg-transparent"
	const what = `${name}, ${(label ?? "Copies").toLowerCase()}`
	return (
		<span className="flex flex-col gap-1">
			{label && <span className="text-[11px] text-gray-300">{label}</span>}
			<span role="group" aria-label={what} className="inline-flex items-center rounded-lg border border-gray-600 bg-gray-900/50">
				<button type="button" aria-label={`${what}: one fewer`} disabled={value <= 0} onClick={() => onChange(value - 1)} className={button}>
					<Minus className="h-4 w-4" />
				</button>
				<span className="min-w-7 text-center text-sm font-bold tabular-nums text-gray-100" aria-live="polite">
					{value}
				</span>
				<button type="button" aria-label={`${what}: one more`} disabled={value >= CARD_COPIES_MAX} onClick={() => onChange(value + 1)} className={button}>
					<Plus className="h-4 w-4" />
				</button>
			</span>
		</span>
	)
}

/** A card to add: a tap gives it one pulled copy. */
function CardTile({ card, tag, full, onAdd }: { card: PullCard; tag?: string; full: boolean; onAdd: () => void }) {
	const title = card.kind === "card" ? card.card.title : ""
	return (
		<button
			type="button"
			aria-label={`Add ${card.name}${title ? ` (${title})` : ""}`}
			title={[card.name, title].filter(Boolean).join(" · ")}
			disabled={full}
			onClick={onAdd}
			className="flex min-w-0 items-center gap-2 rounded-lg border border-gray-600 bg-gray-700/40 p-1.5 pr-2.5 text-left transition not-disabled:hover:border-brand"
		>
			<PullCardArt card={card} size="small" />
			<span className="min-w-0 flex-1">
				<span className="block truncate text-xs font-semibold text-gray-100">{card.name}</span>
				{(tag ?? title) && <span className="block truncate text-[11px] text-gray-300">{tag ?? title}</span>}
			</span>
			<Plus className="h-4 w-4 shrink-0 text-gray-300" aria-hidden="true" />
		</button>
	)
}

const TILES = "grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]"

function CardPicker({ row, cards, cardsById, planned, offered, onChange }: {
	row: PullBanner
	cards: PulledCard[]
	cardsById: ReadonlyMap<number, PullCard>
	/** The pick planned for this selector, by game id: offered first, saved only if tapped. */
	planned: number | null
	/** What the search looks through (utils/pullHistory.ts cardsOutBy). */
	offered: PullCard[]
	onChange: (cards: PulledCard[]) => void
}) {
	const [query, setQuery] = useState("")
	const nicknames = useCharacterNicknames()
	const held = new Set(cards.map((each) => each.card))
	const full = cards.length >= PULL_CARDS_MAX
	// The 200-pull exchange: only an ordinary banner has one.
	const exchanges = row.kind === "rate_up" || row.kind === "other"
	const add = (gameId: number) => onChange(withCard(cards, gameId, { pulled: 1 }))
	const firstIds = planned === null ? row.featured : [planned, ...row.featured]
	const first = firstIds.flatMap((id) => (held.has(id) ? [] : (cardsById.get(id) ?? [])))
	const found = query.trim()
		? offered
				.filter((each) => {
					if (held.has(each.gameId)) return false
					const { character_id: character } = each.kind === "uma" ? each.uma : each.card
					return nameMatches(query, each.name, ...nicknamesOf(character, nicknames)) || (each.kind === "card" && nameMatches(query, each.card.title))
				})
				.slice(0, RESULTS_MAX)
		: []
	return (
		<div className="flex flex-col gap-2.5">
			{cards.length > 0 && (
				<ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,25rem),1fr))] gap-2">
					{cards.map(({ card, pulled, exchanged }) => {
						const known = cardsById.get(card)
						const name = known?.name ?? `Card ${card}`
						return (
							<li key={card} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-edge px-3 py-2.5">
								<PullCardArt card={known} size="large" />
								<span className="min-w-0 flex-[1_1_5.5rem]">
									<span className="block text-sm font-semibold leading-tight text-gray-100">{name}</span>
									{known?.kind === "card" && known.card.title && <span className="block truncate text-xs text-gray-300">{known.card.title}</span>}
								</span>
								<span className="flex gap-3">
									<Copies label={exchanges ? "Pulled" : undefined} name={name} value={pulled} onChange={(value) => onChange(withCard(cards, card, { pulled: value }))} />
									{(exchanges || exchanged > 0) && (
										<Copies label="Exchanged" name={name} value={exchanged} onChange={(value) => onChange(withCard(cards, card, { exchanged: value }))} />
									)}
								</span>
							</li>
						)
					})}
				</ul>
			)}
			{first.length > 0 && (
				<div className={TILES}>
					{first.map((card) => (
						<CardTile key={card.gameId} card={card} tag={card.gameId === planned ? "Planned pick" : undefined} full={full} onAdd={() => add(card.gameId)} />
					))}
				</div>
			)}
			<label className="relative w-full sm:max-w-xs">
				<span className="sr-only">Add a card by name</span>
				<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
				<input
					type="search"
					value={query}
					disabled={full}
					onChange={(change) => setQuery(change.target.value)}
					placeholder={row.cardType === "uma" ? "Add an uma" : "Add a support card"}
					className="min-h-11 w-full rounded-lg border border-gray-600 bg-gray-800 pl-9 pr-2.5 text-sm text-gray-100 focus:border-brand focus:outline-none sm:min-h-9"
				/>
			</label>
			{found.length > 0 && (
				<div className={TILES}>
					{found.map((card) => (
						<CardTile
							key={card.gameId}
							card={card}
							full={full}
							onAdd={() => {
								add(card.gameId)
								setQuery("")
							}}
						/>
					))}
				</div>
			)}
			{query.trim() && found.length === 0 && <p className="text-sm text-gray-300">Nothing matches.</p>}
		</div>
	)
}

export function PullEditor({ row, draft, charged, cardsById, planned, offered, recorded, changed, busy, onCount, onChange, onSave, onCancel, onRemove }: {
	row: PullBanner
	draft: PullRecordContent
	/** What the game charged for these counts, when a file said. */
	charged: number | null
	cardsById: ReadonlyMap<number, PullCard>
	planned: number | null
	offered: PullCard[]
	/** Whether there is a saved record to remove. */
	recorded: boolean
	/** Whether Save would change anything. */
	changed: boolean
	busy: boolean
	/** One of the four counts was typed (PullsTab holds a total that came from the planner). */
	onCount: (key: keyof PullCounts, value: number) => void
	onChange: (draft: PullRecordContent) => void
	onSave: () => void
	onCancel: () => void
	onRemove: () => void
}) {
	const [removing, setRemoving] = useState(false)
	const pulls = totalPulls(draft)
	const carats = charged ?? caratsSpent(draft, row)
	let counts: ReactNode = null
	if (row.kind === "paid_once") {
		counts = (
			<div className="flex min-h-11 items-center gap-3">
				<ToggleSwitch
					checked={draft.full_price_pulls > 0}
					onChange={(bought) => onChange({ ...draft, full_price_pulls: bought ? PAID_PULLS : 0 })}
					ariaLabel="Pulled"
				/>
				<span className="text-sm font-semibold text-gray-100" aria-hidden="true">
					Pulled
				</span>
			</div>
		)
	} else if (row.kind !== "selector") {
		counts = (
			<div className="grid grid-cols-4 gap-2 sm:flex sm:gap-3">
				{countsOf(row).map(({ key, label }) => (
					<CountField key={key} label={label} value={draft[key]} coarse={key === "full_price_pulls"} onChange={(value) => onCount(key, value)} />
				))}
			</div>
		)
	}
	return (
		<div className="flex flex-col gap-4 p-3 sm:p-4">
			{/* From sm several tiles share a line, so the form says whose it is. On a phone it hangs right under its own. */}
			<h3 className="font-display hidden text-lg font-bold leading-tight text-gray-100 sm:block">{row.name}</h3>
			<div className={counts ? "grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-8" : ""}>
				{counts && (
					<div className="flex flex-col gap-2">
						{counts}
						{/* A ticket scout has the one number, right above this. */}
						{pulls > 0 && row.kind !== "ticket" && (
							<span className="text-sm font-semibold tabular-nums text-gray-200">
								{pulls.toLocaleString("en-US")} {pulls === 1 ? "pull" : "pulls"}
								{carats > 0 && ` · ${carats.toLocaleString("en-US")} carats`}
							</span>
						)}
					</div>
				)}
				<CardPicker row={row} cards={draft.cards} cardsById={cardsById} planned={planned} offered={offered} onChange={(cards) => onChange({ ...draft, cards })} />
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<button type="button" className={PRIMARY_BUTTON} disabled={busy || !changed} onClick={onSave}>
					{busy && <Loader2 className="h-4 w-4 animate-spin" />}
					Save
				</button>
				<button type="button" className={SECONDARY_BUTTON} onClick={onCancel}>
					Cancel
				</button>
				{recorded && (
					<span className="ml-auto flex items-center gap-2">
						{removing ? (
							<>
								<span className="text-sm text-gray-200">Remove this record?</span>
								<button type="button" className={DANGER_BUTTON} disabled={busy} onClick={onRemove}>
									Remove
								</button>
								<button type="button" className={SECONDARY_BUTTON} onClick={() => setRemoving(false)}>
									Keep
								</button>
							</>
						) : (
							<button type="button" className="min-h-9 px-1 text-sm font-semibold text-highlight hover:underline" onClick={() => setRemoving(true)}>
								Remove
							</button>
						)}
					</span>
				)}
			</div>
		</div>
	)
}
