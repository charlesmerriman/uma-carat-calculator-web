import cardGlow from "../assets/ssr-glow-card.webp"
import umaGlow from "../assets/ssr-glow-uma.webp"

/**
 * The game's glow behind an SSR or ★3 pull: a step-up's guaranteed card
 * (selectors/SelectorTile) and the pull simulator's ten boxes. The caller makes
 * the art's box `relative` and the ROW `isolate`, so the glow goes behind every
 * card of the row, its neighbours too.
 *
 * The card's edge sits on the brightest line of its band, 15px in from each side
 * of the 135 by 171 picture. The uma's band is thinner and paler, so her edge
 * sits just inside that line (11px in, of 125): on it, the glow all but vanished
 * on a light theme, and any further in, the band's rounder corners leave a gap
 * at hers. The insets below are those as a share of the art inside them (105 by
 * 141, 103 square).
 */
export function SsrGlow({ uma }: { uma: boolean }) {
	return (
		<img
			src={uma ? umaGlow : cardGlow}
			alt=""
			aria-hidden="true"
			className={`absolute -z-10 max-w-none ${
				uma ? "top-[-10.68%] left-[-10.68%] h-[121.36%] w-[121.36%]" : "top-[-10.64%] left-[-14.29%] h-[121.28%] w-[128.57%]"
			}`}
		/>
	)
}
