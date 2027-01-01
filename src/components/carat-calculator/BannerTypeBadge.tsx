import { Fragment } from "react"
import type { BannerRowType } from "../../utils/bannerHelpers"
import { paidBadge } from "../../utils/paidBanner"
import type { PaidKind, PaidPool } from "../../utils/paidBanner"
import { STEPS_PER_ROUND } from "../../utils/stepUpLadder"

/** The uma shape: a horseshoe, on an uma row and on a paid row that will be one. */
const HORSESHOE = (
	// A heel at each top corner, both curving down to meet at the toe. Two
	// mirrored paths rather than one, so they meet flush at (12,21): both arrive
	// horizontally, which puts their butt caps on the same vertical.
	<>
		<path d="M 3 3 L 7 4 C 6 9 0 21 12 21" />
		<path d="M 21 3 L 17 4 C 18 9 24 21 12 21" />
	</>
)

/** The support shape: a support card, with a second card tucked behind it. */
const CARD = (
	<>
		<path d="M6 2H3a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h3" />
		<rect x="8" y="1" width="15" height="22" rx="2" />
	</>
)

/**
 * The mark of a paid row that has no banner yet: a solid diamond in the middle of
 * its shape. A shape and not only the purple, because colorblind mode draws
 * Support and paid rows in the same red.
 */
const PaidMark = ({ x, y }: { x: number; y: number }) => (
	<path d={`M${x} ${y - 5}l3.4 5-3.4 5-3.4-5z`} fill="currentColor" stroke="none" />
)

/** A stair's width and its rise, in the 24 the icon is drawn on. Five of each fill it. */
const STAIR = 4
const FLIGHT = STAIR * STEPS_PER_ROUND
/**
 * A step-up row's staircase: a round has five steps and a flight five stairs, and
 * every step planned fills one. The sixth walks on to the next flight, which
 * stands on pale ground: the round that is done.
 *
 * Drawn as one long staircase the icon moves along, so the next stair fills and
 * the next flight comes in with a CSS transition (App.css, `.stairs`).
 */
