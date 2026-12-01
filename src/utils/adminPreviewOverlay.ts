/**
 * The catalogue as it would be with the open admin forms' unsaved values laid
 * over it (notes/admin-mode-plan.md, PR 13). Pure: CalculatorProvider calls it
 * in one memo while Admin view is on and something is being previewed, and
 * hands the result out in place of its own slices. Its STORED state is never
 * touched, so the plan's autosave (which watches only the player's own rows
 * and stats) cannot be armed by a preview.
 *
 * WHAT IS PREVIEWED: only keys a catalogue row already has, set straight from
 * the edit (a name, a picture's address, a purpose line, Recommended, free
 * pulls, a track detail). Never a date or an offset: those the server works
 * out, and "what this save changes" answers for them; a guess here would be a
 * second prediction engine.
 *
 * WHERE A RECORD SITS: its own slice, the Timeline's merged rows (by
 * `event_type`, since ids repeat across the three kinds), and, for a banner,
 * an uma or a card, inside the rows that nest it (`banner_umas`,
 * `banner_supports`, `umas`, `support_cards`). Nowhere else: a story event's
 * `umas` hold rows of their own, whose ids are not the uma's.
 *
 * Rows that change are copied; everything else keeps its identity, so a
 * component memoised on a slice redraws only when something in it moved.
 */

import type { BannerSupport, BannerUma } from "../types/banner"
import type { CalculatorContextType, OrganizedTimelineData } from "../types/calculator"
import type { RecordPreview } from "../services/adminPreviewStore"

type Values = Record<string, unknown>
type WithId = { id: number }

export type CatalogueSlices = Pick<
	CalculatorContextType,
	| "umaBannerData" | "supportBannerData" | "stepUpBannerData" | "gameEventsData" | "championsMeetingData"
	| "leagueOfHeroesData" | "organizedTimelineData" | "storyEventData" | "dailyLegendRaceData"
	| "anniversaryEventData" | "scenarioData"
>

/** A row with the preview's keys that it already has; the same row if nothing changes. */
export function patchRow<T extends WithId>(row: T, values: Values): T {
	let next: Record<string, unknown> | null = null
	for (const [key, value] of Object.entries(values)) {
		if (!(key in row)) continue
		const current = (row as Record<string, unknown>)[key]
		// A decimal crosses as text; the catalogue holds a number.
		const shown = typeof current === "number" && typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))
			? Number(value)
			: value
		if (current !== shown) {
			next ??= { ...row }
			next[key] = shown
		}
	}
	return (next as T | null) ?? row
}

function patchList<T extends WithId>(list: T[], values: Map<number, Values>): T[] {
	if (values.size === 0) return list
	let changed = false
	const out = list.map((row) => {
		const preview = values.get(row.id)
		if (!preview) return row
		const patched = patchRow(row, preview)
		if (patched !== row) changed = true
		return patched
	})
	return changed ? out : list
}

/** Each row's nested list (`key`) patched, then the rows themselves. */
function patchNested<T extends WithId, K extends keyof T>(list: T[], key: K, nested: Map<number, Values>, own: Map<number, Values>): T[] {
	let rows = list
	if (nested.size) {
		let changed = false
		const out = list.map((row) => {
			const inner = row[key] as unknown as WithId[] | undefined
			if (!Array.isArray(inner)) return row
			const patched = patchList(inner, nested)
			if (patched === inner) return row
			changed = true
			return { ...row, [key]: patched }
		})
		if (changed) rows = out
	}
	return patchList(rows, own)
}

const TIMELINE_TYPE: Record<string, string> = {
	bannertimeline: "banner_timeline",
	championsmeeting: "champions_meeting",
	leagueofheroes: "league_of_heroes",
}

export function overlayCatalogue(slices: CatalogueSlices, previews: ReadonlyMap<string, RecordPreview>): CatalogueSlices {
	const of = (resource: string) =>
		new Map([...previews.values()].filter((preview) => preview.resource === resource).map((preview) => [preview.id, preview.values]))
	const umas = of("uma")
	const cards = of("supportcard")
	const umaBanners = of("banneruma")
	const supportBanners = of("bannersupport")
	const withUmas = (list: BannerUma[]) => patchNested(list, "umas", umas, umaBanners)
	const withCards = (list: BannerSupport[]) => patchNested(list, "support_cards", cards, supportBanners)

	const timelineValues = new Map<string, Values>()
	for (const preview of previews.values()) {
		const type = TIMELINE_TYPE[preview.resource]
		if (type) timelineValues.set(`${type}:${preview.id}`, preview.values)
	}
	let timelineChanged = false
	const timeline = slices.organizedTimelineData.map((row) => {
		let next = row
		if (row.event_type === "banner_timeline") {
			const bannerUmas = withUmas(row.banner_umas)
			const bannerSupports = withCards(row.banner_supports)
			if (bannerUmas !== row.banner_umas || bannerSupports !== row.banner_supports) {
				next = { ...row, banner_umas: bannerUmas, banner_supports: bannerSupports }
			}
		}
		const own = timelineValues.get(`${row.event_type}:${row.id}`)
		if (own) next = patchRow(next, own)
		if (next !== row) timelineChanged = true
		return next
	}) as OrganizedTimelineData

	return {
		umaBannerData: withUmas(slices.umaBannerData),
		supportBannerData: withCards(slices.supportBannerData),
		stepUpBannerData: patchList(slices.stepUpBannerData, of("bannerstepup")),
		gameEventsData: patchList(slices.gameEventsData, of("gameevent")),
		championsMeetingData: patchList(slices.championsMeetingData, of("championsmeeting")),
		leagueOfHeroesData: patchList(slices.leagueOfHeroesData, of("leagueofheroes")),
		organizedTimelineData: timelineChanged ? timeline : slices.organizedTimelineData,
		storyEventData: patchList(slices.storyEventData, of("storyevent")),
		dailyLegendRaceData: patchList(slices.dailyLegendRaceData, of("dailylegendracerelease")),
		anniversaryEventData: patchList(slices.anniversaryEventData, of("anniversaryevent")),
		scenarioData: patchList(slices.scenarioData, of("scenario")),
	}
}
