/**
 * The small pieces a veteran tile and her card share: the grade hexagon and a
 * flag chip. What they show is utils/veteranLook.ts.
 */

import { gradeTier, type FlagTone } from "../../utils/veteranLook"

/** The game's grade letters on its hexagon. `className` sizes it; longer letters ("UG1") take a smaller size. */
export function GradeBadge({ grade, className }: { grade: string; className: string }) {
	return (
		<span className={`grade-badge ${className}`} data-tier={gradeTier(grade)}>
			{grade}
		</span>
	)
}

const FLAG_TONES: Record<FlagTone, string> = {
	plain: "tag",
	borrowed: "tag bg-(--color-spark-stat)/20",
	missing: "tag tag-tint text-highlight",
}

export function FlagChip({ tone, title, children, className = "" }: {
	tone: FlagTone
	title?: string
	children: string
	className?: string
}) {
	return (
		<span className={`${FLAG_TONES[tone]} whitespace-normal ${className}`} title={title}>
			{children}
		</span>
	)
}
