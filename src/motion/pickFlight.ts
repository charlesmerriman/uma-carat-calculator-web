/**
 * HOW A PICTURE THAT WAS PICKED GOES INTO ITS PLACE: in a bow off its tile, at the
 * size it lands in, and with a little weight as it lands. Shared by a pick for a
 * ticket (landPick.ts) and a pick for the team (pvp/pickLands.ts).
 */

/** How many points the bow is drawn through. */
const POINTS = 14

/** The landing, once the one in the air is gone. */
export const SETTLES: Keyframe[] = [{ transform: "scale(1.09)" }, { transform: "scale(0.965)", offset: 0.38 }, { transform: "scale(1.012)", offset: 0.72 }, { transform: "none" }]
export const SETTLE_MS = 300

/** Up off its tile and over, growing to the place's size with a small swell on the way, as steps for a copy that lies in the place. */
export function bowInto(from: DOMRect, to: DOMRect): Keyframe[] {
	const [x, y, small] = [from.x - to.x, from.y - to.y, from.width / to.width]
	const up = Math.min(70, 24 + Math.hypot(x, y) * 0.09)
	return Array.from({ length: POINTS + 1 }, (_, point) => {
		const t = point / POINTS
		const way = t * t * (3 - 2 * t)
		const size = small + (1 - small) * way + 0.09 * Math.sin(Math.PI * t)
		return { transform: `translate(${x * (1 - way)}px, ${y * (1 - way) - Math.sin(Math.PI * t) * up}px) scale(${size})` }
	})
}
