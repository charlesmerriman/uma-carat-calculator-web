import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import type { BannerStepUp } from "../../types"
import { poolLabel } from "../../utils/paidBanner"

/**
 * One kind of paid banner on a campaign card, under its step-ups: each one's
 * picture, name, a line about it, and what it sells. Read-only, because only a
 * step-up has cards to pick. How much to buy is planned on the calculator.
 * ScoutList and StampList are the two.
 */
export const PaidBannerList = ({ title, Icon, banners, detail, sells }: {
	title: string
	Icon: LucideIcon
	banners: BannerStepUp[]
	/** The small line under the name; null for none. */
	detail: (banner: BannerStepUp) => ReactNode
	sells: (banner: BannerStepUp) => string
}) => {
	if (banners.length === 0) return null
	return (
		<div className="border-t border-gray-700 px-4 py-3">
			<h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-brand">
				<Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
				{title}
			</h4>
			{/* Two beside each other as the step-ups are, `grid-cols-1` for the same reason. */}
			<ul className={`grid grid-cols-1 gap-x-8 divide-y divide-gray-700/80 ${banners.length > 1 ? "md:grid-cols-2 md:divide-y-0" : ""}`}>
				{banners.map((banner) => {
					const line = detail(banner)
					return (
						<li key={banner.id} className="flex items-center gap-3 py-2">
							{/* One width for a picture and a chip, so every name starts on one line. */}
							<span className="flex h-11 w-11 shrink-0 items-center justify-center">
								{banner.image ? (
									<img src={banner.image} alt="" loading="lazy" className="h-11 w-auto object-contain" />
								) : (
									<span className="step-up-pool-chip text-sm font-bold leading-none text-step-up">{poolLabel(banner.card_type)}</span>
								)}
							</span>
							<span className="min-w-0 flex-1">
								<span className="block text-sm text-gray-200">{banner.name}</span>
								{line && <span className="block text-xs text-gray-400">{line}</span>}
							</span>
							<span className="shrink-0 text-sm font-semibold tabular-nums text-gray-100">{sells(banner)}</span>
						</li>
					)
				})}
			</ul>
		</div>
	)
}
