import type React from "react"
import { Link } from "react-router-dom"

/**
 * The site's brand mark, as text rather than an image.
 *
 * Defined once and shared by every place the old logo PNG appeared (navbar,
 * sign-in card, OAuth callback card) so the brand text, colour split and
 * typeface only ever have to change in one file.
 *
 * Two variants, because the slots are shaped very differently:
 *  - "nav"  — sits in a 56px-tall bar next to other controls, so it stacks onto
 *             two lines and only unfolds to a single line from 70rem (1120px) up.
 *             Wrapped in a link to the homepage, matching the old logo's behaviour.
 *
 *             The breakpoint is 70rem, not `desktop-nav` (64rem) where the
 *             three-column bar begins: one line is ~192px, and at 1024px the
 *             bar's left column has ~166px beside the five places and the
 *             controls, so "Uma Carat" broke inside itself and touched the
 *             tabs (2026-11-29, measured signed in, default and Winning Live).
 *             One line fits from ~1050px; 70rem leaves 35px or more on every
 *             theme. Below that it stacks (~85px wide). Each line is
 *             `whitespace-nowrap`, so neither ever breaks inside itself.
 *  - "card" — the tall centred header strip on the auth cards. Always a
 *             stacked lockup, with "CALCULATOR" letter-spaced underneath.
 *
 * `font-display` resolves to the --font-display theme token (Outfit Variable,
 * bundled via @fontsource in main.tsx). Body text is untouched by this.
 */

type WordmarkProps = {
	size?: "nav" | "card"
}

export const Wordmark: React.FC<WordmarkProps> = ({ size = "nav" }) => {
	if (size === "card") {
		return (
			<div className="flex flex-col items-center gap-1.5 py-1 text-center select-none">
				<span className="font-display text-3xl leading-none font-semibold tracking-tight text-gray-100">
					<span className="text-brand">Uma</span> <span className="wordmark-second">Carat</span>
				</span>
				<span className="font-display text-xs leading-none font-medium tracking-[0.38em] text-gray-400 uppercase">
					{/* Trailing space offsets the last letter's tracking so the word
					    stays optically centred under "Uma Carat". */}
					Calculator{" "}
				</span>
			</div>
		)
	}

	return (
		<Link
			to="/"
			className="wordmark-nav font-display flex flex-col leading-none font-semibold tracking-tight text-gray-100 transition hover:text-gray-50 min-[70rem]:flex-row min-[70rem]:gap-[0.28em]"
		>
			<span className="whitespace-nowrap text-base min-[70rem]:text-xl">
				<span className="text-brand">Uma</span> <span className="wordmark-second">Carat</span>
			</span>
			<span className="whitespace-nowrap text-base min-[70rem]:text-xl">Calculator</span>
		</Link>
	)
}