const Stairs = ({ steps }: { steps: number }) => {
	const flight = Math.max(0, Math.ceil(steps / STEPS_PER_ROUND) - 1)
	// The next one too, so that the first step into it has a stair to fill, and the two
	// before, for the walk back. Not all of them: somebody types 900 steps.
	const flights = [flight - 2, flight - 1, flight, flight + 1].filter((one) => one >= 0)
	return (
		<g className="stairs" strokeLinecap="butt" strokeLinejoin="miter" style={{ transform: `translate(${-FLIGHT * flight}px, ${FLIGHT * flight}px)` }}>
			{flights.map((one) => {
				const [left, foot] = [2 + one * FLIGHT, 22 - one * FLIGHT]
				return (
					<g key={one}>
						{Array.from({ length: STEPS_PER_ROUND }, (_, stair) => {
							const height = (stair + 1) * STAIR
							// A hair wider, or a line shows between two of them.
							const box = { x: left + stair * STAIR, y: foot - height, width: STAIR + 0.05, height, fill: "currentColor", stroke: "none" }
							const isPlanned = one * STEPS_PER_ROUND + stair < steps
							return (
								<Fragment key={stair}>
									{one > 0 && <rect {...box} opacity="0.32" />}
									<rect {...box} className="stairs__step" style={{ transform: isPlanned ? "none" : "scaleY(0)" }} />
								</Fragment>
							)
						})}
						<path d={`M${left} ${foot}${`v${-STAIR}h${STAIR}`.repeat(STEPS_PER_ROUND)}`} strokeWidth="1.8" />
					</g>
				)
			})}
		</g>
	)
}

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
	paid = "step_up",
	unpicked = false,
	paidPool,
	steps = 0,
	className,
}: {
	type: BannerRowType
	/** Which paid banner a StepUp row holds. */
	paid?: PaidKind
	/** A StepUp row with no banner yet, so none of the three. */
	unpicked?: boolean
	/** Which cards an unpicked row is for, once the staging area has been told. */
	paidPool?: PaidPool
	/** The steps planned on a step-up row, each a stair of its staircase. */
	steps?: number
	className?: string
}) => {
	if (type === "Uma") {
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="butt" strokeLinejoin="miter" className={className}>
				{HORSESHOE}
			</svg>
		)
	}

	if (type === "Support") {
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="butt" strokeLinejoin="round" className={className}>
				{CARD}
			</svg>
		)
	}

	if (unpicked) {
		// None of the three yet, so not their glyphs. A coin until it is said which
		// cards the row is for, then the uma or support shape, marked as paid.
		if (paidPool === "uma") {
			return (
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="butt" strokeLinejoin="miter" className={className}>
					{HORSESHOE}
					<PaidMark x={12} y={10.5} />
				</svg>
			)
		}
		if (paidPool === "support") {
			return (
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="butt" strokeLinejoin="round" className={className}>
					{CARD}
					<PaidMark x={15.5} y={12} />
				</svg>
			)
		}
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
				<circle cx="12" cy="12" r="10" />
				<PaidMark x={12} y={12} />
			</svg>
		)
	}

	if (paid === "stamp") {
		// A stamp and the line it leaves.
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
				<path d="M9 14c1-3-1-4-1-7a4 4 0 0 1 8 0c0 3-2 4-1 7" />
				<path d="M4 18v-2a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2z" />
				<path d="M4 22h16" />
			</svg>
		)
	}

	if (paid === "scout") {
		// A ticket with its stub, for a scout: bought once, one card for certain.
		return (
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
				<path d="M2 9a3 3 0 0 0 0 6v3h20v-3a3 3 0 0 1 0-6V6H2z" />
				<path d="M14 6v12" strokeDasharray="2 3" />
			</svg>
		)
	}

	// Step Up: a staircase, for the five-step cost ladder. An svg of its own in the
	// svg, because it is what cuts the staircase off: a clip path would need an id,
	// and a page has many of these.
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className}>
			<svg x="1.1" y="1" width="21.8" height="22" viewBox="1.1 1 21.8 22">
				<Stairs steps={steps} />
			</svg>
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

const LABEL: Record<Exclude<BannerRowType, "StepUp">, string> = {
	Uma: "UMA",
	Support: "SUPPORT",
}

/**
 * The badge's word. Every paid banner is a StepUp row (same colour, same money),
 * but nobody climbs a scout or a Stamp Banner, so each is named for what it is
 * (paidBadge). A paid row with no banner yet says what its button said.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const rowLabel = (type: BannerRowType, paid: PaidKind, unpicked = false): string =>
	type !== "StepUp" ? LABEL[type] : unpicked ? "PAID" : paidBadge(paid)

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
export const BannerTypeBadge = ({ type, paid = "step_up", unpicked = false, paidPool, steps }: {
	type: BannerRowType
	paid?: PaidKind
	unpicked?: boolean
	paidPool?: PaidPool
	steps?: number
}) => (
	<div className={`banner-type-tab ${TAB_CLASS[type]}`}>
		<span className="text-xs font-bold tracking-wide">{rowLabel(type, paid, unpicked)}</span>
		<BannerTypeIcon type={type} paid={paid} unpicked={unpicked} paidPool={paidPool} steps={steps} className="w-5 h-5 opacity-90" />
	</div>
)

/**
 * The same kind as a small pill, for the share picture's cards (share/
 * PlanPicture.tsx), which name the kind above the banner instead of giving it
 * a column. Same fill and ink as the badge, so a theme or colorblind mode
 * redraws both.
 */
export const BannerTypeChip = ({ type, paid = "step_up" }: { type: BannerRowType; paid?: PaidKind }) => (
	<span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs leading-none font-bold tracking-wider ${CHIP_CLASS[type]}`}>
		<BannerTypeIcon type={type} paid={paid} className="h-3.5 w-3.5 opacity-90" />
		{rowLabel(type, paid)}
	</span>
)
