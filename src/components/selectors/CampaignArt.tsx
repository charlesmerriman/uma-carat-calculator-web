import { Images } from "lucide-react"

/**
 * A campaign's picture, 16:9 whatever was uploaded, so every one shares its
 * edges. The box is there before the picture is, and the picture is only asked
 * for as its card nears the screen: the anniversaries' are large files.
 */
export const CampaignArt = ({ src, className = "" }: { src: string | null; className?: string }) => (
	<span className={`sel-art ${className}`}>
		{src ? (
			<img src={src} alt="" loading="lazy" decoding="async" />
		) : (
			<Images aria-hidden="true" className="h-8 w-8 text-gray-400" />
		)}
	</span>
)
