import { Dumbbell, Flower2, Repeat } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type { BannerCategory } from "../../types"
import { CATEGORY_LABELS } from "./timelineShared"

/**
 * CATEGORY DRIVES THE CHROME, COUNT DRIVES THE GRID. This is the chrome: which
 * chip a section wears. The grid is `sectionLayout()`.
 *
 * `standard` deliberately has no entry: most banners are standard, and a chip
 * on every card is noise rather than signal.
 */
type CategoryChrome = {
	label: string
	icon: LucideIcon
	/** Defined in timeline.css against the --color-category-* theme tokens. */
	chipClass: string
	/** The same colour as text alone, for a compact row's tag. */
	inkClass: string
}

const CATEGORY_CHROME: Partial<Record<BannerCategory, CategoryChrome>> = {
	golden_week_revival: {
		label: CATEGORY_LABELS.golden_week_revival,
		icon: Flower2,
		chipClass: "category-chip--revival",
		inkClass: "text-category-revival",
	},
	race_prep_support: {
		label: CATEGORY_LABELS.race_prep_support,
		icon: Dumbbell,
		chipClass: "category-chip--quiet",
		inkClass: "text-gray-300",
	},
	rerun: {
		label: CATEGORY_LABELS.rerun,
		icon: Repeat,
		chipClass: "category-chip--quiet",
		inkClass: "text-gray-300",
	},
}

/** The chip on a section whose banner isn't an ordinary one; nothing for a standard banner. */
export function CategoryChip({ category }: { category: BannerCategory }) {
	const chrome = CATEGORY_CHROME[category]
	if (!chrome) return null
	const Icon = chrome.icon
	return (
		<span className={`category-chip ${chrome.chipClass}`}>
			<Icon className="h-3.5 w-3.5" />
			{chrome.label}
		</span>
	)
}

/** The same label over a compact row's dates: no chip around it, since most rows there carry one. */
export function CategoryTag({ category }: { category: BannerCategory }) {
	const chrome = CATEGORY_CHROME[category]
	if (!chrome) return null
	const Icon = chrome.icon
	return (
		<span className={`tl-mini-tag ${chrome.inkClass}`}>
			<Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
			{chrome.label}
		</span>
	)
}
