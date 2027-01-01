import type React from "react"
import type { Ref } from "react"
import oguri from "../assets/oguri-spinner.webp?inline"

/**
 * The site's one loading indicator: a derpy Oguri Cap head, spinning. This is
 * the picture alone; a loading page, panel or line wants OguriLoading.tsx,
 * which places it and says the words.
 *
 * Every "something is in flight" state used to draw its own CSS ring
 * (`animate-spin rounded-full border-4 border-t-brand`) inline — five copies
 * across the page loaders, plus a lucide `Loader2` in the timeline and the
 * static `Save` icon in the navbar's pending-save button. One component means
 * the image, the sizes and the motion rule only ever change here.
 *
 * Part of the site's code (`?inline`), not a file of its own: she says "wait",
 * so she can't be something to wait for. As a file she came late on a slow first
 * visit and the page stood blank until she did, and the host lets a browser keep
 * a file for ten seconds only, so fetching her ahead wouldn't last. Keep her small.
 * The WebP is a 160px square (80px, twice as sharp) with a transparent background, cropped tight to the
 * head (the ear tips lose ~6% a side) so it fills its box instead of floating
 * in transparent bands. It is placed with its alpha CENTROID on the canvas
 * centre, not its bounding box: the top of the head is a thin ahoge and the
 * bottom a full-width flat cut, so the visual mass sits ~5% below the
 * geometric middle and a box-centred head visibly wobbled while spinning.
 * That costs a ~9% transparent band under the neck (the head is 95% of the
 * box wide), which is the price of a rotation that looks pinned.
 *
 * Two sizes because the slots are shaped very differently:
 *  - "sm" — 32px, for inside a 36px control: the navbar save button and the
 *           timeline's "Loading more events" row. The farthest opaque pixel
 *           is ~0.55 of the side from the centre (measured), so while spinning
 *           the head sweeps a ~35px circle — inside the 36px button at every
 *           angle, with nothing to clip it anyway.
 *  - "lg" — 80px, the page-level loader (calculator gate, changelog, account,
 *           OAuth callback).
 *
 * Always decorative: `alt=""` + `aria-hidden` so screen readers skip the image
 * itself. The CALLER owns the accessible loading state — a `role="status"`
 * wrapper with visible or `sr-only` text — because the wording differs per slot.
 *
 * `animate-spin-slow` is our own `@theme` token in index.css (one turn per 2s on
 * Tailwind's stock `spin` keyframes) — the 1s default turned the face into a
 * blur. With Animations on None she stands still (`motion-reduce`, index.css); a
 * perpetually spinning face is exactly the kind of animation it exists for.
 */

type OguriSpinnerProps = {
	size?: "sm" | "lg"
	/** Extra utilities for the slot (margins, colour of nothing — the image is opaque). */
	className?: string
	ref?: Ref<HTMLImageElement>
}

const SIZE_CLASS: Record<NonNullable<OguriSpinnerProps["size"]>, string> = {
	sm: "h-8 w-8",
	lg: "h-20 w-20",
}

export const OguriSpinner: React.FC<OguriSpinnerProps> = ({ size = "lg", className = "", ref }) => (
	<img
		ref={ref}
		src={oguri}
		alt=""
		aria-hidden="true"
		draggable={false}
		className={`${SIZE_CLASS[size]} shrink-0 select-none animate-spin-slow motion-reduce:animate-none ${className}`.trim()}
	/>
)
