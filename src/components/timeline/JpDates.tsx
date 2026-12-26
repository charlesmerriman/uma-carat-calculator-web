import { useJpDatesDrawing, type JpDatesProps } from "../../services/jpDatesSlot"

/**
 * Admin mode's JP dates, at one spot of a card. Nothing at all, not even a
 * wrapper, unless an editor has switched them on (services/jpDatesSlot.ts).
 */
export function JpDates(props: JpDatesProps) {
	const draw = useJpDatesDrawing()
	return draw && draw(props)
}
