import { Sparkles } from "lucide-react"

/**
 * Small "Estimated" pill shown next to dates that the backend predicted from
 * the JP schedule (rather than official confirmed global dates). Render it
 * conditionally on `is_predicted`.
 *
 * `plain` is the same words with no pill around them, for a list where nearly
 * every row is estimated (the Timeline's compact view).
 */
export default function PredictedBadge({ className = "", plain = false }: { className?: string; plain?: boolean }) {
	return (
		<span
			title="Estimated from the JP schedule. Not yet officially confirmed."
			className={`inline-flex items-center gap-1 ${
				plain ? "" : "rounded-full border border-brand/50 bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand"
			} ${className}`}
		>
			<Sparkles className="h-3 w-3" />
			Estimated
		</span>
	)
}
