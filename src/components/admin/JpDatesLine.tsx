/**
 * One line of JP dates: "JP 2021-03-02 to 2021-03-09" (its box and paint are
 * `.admin-jp` in admin.css).
 *
 * WHOSE DATES. A card can hold banners that ran at different times on JP (the
 * launch card holds two JP windows, a revival can end days after the banner
 * beside it), so a card's header speaks only when all of its banners agree;
 * when they don't, each banner says its own. One stretched range over both
 * would be a window JP never had. A compact line is one banner already.
 */

import type { JpDated, JpDatesProps } from "../../services/jpDatesSlot"
import { formatJpDay } from "../../utils/dateFormat"

const range = ({ jp_start_date: start, jp_end_date: end }: JpDated): string =>
	start ? [formatJpDay(start), formatJpDay(end)].filter(Boolean).join(" to ") : ""

export const JpDatesLine = ({ place, rows, card = rows }: JpDatesProps) => {
	const agree = new Set(card.map(range)).size === 1
	if ((place === "card" && !agree) || (place === "section" && agree)) return null
	// The two halves of a staggered release are two records, nearly always with
	// one pair of JP dates between them. A record without any adds nothing.
	const ranges = [...new Set(rows.map(range))].filter(Boolean)
	if (ranges.length === 0) return null
	return (
		<>
			{/* Parts it from a race card's dates, which are one run of text; gone when the line wraps there. */}
			{" "}
			<span className="admin-jp" data-place={place}>
				<span className="admin-jp__tag">JP</span>
				<span className="admin-jp__days">
					{ranges.map((text) => <span key={text}>{text}</span>)}
				</span>
			</span>
		</>
	)
}
