/**
 * The yearly spend a pull plan's author typed (notes/yearly-spend-plan.md): the
 * range filter's slider, and the box the amount is typed in. Pure, so it has
 * plain tests; components/community-plans/SpendRange.tsx and SpendControl.tsx
 * draw it.
 *
 * THE SLIDER MOVES BY STOP, never by dollar. Its stops come from the API
 * (plan_gallery.SPEND_STOPS) and sit evenly on the track, so $0 to $350 gets
 * half of it. A thumb is a position in that list. Resting at either end is no
 * limit at all on that side, and the last stop means "or more":
 *
 *   thumbs             the filter          reads
 *   $0 and the end     none                Any
 *   $0 and $0          at most 0           $0
 *   $100 and $1,000    100 to 1000         $100 to $1,000
 *   $5,000 and the end at least 5000       $5,000 or more
 *
 * With either limit set the API leaves out a plan that says no amount, so
 * "none" and "from $0" are not the same thing: the first is what an untouched
 * slider means.
 */

import { formatUsd } from "./formatCurrency"

export interface SpendLimits {
	spendMin: number | null
	spendMax: number | null
}

/** The two thumbs, as positions in the list of stops. */
export type SpendThumbs = [low: number, high: number]

/** Where the thumbs rest for these limits. A limit between two stops (a link
 * from before the stops changed) rests on the one just outside it. */
export function thumbsFor(stops: readonly number[], { spendMin, spendMax }: SpendLimits): SpendThumbs {
	const last = stops.length - 1
	const low = spendMin === null ? 0 : Math.max(stops.filter((stop) => stop <= spendMin).length - 1, 0)
	const above = spendMax === null ? -1 : stops.findIndex((stop) => stop >= spendMax)
	return [low, Math.max(above === -1 ? last : above, low)]
}

export function limitsFor(stops: readonly number[], [low, high]: SpendThumbs): SpendLimits {
	return { spendMin: low === 0 ? null : stops[low], spendMax: high === stops.length - 1 ? null : stops[high] }
}

/** One thumb moved to `to`. They can meet, never cross. */
export function moveThumb([low, high]: SpendThumbs, which: "low" | "high", to: number): SpendThumbs {
	return which === "low" ? [Math.min(to, high), high] : [low, Math.max(to, low)]
}

/** "Any", "$0", "$100 to $1,000", "$5,000 or more". */
export function spendRangeLabel({ spendMin, spendMax }: SpendLimits): string {
	if (spendMin === null && spendMax === null) return "Any"
	const from = spendMin ?? 0
	if (spendMax === null) return `${formatUsd(from)} or more`
	return from === spendMax ? formatUsd(from) : `${formatUsd(from)} to ${formatUsd(spendMax)}`
}

/** "$120 a year": the tag on a plan's row, and the author's button. */
export function yearlySpendLabel(amount: number): string {
	return `${formatUsd(amount)} a year`
}

/** What the box keeps of what is typed: "$1,200" becomes "1200". A point
 * stays, so "119.88" is refused by the API and never read as 11988. */
export function cleanSpendText(text: string): string {
	return text.replace(/[$,\s]/g, "")
}

/** The box as the API takes it: a number, null for an empty box, and anything
 * else as typed, for the API to refuse in its own words. */
export function typedSpend(text: string): number | string | null {
	if (text === "") return null
	return /^\d+$/.test(text) ? Number(text) : text
}
