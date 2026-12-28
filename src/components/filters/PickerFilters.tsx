/**
 * The filters of the card and uma pickers (PvpCardPicker, the Selectors page's
 * two), in three places of the dialog, so the list stays the main thing:
 *
 *   - PickerFiltersButton beside the search box, with how many of the folded
 *     filters are on;
 *   - PickerBar, always in view: a card's type and rarity, or an uma's distance
 *     and style, the picker's own switches, then Sort;
 *   - PickerPanel, the FIRST THING INSIDE the list's scroller: the rest, while
 *     open, then the active choices. In the scroller, so opening it on a phone
 *     never squeezes the list to nothing; it scrolls away with it.
 *
 * Nothing in the bar moves when a chip turns on or off, and the tokens come
 * under the panel, so a chip in it never slides from under the finger.
 *
 * The state is hooks/usePickerFilters.ts, the parts filterParts.tsx.
 */

import type { ReactNode } from "react"
import { RotateCcw } from "lucide-react"
import type { PickerFilters } from "../../hooks/usePickerFilters"
import { APTITUDE_GROUPS, OWNED_OPTIONS, STAR_OPTIONS, type AptitudeGroupId } from "../../utils/encyclopedia"
import { RARITY_PICKS, TYPE_PICKS } from "../../utils/encyclopediaFilters"
import { QUICK_APTITUDES, aptitudeColumns, withAptitudes } from "../../utils/pickerFilters"
import { Chips, EffectFact, EffectFilter, EffectSortSelect, FilterTokens, FiltersButton, MatchChips, PickChips, SortControl } from "./filterParts"

/** The panel's top edge and the bar's bottom one, or null before they are drawn. */
function panelPlace(panelId: string) {
	const panel = document.getElementById(panelId)
	const bar = panel?.closest("[role='dialog']")?.querySelector("[data-picker-bar]")
	if (!panel || !bar) return null
	const box = panel.getBoundingClientRect()
	const edge = bar.getBoundingClientRect().bottom
	return { panel, above: box.top < edge - 1, gone: box.height > 0 && box.bottom <= edge + 8 }
}

/** Back to the top of the list: a new order or a shorter list read from its middle says nothing. */
function backToTop(panelId: string) {
	const place = panelPlace(panelId)
	if (place?.above) place.panel.scrollIntoView({ block: "start" })
}

/** Any picker's state will do that folds a panel: the veteran windows' too (VeteranFilters.tsx). */
export function PickerFiltersButton({ filters }: { filters: Pick<PickerFilters, "panelId" | "open" | "folded" | "setOpen"> }) {
	const { panelId, open, folded, setOpen } = filters
	return (
		<FiltersButton
			expanded={open}
			controls={panelId}
			count={folded}
			onClick={() => {
				// Open but scrolled away: bring it back instead of folding it unseen.
				const unseen = open && panelPlace(panelId)?.gone
				if (!unseen) setOpen(!open)
				if (unseen || !open) backToTop(panelId)
			}}
		/>
	)
}

function AptitudeRow({ filters, group, bare }: { filters: PickerFilters; group: AptitudeGroupId; bare?: boolean }) {
	const row = APTITUDE_GROUPS.find((entry) => entry.id === group)
	if (!row) return null
	const { aptitudes } = filters.picks
	return (
		<PickChips
			label={row.label}
			short={row.short}
			options={row.keys}
			picks={aptitudes.filter((key) => aptitudeColumns(group).includes(key))}
			onChange={(next) => filters.change({ aptitudes: withAptitudes(aptitudes, group, next) })}
			even
			bare={bare}
		/>
	)
}

/** The always-visible line, whatever is on it: every chip and menu here changes what the list holds or its order. */
export function PickerBarLine({ panelId, children }: { panelId: string; children: ReactNode }) {
	return (
		<div
			className="pick-bar"
			data-picker-bar=""
			onClick={(click) => (click.target as Element).closest("button") && backToTop(panelId)}
			onChange={() => backToTop(panelId)}
		>
			{children}
		</div>
	)
}

/** `rarity` replaces the rarity row (the team builder's has its stand-in cards beside it); `children` are the picker's own switches. */
export function PickerBar({ filters, rarity, children }: { filters: PickerFilters; rarity?: ReactNode; children?: ReactNode }) {
	const { pool, picks, change, sorts, sort, effectType, offer, panelId, fixedRarity, hasAptitudes } = filters
	return (
		<PickerBarLine panelId={panelId}>
			{pool === "support" && (
				<PickChips label="Card type" options={TYPE_PICKS} picks={picks.types} onChange={(types) => change({ types })} bare />
			)}
			{pool === "support" && !fixedRarity && (rarity ?? <PickerRarity picks={picks.rarities} onChange={(rarities) => change({ rarities })} />)}
			{pool === "uma" && hasAptitudes && QUICK_APTITUDES.map((group) => <AptitudeRow key={group} filters={filters} group={group} bare />)}
			{children}
			<SortControl
				options={sorts}
				value={sort}
				onChange={(next) => change({ sort: next })}
				reversed={picks.reversed}
				onReverse={() => change({ reversed: !picks.reversed })}
				bare
			>
				{effectType && <EffectSortSelect options={offer.effects} value={String(effectType.type)} onChange={(effect) => change({ effect })} />}
			</SortControl>
		</PickerBarLine>
	)
}

