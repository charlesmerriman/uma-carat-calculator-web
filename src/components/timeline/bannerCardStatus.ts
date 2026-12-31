import { bannerKey, type BannerKey } from "../../utils/bannerHelpers"
import type { BannerSupport, BannerUma } from "../../types"
import type { BannerWindowGroup } from "./timelineShared"

/**
 * What a feature panel's one button can say: the banner can be staged, is
 * already staged or in the calculator, or has ended. Written to the button as
 * `data-status` (the `tl-stage` hook), so a theme can paint each state.
 */
export type BannerCardStatus = "available" | "planned" | "staged" | "expired"

export function getBannerCardStatus(
	hasBanner: boolean,
	expired: boolean,
	planned: boolean,
	staged: boolean
): BannerCardStatus {
	if (!hasBanner || expired) return "expired"
	if (planned) return "planned"
	if (staged) return "staged"
	return "available"
}

export function getBannerStatusLabel(status: BannerCardStatus): string {
	if (status === "planned") return "Already in calculator"
	if (status === "staged") return "Already staged"
	if (status === "expired") return "Banner ended"
	return "Stage banner"
}

/** The same states on a compact row's button, where the banner's names are beside it. */
export function getBannerStatusShortLabel(status: BannerCardStatus): string {
	if (status === "planned") return "In calculator"
	if (status === "staged") return "Staged"
	if (status === "expired") return "Ended"
	return "Stage"
}

/**
 * Which of a window's banners are staged or in the plan, as one line of text:
 * "uma:12:planned support:4:staged", or "" for none.
 *
 * Text, and not the lists it comes from, because a card draws again when a prop
 * is a different value (memo, TimelineRowView.tsx). The lists are new after
 * every press of a Stage button; a card's own text changes only when one of its
 * own banners does.
 */
export function stageMarks(
	group: Pick<BannerWindowGroup, "banners">,
	planned: ReadonlySet<BannerKey>,
	staged: ReadonlySet<BannerKey>
): string {
	const keys = group.banners.flatMap((window) => [
		...window.banner_umas.map((banner) => bannerKey("Uma", banner.id)),
		...window.banner_supports.map((banner) => bannerKey("Support", banner.id)),
	])
	return keys
		.flatMap((key) => (planned.has(key) ? `${key}:planned` : staged.has(key) ? `${key}:staged` : []))
		.join(" ")
}

/** One side of a window (its uma banner or its support banner) against the plan and the clock. */
export function windowSideStatus(
	type: "Uma" | "Support",
	banner: BannerUma | BannerSupport | undefined,
	endDate: string,
	today: Date,
	marks: string
): BannerCardStatus {
	if (!banner) return "expired"
	const key = bannerKey(type, banner.id)
	const marked = marks.split(" ")
	return getBannerCardStatus(
		true,
		new Date(endDate) <= today,
		marked.includes(`${key}:planned`),
		marked.includes(`${key}:staged`)
	)
}

export function getBannerStatusClasses(status: BannerCardStatus): string {
	if (status === "available") return "border-brand text-brand hover:bg-brand/10"
	if (status === "planned" || status === "staged") return "border-gray-600 text-gray-300"
	return "border-gray-600 text-gray-500"
}
