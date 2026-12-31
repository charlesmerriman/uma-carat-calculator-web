import type { BannerStepUp } from "../../types"
import { paidCountText, scoutGroups } from "../../utils/paidBanner"
import { PaidPictureShelf } from "../PaidPictureShelf"
import { PaidBannerList } from "./PaidBannerList"

/**
 * A campaign's guaranteed scouts: each by its own picture from the game, or, for
 * a batch with none entered yet, how many it sells and what each gives cards from.
 */
export const ScoutList = ({ scouts }: { scouts: BannerStepUp[] }) => {
	const hasPictures = (scout: BannerStepUp) => (scout.game_banners?.length ?? 0) > 0
	const pictured = scouts.filter(hasPictures)
	return (
		<>
			{pictured.length > 0 && <PaidPictureShelf banners={pictured} word="scout" headingClassName="card-heading" className="border-t border-gray-700" />}
			<PaidBannerList
				title="Paid Scouts"
				banners={scouts.filter((scout) => !hasPictures(scout))}
				detail={(scout) => scoutGroups(scout).join(", ") || null}
				sells={(scout) => paidCountText(scout.banner_count, scout)}
			/>
		</>
	)
}
