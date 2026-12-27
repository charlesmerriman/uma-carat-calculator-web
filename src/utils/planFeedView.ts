/**
 * Community plans' view in the address: sort, Top's window and the filters as
 * query parameters (`?sort=new&spend_min=100&strategy=front,pace`),
 * so a filtered list can be linked. Pure, so it has plain tests; the page
 * (components/community-plans/CommunityPlansPage.tsx) reads and writes it.
 *
 * An unknown value is no value, as on the server (views/plan_gallery.py), and
 * a default is left out of the address, so a plain visit has a plain address.
 */

import type { PlanFilters as Filters, PlanSort, PlanSticker, PlanStrategy, PlanSweat, PlanWindow } from "../types/gallery"

export interface PlanView {
	sort: PlanSort
	window: PlanWindow
	filters: Filters
}

/** The server's default window (plan_gallery.DEFAULT_WINDOW). */
const DEFAULT_WINDOW: PlanWindow = "week"
const STRATEGIES: readonly PlanStrategy[] = ["front", "pace", "late", "end"]
const SWEAT: readonly PlanSweat[] = ["casual", "semi_comp", "comp", "no_life"]
const STICKERS: readonly PlanSticker[] = ["advice", "plan_guide", "oshi"]

/**
 * The view's parameters; `post` is not one (it is a place, not a view).
 * `spending` held one of the five labels the amounts replaced: never read, but
 * still listed, so an old link opens unfiltered and the parameter goes with
 * the next change.
 */
export const VIEW_PARAMS = ["sort", "window", "range", "strategy", "spend_min", "spend_max", "spending", "sweat", "sticker"] as const
export const REMEMBER_KEY = "community-plans-view"

const pick = <T extends string>(allowed: readonly T[], value: string | null): T | null =>
	allowed.includes(value as T) ? (value as T) : null

/** A limit in whole dollars, or null for none or for anything that isn't one. */
const dollars = (value: string | null): number | null => (value !== null && /^\d{1,6}$/.test(value) ? Number(value) : null)

/** The spending limits the address asks for. "From $0" is an untouched slider, and a crossed pair is no pair. */
function readSpend(params: URLSearchParams): Pick<Filters, "spendMin" | "spendMax"> {
	const spendMin = dollars(params.get("spend_min")) || null
	const spendMax = dollars(params.get("spend_max"))
	return spendMin !== null && spendMax !== null && spendMin > spendMax ? { spendMin: null, spendMax: null } : { spendMin, spendMax }
}

/** The view the address asks for. An unknown value is no value, as on the server. */
export function readView(params: URLSearchParams): PlanView {
	const range = Number(params.get("range"))
	return {
		sort: params.get("sort") === "new" ? "new" : "top",
		window: pick(["day", "week", "month", "all"], params.get("window")) ?? DEFAULT_WINDOW,
		filters: {
			range: Number.isInteger(range) && range > 0 ? range : null,
			strategies: STRATEGIES.filter((style) => (params.get("strategy") ?? "").split(",").includes(style)),
			...readSpend(params),
			sweat: pick(SWEAT, params.get("sweat")),
			sticker: pick(STICKERS, params.get("sticker")),
		},
	}
}

/** `params` with the view written into it; defaults are left out, so a plain visit has a plain address. */
export function writeView(params: URLSearchParams, view: PlanView): URLSearchParams {
	const next = new URLSearchParams(params)
	for (const key of VIEW_PARAMS) next.delete(key)
	if (view.sort === "new") next.set("sort", "new")
	else if (view.window !== DEFAULT_WINDOW) next.set("window", view.window)
	if (view.filters.range !== null) next.set("range", String(view.filters.range))
	if (view.filters.strategies.length) next.set("strategy", view.filters.strategies.join(","))
	// Against null, never truthiness: "at most $0" is a real limit.
	if (view.filters.spendMin !== null) next.set("spend_min", String(view.filters.spendMin))
	if (view.filters.spendMax !== null) next.set("spend_max", String(view.filters.spendMax))
	if (view.filters.sweat) next.set("sweat", view.filters.sweat)
	if (view.filters.sticker) next.set("sticker", view.filters.sticker)
	return next
}

/** How many are set: the "Filters (2)" button's number. */
export function filtersSet(filters: Filters): number {
	return [filters.range !== null, filters.strategies.length > 0, filters.spendMin !== null || filters.spendMax !== null, filters.sweat !== null, filters.sticker !== null].filter(Boolean)
		.length
}
