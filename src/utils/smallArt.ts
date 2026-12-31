/**
 * Which of a picture's two files the browser downloads: the full one, or the
 * small copy the API sends beside it (`portrait_layers_small`, `image_small`).
 *
 * The browser decides, because only it knows the screen. A 60px face needs 60
 * pixels on a plain monitor and 180 on a phone, whose screen has three to
 * each. The small copy is drawn exactly where it has enough of them, so nothing
 * is ever softer than the full file would be.
 */

/** The width of each kind of small copy, in pixels: the API's small_uma_art.py and light_pictures.py. */
export const SMALL_UMA_WIDTH = 192
export const SMALL_PICTURE_WIDTH = 480

/**
 * The `srcSet` and `sizes` of an <img> whose `src` is the full file, or nothing
 * when there is no copy yet or nobody said how wide it is drawn.
 *
 * `sizes` is that width: pixels, or the attribute's own words where it changes
 * with the window ("(min-width: 48rem) 80px, 64px"). Too small a number is a
 * blurry picture, so round up.
 *
 * The full file is DECLARED one pixel wider than the copy, whatever its real
 * width. Told the truth, Chrome takes the nearer of the two and stretches the
 * copy by up to 40%. One pixel apart, every browser changes over where the copy
 * runs out.
 */
export function smallCopy(small: string | null | undefined, full: string, width: number, sizes: number | string | null | undefined): { srcSet?: string; sizes?: string } {
	if (!small || !sizes) return {}
	return { srcSet: `${small} ${width}w, ${full} ${width + 1}w`, sizes: typeof sizes === "number" ? `${sizes}px` : sizes }
}

const ACROSS = /^(?:\S+:)?(?:w|size)-(.+)$/
const DOWN = /^(?:\S+:)?h-(.+)$/

/**
 * The widest a class can make a square picture, in pixels: 56 for `w-14`, and
 * for `w-12 sm:w-14`, and for `h-14`. Null when it names no width, or one that
 * depends on the page around it (`w-full`, `w-[2.4em]`).
 */
export function widthInClass(className: string): number | null {
	const words = className.split(/\s+/)
	const named = (pattern: RegExp) => words.flatMap((word) => word.match(pattern)?.[1] ?? [])
	const across = named(ACROSS)
	const widths = (across.length > 0 ? across : named(DOWN)).map((size) => {
		const [, rem] = size.match(/^\[([\d.]+)rem\]$/) ?? []
		// Tailwind's unit is 0.25rem, and nothing here changes the 16px root.
		return rem ? Number(rem) * 16 : Number(size) * 4
	})
	const widest = Math.max(0, ...widths)
	return widest > 0 ? widest : null
}