/** The rarity chips. `stand` is a switch beside them, and `standing` when it, not a rarity, is what the list shows. */
export function PickerRarity({ picks, onChange, standing = false, stand }: {
	picks: PickerFilters["picks"]["rarities"]
	onChange: (picks: PickerFilters["picks"]["rarities"]) => void
	standing?: boolean
	stand?: ReactNode
}) {
	return (
		<PickChips<string>
			label="Rarity"
			options={RARITY_PICKS}
			// A pick with no chip of its own, so "All" isn't lit either.
			picks={standing ? ["stand-in"] : picks}
			onChange={(next) => onChange(next.filter((pick) => pick !== "stand-in") as typeof picks)}
			bare
			after={stand}
		/>
	)
}

/** A picker's own on/off switch in the bar ("Owned only"). `ring` draws the edge the guide's picks wear, its key. */
export function PickerSwitch({ label, on, onChange, ring = false }: { label: string; on: boolean; onChange: (on: boolean) => void; ring?: boolean }) {
	return (
		<button type="button" aria-pressed={on} onClick={() => onChange(!on)} className="enc-chip">
			{ring && <span className="h-3 w-3 shrink-0 rounded-sm ring-2 ring-inset ring-recommended" aria-hidden="true" />}
			{label}
		</button>
	)
}

export function PickerPanel({ filters }: { filters: PickerFilters }) {
	const { pool, picks, change, offer, tokens, open, panelId, showsOwned, hasAptitudes, hasEffects, fixedRarity, clear } = filters
	return (
		<div id={panelId} className="pick-panel">
			{open && (
				<div className="enc-filters">
					{pool === "support" ? (
						<>
							{hasEffects && (
								<EffectFilter
									picks={picks.effects}
									onChange={(effects) => change({ effects })}
									match={picks.effectMatch}
									onMatch={(effectMatch) => change({ effectMatch })}
								/>
							)}
							{offer.golds.length > 0 && <PickChips label="Gold skill" options={offer.golds} picks={picks.golds} onChange={(golds) => change({ golds })} />}
						</>
					) : (
						<>
							{hasAptitudes && <AptitudeRow filters={filters} group="surface" />}
							{!fixedRarity && <PickChips label="Stars" options={STAR_OPTIONS} picks={picks.stars} onChange={(stars) => change({ stars })} />}
							{offer.growth.length > 0 && (
								<PickChips
									label="Growth"
									options={offer.growth}
									picks={picks.growth}
									onChange={(growth) => change({ growth })}
									after={picks.growth.length > 1 && (
										<MatchChips label="Match growth" value={picks.growthMatch} onChange={(growthMatch) => change({ growthMatch })} />
									)}
								/>
							)}
						</>
					)}
					{offer.years.length > 0 && <PickChips label="Released" options={offer.years} picks={picks.years} onChange={(years) => change({ years })} />}
					{showsOwned && <Chips label="Collection" options={OWNED_OPTIONS} value={picks.owned} onChange={(owned) => change({ owned })} />}
				</div>
			)}
			<FilterTokens
				tokens={tokens}
				end={<ResetButton onReset={clear} />}
			/>
		</div>
	)
}

/** What a tile says of what the list is sorted by, under its name. */
export function PickerFact({ fact }: { fact: ReturnType<PickerFilters["fact"]> }) {
	if (!fact) return null
	return <span className="enc-tile__effect">{"text" in fact ? fact.text : <EffectFact {...fact} />}</span>
}

/** The list when nothing is left. `onReset` turns every filter off; leave it out when none is on. */
export function PickerEmpty({ searching, onReset }: { searching: boolean; onReset?: () => void }) {
	return (
		<div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-gray-400">
			<p>{searching ? "Nothing matches that search." : "Nothing matches these filters."}</p>
			{onReset && <ResetButton onReset={onReset} />}
		</div>
	)
}

function ResetButton({ onReset }: { onReset: () => void }) {
	return (
		<button type="button" className="enc-reset" onClick={onReset}>
			<RotateCcw aria-hidden="true" />
			Reset filters
		</button>
	)
}
