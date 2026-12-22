/**
 * The feed's style mix filter: how many of each running style a team has at
 * least, so two Front and one Late finds every team with those three, and one
 * Pace every team with a Pace.
 *
 * The dialog is a small table, a row per style and a column per count, and
 * stays open while the mix is built: each press asks the API again, whose
 * answer says which counts still find a team beside the rest of the mix. A
 * count that would find nothing is left out, and the grid keeps its place so
 * the others don't move under the pointer. A style no team had when the dialog
 * opened gets no row. Pressing the chosen count again takes that style off.
 */

import { useState, type CSSProperties } from "react"
import { Footprints } from "lucide-react"
import { StyleChip } from "./GalleryBits"
import { GalleryFilterDialog, GalleryFilterField } from "./GalleryFilterField"
import { choiceClass } from "./galleryStyles"
import { mixText, styleCount, withStyleCount } from "./galleryFilters"
import { STYLE_LABELS } from "../../../utils/pvpGuide"
import { MEMBER_STYLES, PVP_TEAM_SIZE } from "../../../utils/pvpTeams"
import { countLabel } from "../../../utils/plural"
import type { GalleryFeed } from "../../../types/gallery"
import type { MemberStyle } from "../../../types/pvpTeam"

const COUNTS = Array.from({ length: PVP_TEAM_SIZE }, (_, index) => index + 1)

/** "2+", and a plain "3" where there can't be more. */
const atLeast = (count: number) => (count === PVP_TEAM_SIZE ? String(count) : `${count}+`)

interface StylesFilterProps {
	styles: MemberStyle[]
	choices: NonNullable<GalleryFeed["styles"]>
	onFilter: (styles: MemberStyle[]) => void
}

export function GalleryStylesFilter(props: StylesFilterProps) {
	const { styles, onFilter } = props
	const [open, setOpen] = useState(false)
	return (
		<GalleryFilterField
			label="Filter by styles"
			applied={styles.length > 0 ? mixText(styles) : null}
			face={
				// A dot per uma asked for, in the colours StyleChip gives them.
				<span className="flex shrink-0 gap-1 pl-1" aria-hidden="true">
					{styles.map((style, at) => (
						<span
							key={at}
							className="h-2.5 w-2.5 rounded-full bg-(--style-color)"
							style={{ "--style-color": `var(--color-style-${style})` } as CSSProperties}
						/>
					))}
				</span>
			}
			icon={Footprints}
			empty="Any styles"
			clearLabel="Show every style"
			onClear={() => onFilter([])}
			open={open}
			onOpen={() => setOpen(true)}
		>
			<StylesFilterDialog {...props} onClose={() => setOpen(false)} />
		</GalleryFilterField>
	)
}

function StylesFilterDialog({ styles, choices, onFilter, onClose }: StylesFilterProps & { onClose: () => void }) {
	const offered = (style: MemberStyle) => styles.includes(style) || choices.some((choice) => choice.style === style)
	// The rows it opened with stay while the mix narrows what is left.
	const [atOpen] = useState(() => MEMBER_STYLES.filter(offered))
	return (
		<GalleryFilterDialog label="Filter by styles" title="Show teams with" small onClose={onClose}>
			<ul className="flex flex-col gap-2">
				{MEMBER_STYLES.filter((style) => atOpen.includes(style) || offered(style)).map((style) => {
					const wanted = styleCount(styles, style)
					return (
						<li key={style} className="grid grid-cols-[5.5rem_repeat(3,minmax(0,1fr))] items-center gap-2" aria-label={STYLE_LABELS[style]}>
							<StyleChip style={style} />
							{COUNTS.map((count) => {
								const found = choices.find((choice) => choice.style === style && choice.at_least === count)?.count ?? 0
								const chosen = wanted === count
								// A chosen count stays even when it finds nothing (a link's), to be taken off.
								if (!found && !chosen) return <span key={count} className="h-12" aria-hidden="true" />
								return (
									<button
										key={count}
										type="button"
										aria-pressed={chosen}
										aria-label={`${atLeast(count)} ${STYLE_LABELS[style]}, ${countLabel(found, "team")}`}
										onClick={() => onFilter(withStyleCount(styles, style, chosen ? 0 : count))}
										className={`flex h-12 flex-col items-center justify-center ${choiceClass(chosen)}`}
									>
										<span className="text-sm font-semibold tabular-nums leading-tight text-gray-100">{atLeast(count)}</span>
										<span className="text-[10px] leading-tight text-gray-400">{countLabel(found, "team")}</span>
									</button>
								)
							})}
						</li>
					)
				})}
			</ul>
		</GalleryFilterDialog>
	)
}
