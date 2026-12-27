import type { PullCard } from "../../../utils/pullHistory"
import type { PulledCard } from "../../../types/pullRecord"
import { PullCardArt, type PullCardSize } from "./PullCardArt"

/** A tile draws this many at full size, three to a line; more go smaller, five to a line (PullTile.tsx). */
export const FULL_SIZE_MAX = 6

/** The cards a record holds, one picture each with its copies. The caller lays them out, and with "fill" its layout sizes them (`data-kind`: a row draws umas and cards at one height). `data-stretch` is stretch.ts's. */
export function GotCards({ cards, cardsById, size }: { cards: readonly PulledCard[]; cardsById: ReadonlyMap<number, PullCard>; size: PullCardSize }) {
	// A full-size picture has room for a count that reads across the page.
	const badge = size === "fill" && cards.length <= FULL_SIZE_MAX ? "px-1.5 text-xs leading-5" : "px-1 text-[11px] leading-4"
	return cards.map(({ card, pulled, exchanged }) => {
		const known = cardsById.get(card)
		const copies = pulled + exchanged
		const name = known?.name ?? `Card ${card}`
		return (
			<span key={card} className="relative block" title={`${name} ×${copies}`} data-kind={known?.kind ?? "card"} data-stretch="picture">
				<PullCardArt card={known} size={size} alt={`${name}, ${copies}`} />
				{copies > 1 && (
					<span className={`art-badge absolute -bottom-1 -right-1 rounded font-bold ${badge}`} aria-hidden="true">
						×{copies}
					</span>
				)}
			</span>
		)
	})
}
