import { Stamp } from "lucide-react"
import type { BannerStepUp } from "../../types"
import { guaranteedCardsText } from "../../utils/paidBanner"
import { STAMP_SHEETS } from "../../utils/stampBanner"
import { PaidBannerList } from "./PaidBannerList"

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
].join(" · ")

/** A campaign's Stamp Banners: the guaranteed cards, and the stamp sheets' rewards. */
export const StampList = ({ stamps }: { stamps: BannerStepUp[] }) => (
	<PaidBannerList
		title="Stamp Banner"
		Icon={Stamp}
		banners={stamps}
		detail={() => REWARDS}
		sells={(stamp) => guaranteedCardsText(STAMP_SHEETS, stamp.card_type)}
	/>
)
