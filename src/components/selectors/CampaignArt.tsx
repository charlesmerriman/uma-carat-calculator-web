import { Images } from "lucide-react"

import type { CampaignPicture } from "../../utils/campaignArt"
import { SMALL_PICTURE_WIDTH, smallCopy } from "../../utils/smallArt"

/**
 * A campaign's picture, 16:9 whatever was uploaded, so every one shares its
 * edges. The box is there before the picture is, and the picture is only asked
 * for as its card nears the screen: the anniversaries' are large files.
 */
export const CampaignArt = ({ picture, sizes, className = "" }: {
	picture: CampaignPicture | null
	/** How wide the box is drawn (utils/smallArt). */
	sizes: string
	className?: string
}) => (
	<span className={`sel-art ${className}`}>
		{picture ? (
			<img {...smallCopy(picture.small, picture.src, SMALL_PICTURE_WIDTH, sizes)} src={picture.src} alt="" loading="lazy" decoding="async" />
		) : (
			<Images aria-hidden="true" className="h-8 w-8 text-gray-400" />
		)}
	</span>
)
