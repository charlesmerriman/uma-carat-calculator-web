/**
 * An event's or banner's status as a small pill (mocks 07-pull.png,
 * 09-pvp.png): running now, upcoming, ended, or on predicted dates. The
 * colours are the `--color-status-*` tokens in index.css, redrawn for the
 * light themes; the word is always there, so the colour is never alone.
 */

export type Status = "running" | "upcoming" | "ended" | "predicted"

const LOOK: Record<Status, { label: string; className: string }> = {
	running: { label: "Running", className: "tag-tint text-status-running" },
	upcoming: { label: "Upcoming", className: "tag-tint text-status-upcoming" },
	ended: { label: "Ended", className: "text-status-ended" },
	predicted: { label: "Predicted", className: "tag-tint text-status-predicted" },
}

export function StatusPill({ status }: { status: Status }) {
	const look = LOOK[status]
	return <span className={`tag ${look.className}`}>{look.label}</span>
}
