/**
 * Where "Show all" sits for a free reader (kit/limited.ts): the Patreon page,
 * in a new tab (owner, 2026-12-02). The team's words, in the site's sentence case.
 */

import { PATREON_URL } from "../../../constants/links"

export function SupporterLink({ className = "" }: { className?: string }) {
	return (
		<a
			href={PATREON_URL}
			target="_blank"
			rel="noopener noreferrer"
			className={`font-semibold text-brand transition hover:text-brand/75 ${className}`}
		>
			Become a supporter to see more
		</a>
	)
}
