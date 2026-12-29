import { Ticket } from "lucide-react"
import type { BannerStepUp } from "../../types"
import { paidCountText, poolLabel, scoutGroups } from "../../utils/paidBanner"

/**
 * A campaign's guaranteed scouts, under its step-ups: each batch's name, how
 * many it sells and what each one gives cards from. Read-only, because a scout
 * has nothing to pick. How many to buy is planned on the calculator.
 */
export const ScoutList = ({ scouts }: { scouts: BannerStepUp[] }) => {
	if (scouts.length === 0) return null
	return (
		<div className="border-t border-gray-700 px-4 py-3">
			<h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-brand">
				<Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
				Paid scouts
			</h4>
			{/* Two beside each other as the step-ups are, `grid-cols-1` for the same reason. */}
			<ul className={`grid grid-cols-1 gap-x-8 divide-y divide-gray-700/80 ${scouts.length > 1 ? "md:grid-cols-2 md:divide-y-0" : ""}`}>
				{scouts.map((scout) => {
					const groups = scoutGroups(scout)
					return (
						<li key={scout.id} className="flex items-center gap-3 py-2">
							{/* One width for a picture and a chip, so every name starts on one line. */}
							<span className="flex h-11 w-11 shrink-0 items-center justify-center">
								{scout.image ? (
									<img src={scout.image} alt="" loading="lazy" className="h-11 w-auto object-contain" />
								) : (
									<span className="step-up-pool-chip text-sm font-bold leading-none text-step-up">{poolLabel(scout.card_type)}</span>
								)}
							</span>
							<span className="min-w-0 flex-1">
								<span className="block text-sm text-gray-200">{scout.name}</span>
								{groups.length > 0 && <span className="block text-xs text-gray-400">{groups.join(", ")}</span>}
							</span>
							<span className="shrink-0 text-sm font-semibold tabular-nums text-gray-100">{paidCountText(scout.banner_count, scout)}</span>
						</li>
					)
				})}
			</ul>
		</div>
	)
}
