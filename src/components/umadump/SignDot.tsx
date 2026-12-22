/** The umadump watch's dot: green while it runs, amber when something waits for the player. The word beside it says which. */
export function SignDot({ needsPlayer }: { needsPlayer: boolean }) {
	return <span className={`size-2 shrink-0 rounded-full ${needsPlayer ? "bg-status-predicted" : "bg-status-running"}`} aria-hidden="true" />
}
