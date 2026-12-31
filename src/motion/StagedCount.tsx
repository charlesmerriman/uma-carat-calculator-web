import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react"
import { useLocation } from "react-router-dom"
import type { LucideIcon } from "lucide-react"
import { useCalculatorDataSafe } from "../services/CalculatorContext"
import { canPlay } from "./play"
import { sawStaged, stagedCountState, subscribeToStagedCount } from "./stagedCount"

/** The page the staged banners wait on. */
const CALCULATOR_PATH = "/app"

/**
 * The Calculator's icon in the top bar with Animations on Full: it counts the
 * banners staged since the Calculator was last open, and bumps when one lands
 * (motion/timeline/stageFlight.ts). On None and Some the bar draws the plain icon.
 */
export function StagedCount({ icon: Icon }: { icon: LucideIcon }) {
	const isOpen = useLocation().pathname === CALCULATOR_PATH
	const staged = useCalculatorDataSafe()?.stagedBanners
	const { seen, onTheWay } = useSyncExternalStore(subscribeToStagedCount, stagedCountState, stagedCountState)
	const isSeen = isOpen || !staged?.length
	useEffect(() => {
		if (isSeen) sawStaged((staged ?? []).flatMap(({ tempId }) => tempId ?? []))
	}, [isSeen, staged])

	const waiting = (staged ?? []).filter(({ tempId }) => tempId !== undefined && !seen.has(tempId)).length
	const count = isOpen ? 0 : Math.max(0, waiting - onTheWay)

	const box = useRef<HTMLSpanElement>(null)
	const last = useRef(count)
	useLayoutEffect(() => {
		const landed = count > last.current
		last.current = count
		if (!landed || !canPlay() || !box.current) return
		const [icon, badge] = box.current.children
		icon.animate(
			[{ transform: "none" }, { transform: "translateY(3px) scale(1.12)", offset: 0.3 }, { transform: "translateY(-2px)", offset: 0.65 }, { transform: "none" }],
			{ duration: 340, easing: "ease-out" }
		)
		badge?.animate([{ transform: "scale(0.2)" }, { transform: "scale(1.35)", offset: 0.55 }, { transform: "none" }], { duration: 320, easing: "ease-out" })
	}, [count])

	return (
		<span ref={box} data-staged-icon="" className="relative shrink-0">
			<Icon className="h-4 w-4" />
			{count > 0 && (
				// The bell's badge, on this icon's corner.
				<span
					title={`${count} staged`}
					className="absolute -top-2 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] leading-none font-bold text-gray-900"
				>
					{count}
					<span className="sr-only"> staged,</span>
				</span>
			)}
		</span>
	)
}
