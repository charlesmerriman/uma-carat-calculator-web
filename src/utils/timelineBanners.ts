/**
 * The Timeline's banners, put back together after the download.
 *
 * A banner window on the Timeline nests its uma and support banners, and both
 * are also in the planner's lists, so the payload carried every one twice:
 * 42 KB of 209 KB (2026-12-30). `/calculator-data?timeline=refs` sends the id
 * and the little that only the Timeline's copy says; this joins the two when
 * the data arrives, so nothing past the download knows there were two shapes.
 *
 * An API older than the parameter ignores it and sends the banners nested, as
 * they always were. Those rows go through untouched.
 */
import type { BannerSupport, BannerTimelineForViewing, BannerUma, CalculatorData } from "../types"

interface BannerRef {
	id: number
	/** By card id, and only the ones an editor wrote. */
	recommendations: Record<string, string>
}

/** A window as `?timeline=refs` sends it. */
type TimelineRow = Omit<BannerTimelineForViewing, "banner_umas" | "banner_supports"> & {
	banner_uma_refs: (BannerRef & {
		/** Her umas' ids, in the Timeline's order. */
		umas: number[]
	})[]
	banner_support_refs: BannerRef[]
}

const byId = <T extends { id: number }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]))

/** The cards with this banner's words on them. Copies: the planner's lists hold the same objects. */
const withWords = <T extends { id: number }>(cards: T[], { recommendations }: BannerRef) =>
	cards.map((card) => ({ ...card, recommendation: recommendations[card.id] ?? "" }))

export function withTimelineBanners(data: CalculatorData): CalculatorData {
	const rows = data.banner_timeline_data as (BannerTimelineForViewing | TimelineRow)[]
	if (!rows.some((row) => "banner_uma_refs" in row)) return data

	const umaBanners = byId(data.banner_uma_data)
	const supportBanners = byId(data.banner_support_data)

	const umaBanner = (ref: TimelineRow["banner_uma_refs"][number]): BannerUma[] => {
		const banner = umaBanners.get(ref.id)
		if (!banner) return []
		const umas = byId(banner.umas)
		const inOrder = ref.umas.flatMap((id) => umas.get(id) ?? [])
		return [{ ...banner, umas: withWords(inOrder, ref) }]
	}
	const supportBanner = (ref: BannerRef): BannerSupport[] => {
		const banner = supportBanners.get(ref.id)
		if (!banner) return []
		return [{
			...banner,
			support_cards: withWords(banner.support_cards, ref),
			other_rate_ups: withWords(banner.other_rate_ups ?? [], ref),
		}]
	}

	return {
		...data,
		banner_timeline_data: rows.map((row) => {
			if (!("banner_uma_refs" in row)) return row
			const { banner_uma_refs, banner_support_refs, ...window } = row
			return {
				...window,
				banner_umas: banner_uma_refs.flatMap(umaBanner),
				banner_supports: banner_support_refs.flatMap(supportBanner),
			}
		}),
	}
}
