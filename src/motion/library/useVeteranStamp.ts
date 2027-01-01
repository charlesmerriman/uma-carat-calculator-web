import { useLayoutEffect, useRef, type RefObject } from "react"
import { motionMode } from "../../services/motionStore"
import { onceASession } from "../onceASession"
import { useMotionCode } from "../play"

const loadVeteranStamp = () => import("./veteranStamp")
/** From here her card stands beside the list (collection/VeteransTab.tsx, `lg`). */
const BESIDE_THE_LIST = "(min-width: 64rem)"

/**
 * The grade lands on a veteran's card as a press opens it, once a session each (veteranStamp.ts).
 * `chosenId` is the one a press or a link opened, `openId` whose card is drawn: beside the list that
 * is the first of it when nobody was chosen, and choosing her then opens nothing. Undefined while no card is drawn.
 *
 * Beside the list it takes Max: with three hundred veterans drawn a slow computer needs 55 ms for a frame of it.
 */
export function useVeteranStamp(card: RefObject<HTMLElement | null>, chosenId: number | null, openId: number | null | undefined): void {
	const motion = useMotionCode(loadVeteranStamp)
	/** Whose card was on screen last. Undefined until the page has drawn one: what a link opened is simply there. */
	const seen = useRef<number | null | undefined>(undefined)
	useLayoutEffect(() => {
		if (openId === undefined) return
		const was = seen.current
		// On a phone it is there and hidden until she is chosen.
		seen.current = card.current?.offsetWidth ? openId : null
		if (!motion || !card.current || seen.current === null || was === undefined || chosenId === null || chosenId !== openId || was === openId) return
		if (motionMode() !== "max" && matchMedia(BESIDE_THE_LIST).matches) return
		if (onceASession(`veteran-stamp/${openId}`)) return motion.stampOn(card.current)
	}, [motion, card, chosenId, openId])
}
