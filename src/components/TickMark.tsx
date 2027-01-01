import type { Ref } from "react"

/**
 * Done: a tick on a disc, the one a save ends in (navbar/SaveButton.tsx) and the
 * one on a message that says it worked (App.tsx). Its line is a stroke, so it can
 * be drawn as it shows (motion/tick.ts); its colours are in pieces.css, "THE TICK".
 */
export const TickMark = ({ className = "", ref }: { className?: string; ref?: Ref<SVGSVGElement> }) => (
	<svg ref={ref} viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true" className={`tick ${className}`.trim()}>
		<circle className="tick__disc" cx="10" cy="10" r="8" />
		<path className="tick__line" d="M6.2 10.4 8.8 13l4.8-6.1" />
	</svg>
)
