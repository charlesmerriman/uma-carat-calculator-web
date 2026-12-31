import type { AnniversaryEvent, BannerSupport, BannerUma } from "../types"

export interface CampaignPicture {
	src: string
	/** Its small copy (utils/smallArt). A banner's picture has none: it is light already. */
	small: string | null
}

/**
 * A campaign's picture: its own, or, for one with none uploaded, the picture of
 * the banner it opens with (its main part's, the one its purchases are dated by).
 * Null only when no part of it has a picture either.
 */
export function campaignArtReader(
	umaBannerData: BannerUma[],
	supportBannerData: BannerSupport[]
): (event: AnniversaryEvent) => CampaignPicture | null {
	const windows = new Map(
		[...umaBannerData, ...supportBannerData].map((row) => [row.banner_timeline.id, row.banner_timeline])
	)
	return (event) => {
		if (event.image) return { src: event.image, small: event.image_small ?? null }
		const parts = [...event.banner_parts]
			.sort((a, b) => a.part_number - b.part_number)
			.flatMap((part) => windows.get(part.banner_timeline) ?? [])
		const main = parts.find((part) => part.start_date === event.main_start_date)
		const src = main?.image ?? parts.find((part) => part.image)?.image
		return src ? { src, small: null } : null
	}
}
