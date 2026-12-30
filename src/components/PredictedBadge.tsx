import { Sparkles } from "lucide-react"

/**
 * Small "Estimated" tag shown next to dates that the backend predicted from
 * the JP schedule (rather than official confirmed global dates). Render it
 * conditionally on `is_predicted`.
 *
 * `plain` is the same words with no tag around them, for a list where nearly
 * every row is estimated (the Timeline's compact view).
 */
export default function PredictedBadge({ className = "", plain = false }: { className?: string; plain?: boolean }) {
	return (
		<span
			title="Estimated from the JP schedule. Not yet officially confirmed."
			className={`${plain ? "inline-flex items-center gap-1" : "tag tag-tint text-brand"} ${className}`}
		>
			<Sparkles className="h-3 w-3" />
			Estimated
		</span>
	)
}
