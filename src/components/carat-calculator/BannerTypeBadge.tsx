import type { BannerRowType } from "../../utils/bannerHelpers"

/**
 * The glyph on a row's type badge. Exported separately from the badge because
 * the mobile card draws its own surround and wants only the icon.
 *
 * Extracted because the desktop table row and the mobile card drew the same two
 * SVGs from two hand-copied ternaries. Adding a third banner kind meant finding
 * both, and a missed one silently rendered another kind's icon — the same
 * failure mode the FK sniffs had. One component, one place to extend.
 *
 * `className` carries the size and colour so each caller keeps its own scale
 * (w-5 in both today, but the desktop badge and the card sit in different type
 * scales and have diverged before).
 */
export const BannerTypeIcon = ({
	type,
	scout = false,
	unpicked = false,
	className,
}: {
	type: BannerRowType
	/** A StepUp row holding a guaranteed scout. */
	scout?: boolean
	/** A StepUp row with no banner yet, so neither a step-up nor a scout. */
	unpicked?: boolean
	className?: string
}) => {
	if (type === "Uma") {
		// A horseshoe — a heel at each top corner, both curving down to meet at the
		// toe. Two mirrored paths rather than one, so they meet flush at (12,21):
		// both arrive horizontally, which puts their butt caps on the same vertical.
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="butt" strokeLinejoin="miter" className={className}>
				<path d="M 3 3 L 7 4 C 6 9 0 21 12 21" />
				<path d="M 21 3 L 17 4 C 18 9 24 21 12 21" />
			</svg>
		)
	}

	if (type === "Support") {
		// A support card, with a second card tucked behind it.
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="butt" strokeLinejoin="round" className={className}>
				<path d="M6 2H3a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h3" />
				<rect x="8" y="1" width="15" height="22" rx="2" />
			</svg>
		)
	}

	if (scout) {
		// A ticket with its stub, for a scout: bought once, one card for certain.
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
				<path d="M2 9a3 3 0 0 0 0 6v3h20v-3a3 3 0 0 1 0-6V6H2z" />
				<path d="M14 6v12" strokeDasharray="2 3" />
			</svg>
		)
	}

	if (unpicked) {
		// A coin, for a paid row that could still be either.
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
				<circle cx="12" cy="12" r="9" />
				<path d="M12 8l3 4-3 4-3-4z" />
			</svg>
		)
	}

	// Step Up: an ascending staircase, for the five-step cost ladder. Provisional
	// alongside the rest of the step-up visual treatment — see
	// step-up-banners-plan.md.
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
			<path d="M3 20h5v-5h5v-5h5V5" />
		</svg>
	)
}


/** Modifier class per kind. The StepUp rule arrives with the step-up UI phase;
 *  until then no row can be of that kind. See step-up-banners-plan.md. */
const TAB_CLASS: Record<BannerRowType, string> = {
	Uma: "banner-type-tab--uma",
	Support: "banner-type-tab--support",
	StepUp: "banner-type-tab--step-up",
}

/** The pill's own fill and ink, without the badge's band (App.css, "One fill and one ink per kind"). */
const CHIP_CLASS: Record<BannerRowType, string> = {
	Uma: "banner-type-chip--uma",
	Support: "banner-type-chip--support",
	StepUp: "banner-type-chip--step-up",
}

const LABEL: Record<BannerRowType, string> = {
	Uma: "UMA",
	Support: "SUPPORT",
	StepUp: "STEP UP",
}

/**
 * The badge's word. A guaranteed scout is a StepUp row (same colour, same
 * rules for its number), but nobody climbs it, so it is named for what it is.
 * A paid row with no banner yet says what its button said.
 */
const rowLabel = (type: BannerRowType, scout: boolean, unpicked = false): string =>
	scout ? "SCOUT" : unpicked && type === "StepUp" ? "PAID" : LABEL[type]

/**
 * The square type badge at the left of a desktop table row.
 *
 * Shared by BannerRow and StagedBannerRow, which previously carried
 * byte-identical copies of this markup — modifier class, label and a pair of
 * inline SVGs, each behind its own `=== "Uma"` ternary. Six places to widen for
 * a third kind, any of which fails silently by rendering the wrong kind.
 *
 * Width comes from .banner-grid's first track; this is a table cell, not a
 * free-standing element.
 */
export const BannerTypeBadge = ({ type, scout = false, unpicked = false }: { type: BannerRowType; scout?: boolean; unpicked?: boolean }) => (
	<div className={`banner-type-tab ${TAB_CLASS[type]}`}>
		<span className="text-xs font-bold tracking-wide">{rowLabel(type, scout, unpicked)}</span>
		<BannerTypeIcon type={type} scout={scout} unpicked={unpicked} className="w-5 h-5 opacity-90" />
	</div>
)

/**
 * The same kind as a small pill, for the share picture's cards (share/
 * PlanPicture.tsx), which name the kind above the banner instead of giving it
 * a column. Same fill and ink as the badge, so a theme or colorblind mode
 * redraws both.
 */
export const BannerTypeChip = ({ type, scout = false }: { type: BannerRowType; scout?: boolean }) => (
	<span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs leading-none font-bold tracking-wider ${CHIP_CLASS[type]}`}>
		<BannerTypeIcon type={type} scout={scout} className="h-3.5 w-3.5 opacity-90" />
		{rowLabel(type, scout)}
	</span>
)
