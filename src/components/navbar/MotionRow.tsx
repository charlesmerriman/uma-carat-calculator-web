import { Film } from "lucide-react"
import { MOTION_MODES, setMotionMode, useMotionMode, type MotionMode } from "../../services/motionStore"

const LABEL: Record<MotionMode, string> = { none: "None", normal: "Normal", max: "Max" }

/** How much of the site moves, picked in the menu beside the theme (services/motionStore.ts). The menu stays open, as after a theme. */
export const MotionRow = () => {
	const mode = useMotionMode()
	return (
		<div className="flex items-center gap-2.5 py-1 pl-2.5 pr-1 text-sm text-gray-300">
			<Film className="h-4 w-4 shrink-0" aria-hidden="true" />
			<span className="flex-1">Animations</span>
			<div role="group" aria-label="Animations" className="switch-tray">
				{MOTION_MODES.map((choice) => (
					<button key={choice} type="button" aria-pressed={mode === choice} onClick={() => setMotionMode(choice)} className="px-2 text-xs">
						{LABEL[choice]}
					</button>
				))}
			</div>
		</div>
	)
}
