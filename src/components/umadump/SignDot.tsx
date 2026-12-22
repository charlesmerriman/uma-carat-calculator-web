/** The umadump watch's dot: green while it runs, amber when something waits for the player, gray while it is paused. The word beside it says which. */
export function SignDot({ needsPlayer, paused = false }: { needsPlayer: boolean; paused?: boolean }) {
	return <span className={`size-2 shrink-0 rounded-full ${needsPlayer ? "bg-status-predicted" : paused ? "bg-gray-500" : "bg-status-running"}`} aria-hidden="true" />
}
