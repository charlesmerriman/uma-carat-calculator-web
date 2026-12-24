import type { LegendRace } from "../../types/legendRaceEvent"

/**
 * The game's own art for a Legend Race, alone, in a 2:1 box (every piece is
 * 2:1: 512x256 for a banner, 1024x512 for a logo), at the start of the race's
 * bar on the Timeline (LegendRaceEventRow). The caller sizes the box by its
 * height, with a class. Nothing when the race has no art.
 *
 * The art is one of two things, and the API says which (`image_is_logo`):
 *
 *   - a banner with her in it, which fills its picture edge to edge;
 *   - her name logo, which sits in the middle of a mostly empty canvas (the
 *     widest of the 45 reaches 71% of the way to the sides, most about 60%).
 *     Drawn like the banner it came out a third of the size and read as a
 *     smudge, so the logo is scaled up inside the box.
 *
 * THE SCALE IS 1.2 AND NOT MORE because nothing here clips: the tallest logo
 * (Narita Taishin's) reaches 91% of the way up, so at 1.2 its tips pass the
 * box by a twelfth of the box's height, inside the padding around it. A
 * larger scale would put ink on the neighbouring line. Only the transparent
 * canvas grows past that, which is why the picture takes no clicks: scaled, it
 * lies over the first few pixels of the text beside it.
 */
export function LegendRaceArt({ race, className }: {
	race: Pick<LegendRace, "image" | "image_is_logo">
	/** The box's height, and anything about where it sits. */
	className: string
}) {
	if (!race.image) return null
	return (
		<span data-kind={race.image_is_logo ? "logo" : "banner"} className={`block aspect-[2/1] shrink-0 ${className}`}>
			<img
				src={race.image}
				alt=""
				loading="lazy"
				decoding="async"
				className={`h-full w-full object-contain ${race.image_is_logo ? "pointer-events-none scale-120" : ""}`}
			/>
		</span>
	)
}
