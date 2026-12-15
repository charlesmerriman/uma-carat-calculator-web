/**
 * A team's debuffer: the guides' red "D" (utils/pvpGuide.ts `CompPlace`, the
 * chip GuideBand's team comps draw), so a debuffer on a team and in a guide's
 * comp read as one idea. The colour is `--color-role-debuffer` (index.css),
 * never a hard-coded red: a theme may set its own.
 *
 *   md  the guides' size (20px): My team, the gallery, the share picture
 *   sm  16px, for a line that is held to a fixed height (CM Runs, the team window)
 */

import { compPlaceColor, compPlaceLetter } from "../../utils/pvpGuide"

const SIZES = {
	md: "h-5 w-5 text-[9px]",
	sm: "h-4 w-4 text-[8px]",
}

export function DebufferMark({ size = "md" }: { size?: keyof typeof SIZES }) {
	return (
		<span
			role="img"
			aria-label="Debuffer"
			title="Debuffer"
			className={`grid shrink-0 place-items-center rounded font-bold text-black/75 ${SIZES[size]}`}
			style={{ background: compPlaceColor("debuffer") }}
		>
			{compPlaceLetter("debuffer")}
		</span>
	)
}
