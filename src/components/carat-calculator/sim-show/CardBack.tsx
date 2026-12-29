/**
 * The site's own card back, in the theme's colour: turf lanes under a horseshoe.
 * Square behind an uma, upright behind a support card, with the corners of the
 * frame it stands in for (FramedUma's 10.75%, FramedCard's 120 in 1636).
 */
export function CardBack({ uma }: { uma: boolean }) {
	const height = uma ? 100 : 133.33
	const middle = height / 2
	const corner = uma ? 10.75 : 7.3
	return (
		<svg viewBox={`0 0 100 ${height}`} aria-hidden="true" className="sim-back-art block h-full w-full">
			<rect width="100" height={height} rx={corner} className="sim-back-edge" />
			<rect x="3" y="3" width="94" height={height - 6} rx={corner - 2.5} className="sim-back-fill" />
			{/* The lanes, running off to a far corner. */}
			<g className="sim-back-lane" strokeWidth="1.4" fill="none">
				{[0, 1, 2, 3, 4].map((lane) => (
					<path key={lane} d={`M${8 + lane * 9} ${height - 6}C${20 + lane * 9} ${middle + 12} ${58 + lane * 5} ${middle - 6} 94 ${14 + lane * 7}`} />
				))}
			</g>
			<circle cx="50" cy={middle} r="25" className="sim-back-fill" />
			<circle cx="50" cy={middle} r="25" fill="none" className="sim-back-line" strokeWidth="1.6" />
			{/* The planner's own horseshoe (BannerTypeIcon), whole and heavier. */}
			<path
				d={`M38 ${middle - 13}C35 ${middle + 1} 37 ${middle + 14} 50 ${middle + 14}S65 ${middle + 1} 62 ${middle - 13}`}
				fill="none" className="sim-back-line" strokeWidth="8" strokeLinecap="butt"
			/>
			{/* Its nail holes, or it is only a letter U. */}
			{[[37.2, -6], [37.6, 3], [42.2, 10.8], [62.8, -6], [62.4, 3], [57.8, 10.8]].map(([x, y]) => (
				<circle key={`${x}${y}`} cx={x} cy={middle + y} r="1.7" className="sim-back-fill" />
			))}
			<rect x="7" y="7" width="86" height={height - 14} rx={corner - 4.5} fill="none" className="sim-back-line" strokeWidth="1" />
		</svg>
	)
}
