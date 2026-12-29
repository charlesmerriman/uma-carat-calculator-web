/**
 * A plan post's sticker: what the post is FOR, picked by its author (the team's
 * ask, notes/plan-post-stickers-plan.md). One at most: Advice Wanted, Guide or
 * Oshi Player.
 *
 * THE PILL (Treatment A, approved 2026-12-15) sits above the title in the
 * Library's row and beside the post's name on the account page. It is a thin
 * edge, a light tint and ink in the sticker's hue, never a solid block (the
 * team, 2026-12-15: no solid neon), with an icon so it reads on every theme
 * and for colour-blind readers alike. The colours are `--sticker-<value>` in
 * index.css's :root (a light override deepens the ink).
 *
 * THE CONTROL is the author's, on their open post, beside the level: a native
 * <select> styled as the row's buttons, the same pattern as PostLevelControl.
 * A change saves at once (PATCH), moves no date, and the rows on screen follow
 * through useSetPostSticker.
 *
 * The three labels live here with their icons: the feed's `filters.stickers`
 * sends the same labels for the filter, but a pill also draws where no feed
 * is loaded (the account page), and an icon can't come from the API anyway.
 */

import { BookOpen, ChevronDown, Heart, MessageCircleQuestion, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import { failureText, useSetPostSticker } from "../../services/galleryQueries"
import type { PlanSticker } from "../../types/gallery"
import { ACTION_BUTTON } from "../pvp/gallery/galleryStyles"

const STICKERS: ReadonlyArray<{ value: PlanSticker; label: string; icon: LucideIcon }> = [
	{ value: "advice", label: "Advice Wanted", icon: MessageCircleQuestion },
	{ value: "plan_guide", label: "Guide", icon: BookOpen },
	{ value: "oshi", label: "Oshi Player", icon: Heart },
]

export function PlanStickerPill({ sticker, className = "" }: { sticker: PlanSticker; className?: string }) {
	const known = STICKERS.find((choice) => choice.value === sticker)
	// A sticker this client doesn't know yet (a newer API) draws nothing
	// rather than a blank pill.
	if (!known) return null
	const Icon = known.icon
	return (
		<span
			data-sticker={sticker}
			className={`inline-flex shrink-0 items-center gap-1 self-start whitespace-nowrap rounded-full border py-0.5 pl-1.5 pr-2.5 text-[11.5px] font-semibold leading-snug ${className}`}
			style={{
				borderColor: `var(--sticker-${sticker})`,
				// The tint is the edge colour at low strength, so one token per
				// sticker serves both themes' fills.
				backgroundColor: `color-mix(in srgb, var(--sticker-${sticker}) 14%, transparent)`,
				color: `var(--sticker-${sticker}-ink)`,
			}}
		>
			<Icon className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
			{known.label}
		</span>
	)
}

export function StickerControl({ publicId, sticker }: { publicId: string; sticker: PlanSticker | null }) {
	const setSticker = useSetPostSticker()

	const pick = (to: PlanSticker | null) => {
		if (to === sticker) return
		setSticker.mutate(
			{ publicId, sticker: to },
			{ onError: (error) => toast.error(failureText(error, "That didn't save. Try again in a moment.")) }
		)
	}

	return (
		<span className="relative inline-flex">
			<select
				aria-label="Sticker"
				value={sticker ?? ""}
				disabled={setSticker.isPending}
				onChange={(change) => pick((change.target.value || null) as PlanSticker | null)}
				className={`${ACTION_BUTTON} appearance-none pr-8`}
			>
				<option value="">No sticker</option>
				{STICKERS.map((choice) => (
					<option key={choice.value} value={choice.value}>
						{choice.label}
					</option>
				))}
			</select>
			<ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
		</span>
	)
}
