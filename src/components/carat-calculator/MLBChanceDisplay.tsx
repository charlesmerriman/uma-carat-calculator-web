import type { ReactNode } from "react"
import type { UserPlannedBanner } from "../../types"
import { oddsLabels } from "../../utils/oddsDisplay"

interface MLBChanceDisplayProps {
	plannedBanner: UserPlannedBanner
	/**
	 * The six percentages to show, FINAL: the row has already applied pity,
	 * reserved copies, copies the player owns and, on a two-card row, the second card. Worked out by
	 * the row because every version needs the API's calculation constants and
	 * the row's funded reserved copies, and the row has both.
	 */
	values: number[]
	/**
	 * An optional first line inside the strip's frame, spanning all six cells:
	 * which card the odds are for, on a banner with more than one. With it the
	 * cells give up 4px of padding, which is what lets strip and caption share
	 * the desktop table's fixed-height row.
	 */
	header?: ReactNode
	/**
	 * On a two-card row, the cell the first card is taken to ("MLB" for a
	 * support, "1x" for an uma: oddsTarget). The strip then shows joint odds,
	 * so every label carries it: "MLB & None" ... "MLB & MLB" says in the cell
	 * what the caption says above it, that the first card is at its target in
	 * every column and only the second card varies.
	 */
	pairedWith?: string
	/** The hover title: what the percentages already count (oddsIncludes). */
	title?: string
	/** The box a simulated run ended in (PullSimulator), ringed. */
	landed?: number | null
}

export const MLBChanceDisplay = ({
	plannedBanner,
	values,
	header,
	pairedWith,
	title,
	landed = null,
}: MLBChanceDisplayProps) => {
	/** The ring's corners where a box sits in one of the strip's own: the theme's, less the 1px border. */
	const ringCorners = (i: number) =>
		i === 0
			? `@banner-table:rounded-bl-[calc(var(--radius-lg)-1px)] ${header ? "" : "@banner-table:rounded-tl-[calc(var(--radius-lg)-1px)]"}`
			: i === values.length - 1
			? `@banner-table:rounded-br-[calc(var(--radius-lg)-1px)] ${header ? "" : "@banner-table:rounded-tr-[calc(var(--radius-lg)-1px)]"}`
			: ""

	const labels = oddsLabels(plannedBanner).map((label) =>
		pairedWith ? `${pairedWith} & ${label}` : label
	)

	return (
		// Six across at every width, phones included. Wrapping to 3x2 below `sm`
		// doubled the strip's height for six cells that each need ~30px — a 320px
		// card gives every one of them ~53px, which is roomier than the desktop
		// table's own 14rem track manages.
		//
		// The framing is on `@banner-table:`, the SAME container query that decides
		// card vs table, not on a viewport `sm:`. In a card the strip is a full-bleed
		// band of that card and must not draw its own box; in the table it sits in a
		// padded cell and needs one. Keyed to the viewport those two states drifted
		// apart in the band where the viewport is wide but the container isn't.
		<div title={title} data-odds="" className="w-full grid grid-cols-6 bg-gray-700 border-gray-600 @banner-table:rounded-lg @banner-table:border overflow-hidden">
			{header && (
				<div className="col-span-6 min-w-0 border-b border-gray-600">{header}</div>
			)}
			{labels.map((label, i) => (
				<div
					key={label}
					data-landed={landed === i ? "" : undefined}
					// Note the space before `${`: Tailwind extracts class names from the
					// raw source text, and a token welded to an interpolation isn't
					// recognised as one — the old `text-center${…}` meant `sm:px-1` was
					// never actually generated. Keep interpolations space-separated.
					className={`flex flex-col items-center justify-center gap-0.5 px-0.5 ${header ? "py-1.5" : "py-2"} text-[10px] leading-tight text-center @banner-table:px-1 ${i < labels.length - 1 ? "border-r border-gray-600" : ""}${landed === i ? ` bg-brand/15 ring-2 ring-inset ring-brand ${ringCorners(i)}` : ""}`}
				>
					{landed === i && <span className="sr-only">Simulated result</span>}
					<div className="mlb-label">{label}</div>
					{/* An outcome the pulls rule out (pity already guarantees more
					    copies, or there are too few pulls to reach it) is an exact 0
					    from copyDistribution, and reads as a blank cell: "0.0%"
					    looked like a chance that merely rounded down (a tester,
					    2026-12-08). A tiny real chance still prints 0.0%. */}
					<div data-figure="" className="mlb-value">
						{values[i] === 0 ? "–" : `${values[i].toFixed(1)}%`}
						{/* Where the boxes before it run into the last one (motion/planner/oddsShift.ts). */}
						{i === labels.length - 1 && <span data-odds-joins="" aria-hidden="true" />}
					</div>
				</div>
			))}
		</div>
	)
}
