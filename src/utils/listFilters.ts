/**
 * The matching behind a list's filters, with no React and nothing about any one
 * list, so every list and picker filters by the same rules (the Encyclopedia's
 * three lists, and the card and uma pickers). The controls that draw them are
 * components/filters/filterParts.tsx; a list's address is utils/listAddress.ts.
 *
 * THE RULE: several picks in one filter mean ANY of them, and several filters
 * mean ALL of them ("a Speed or Wit card that is an SSR"). An entry with one
 * value per filter (a card's type) can only work that way. An entry that holds
 * SEVERAL values at once (a card's effects, an uma's growth, a skill's
 * conditions) lets the reader choose, and starts at "all": most cards have most
 * effects, so "any of Race Bonus or Fan Bonus" would keep nearly every card.
 */

/** Must an entry hold every pick, or is one of them enough? */
export type Match = "all" | "any"

export const MATCH_OPTIONS: { value: Match; label: string }[] = [
	{ value: "all", label: "All of them" },
	{ value: "any", label: "Any of them" },
]

/** One value per entry: nothing picked passes everything, else any pick does. */
export function matchesPick<T>(picks: readonly T[], value: T): boolean {
	return picks.length === 0 || picks.includes(value)
}

/** Several values per entry: nothing picked passes everything. */
export function holdsPicks<T>(picks: readonly T[], held: readonly T[] | null | undefined, match: Match): boolean {
	if (picks.length === 0) return true
	const values = new Set(held ?? [])
	return match === "all" ? picks.every((pick) => values.has(pick)) : picks.some((pick) => values.has(pick))
}

/** `picks` with `value` turned on, or off when it was on. */
export function togglePick<T>(picks: readonly T[], value: T): T[] {
	return picks.includes(value) ? picks.filter((pick) => pick !== value) : [...picks, value]
}

/**
 * The picks a list still offers. A link can name one it doesn't (a year with
 * nothing in it, a kind the API doesn't send): it would empty the list with no
 * chip or token to say why, so it doesn't filter.
 */
export function knownPicks<T extends string>(options: readonly { value: T }[], picks: readonly T[]): T[] {
	return picks.filter((pick) => options.some((option) => option.value === pick))
}

/** One active choice, as something to read and to take off on its own (`FilterTokens` draws them). */
export interface FilterToken {
	/** Unique on the list: the filter, then the value ("type:speed"). */
	key: string
	label: string
	/** A picture drawn in the label's place, the label kept for a screen reader: a favorite's icon. */
	icon?: string
	remove: () => void
	/** A choice with a setting of its own, set on its token: the lowest grade an aptitude lets through ("Turf at least A"). */
	grade?: { column: string; value: string; onChange: (value: string) => void }
}

/**
 * A token per pick, in the order the filter lists its options, whatever order
 * they were picked in. `word` rewrites a label that would be ambiguous away
 * from its row ("Speed" the growth, beside "Speed" the type). A pick with no
 * option has no name to show, and isn't filtering either (`knownPicks`).
 */
export function pickTokens<T extends string>({ filter, options, picks, onChange, word = (label) => label }: {
	filter: string
	options: readonly { value: T; label: string }[]
	picks: readonly T[]
	onChange: (picks: T[]) => void
	word?: (label: string) => string
}): FilterToken[] {
	return options.filter((option) => picks.includes(option.value)).map((option) => ({
		key: `${filter}:${option.value}`,
		label: word(option.label),
		remove: () => onChange(picks.filter((pick) => pick !== option.value)),
	}))
}

/** The token of a filter that holds one choice (Where, Collection): none while it is at `none`. */
export function choiceTokens<T extends string>({ filter, options, value, none, onChange }: {
	filter: string
	options: readonly { value: T; label: string }[]
	value: T
	none: T
	onChange: (value: T) => void
}): FilterToken[] {
	const option = value === none ? undefined : options.find((entry) => entry.value === value)
	return option ? [{ key: `${filter}:${option.value}`, label: option.label, remove: () => onChange(none) }] : []
}
