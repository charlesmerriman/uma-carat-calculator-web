import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import type { LegendRace } from "../../types/legendRaceEvent"

/** Per size: the race art's height and the framed portrait's width. */
const SIZES = {
	small: { art: "h-14", uma: "w-12" },
	large: { art: "h-24", uma: "w-20" },
} as const

/**
 * A Legend Race's picture, on its event's card and on its Timeline row. The
 * game's race art is either a banner with her in it, drawn alone, or her name
 * logo, drawn after her framed portrait so every race shows a face (the
 * owner, 2026-12-01). The API says which (`image_is_logo`); a race with no art
 * is her portrait alone, as every uma is drawn.
 */
export function LegendRacePicture({ race, size }: { race: LegendRace; size: keyof typeof SIZES }) {
	const oshiIds = useOshiIds()
	const { art, uma } = SIZES[size]
	const portrait = (
		<FramedUma src={race.portrait} layers={race.portrait_layers} oshi={oshiIds.has(race.uma_id)} className={`${uma} shrink-0`} />
	)
	if (!race.image) return portrait
	const picture = <img src={race.image} alt="" loading="lazy" decoding="async" className={`${art} w-auto shrink-0 object-contain`} />
	if (!race.image_is_logo) return picture
	return (
		<span className="flex shrink-0 items-center gap-2">
			{portrait}
			{picture}
		</span>
	)
}
