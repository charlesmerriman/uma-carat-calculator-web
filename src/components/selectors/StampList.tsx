import type { BannerStepUp } from "../../types"
import { guaranteedCardsText, poolLabel } from "../../utils/paidBanner"
import { STAMP_SHEETS } from "../../utils/stampBanner"

/**
 * What the three sheets give besides the SSRs, all of them filled. The same on
 * all four Stamp Banners in the game's file (gacha_stampsheet_reward), and no
 * carats among it, so the plan's balances never needed it. Listed, never
 * counted: the shards and the books depend on luck.
 */
const REWARDS = [
	"20 SSR shards",
	// 120 Books, 60 Textbooks, 120 Rare Books and 60 Rare Textbooks.
	"360 hint books",
	"600 Dream Glimmers",
	"45,000 Friend Points",
	"9,000,000 Monies",
]

/** A campaign's Stamp Banners: the game's picture, the guaranteed cards, and the stamp sheets' rewards. */
export const StampList = ({ stamps }: { stamps: BannerStepUp[] }) => {
	if (stamps.length === 0) return null
	return (
		<div className="border-t border-gray-700 px-3 py-3 sm:px-4">
			<h4 className="card-heading mb-2">Stamp Banner</h4>
			<ul className="flex flex-col gap-3">
				{stamps.map((stamp) => {
					const picture = stamp.game_banners?.find((game) => game.image)?.image
					return (
						<li key={stamp.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
							{picture ? (
								<img src={picture} alt="" width={696} height={256} loading="lazy" decoding="async" className="h-auto w-56 shrink-0 max-sm:w-full" />
							) : stamp.image ? (
								<img src={stamp.image} alt="" loading="lazy" decoding="async" className="h-11 w-auto shrink-0 object-contain" />
							) : (
								<span className="step-up-pool-chip shrink-0 text-sm font-bold leading-none text-step-up">{poolLabel(stamp.card_type)}</span>
							)}
							<span className="min-w-0 flex-1 basis-60">
								<span className="flex flex-wrap items-baseline gap-x-3">
									<span className="text-sm font-semibold text-gray-100">{stamp.name}</span>
									<span className="text-sm text-gray-200">{guaranteedCardsText(STAMP_SHEETS, stamp.card_type)}</span>
								</span>
								<span className="mt-1.5 flex flex-wrap gap-1.5">
									{REWARDS.map((reward) => <span key={reward} className="tag">{reward}</span>)}
								</span>
							</span>
						</li>
					)
				})}
			</ul>
		</div>
	)
}
