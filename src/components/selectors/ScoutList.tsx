import { Ticket } from "lucide-react"
import type { BannerStepUp } from "../../types"
import { paidCountText, scoutGroups } from "../../utils/paidBanner"
import { PaidBannerList } from "./PaidBannerList"

/** A campaign's guaranteed scouts: how many each batch sells, and what each one gives cards from. */
export const ScoutList = ({ scouts }: { scouts: BannerStepUp[] }) => (
	<PaidBannerList
		title="Paid scouts"
		Icon={Ticket}
		banners={scouts}
		detail={(scout) => scoutGroups(scout).join(", ") || null}
		sells={(scout) => paidCountText(scout.banner_count, scout)}
	/>
)
