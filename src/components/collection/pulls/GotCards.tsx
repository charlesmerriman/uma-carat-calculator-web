import type { PullCard } from "../../../utils/pullHistory"
import type { PulledCard } from "../../../types/pullRecord"
import { PullCardArt } from "./PullCardArt"

/** The cards a record holds, one tile each with its copies. The caller lays them out. */
export function GotCards({ cards, cardsById }: { cards: readonly PulledCard[]; cardsById: ReadonlyMap<number, PullCard> }) {
	return cards.map(({ card, pulled, exchanged }) => {
		const known = cardsById.get(card)
		const copies = pulled + exchanged
		const name = known?.name ?? `Card ${card}`
		return (
			<span key={card} className="relative flex" title={`${name} ×${copies}`}>
				<PullCardArt card={known} size="small" alt={`${name}, ${copies}`} />
				{copies > 1 && (
					<span className="art-badge absolute -bottom-1 -right-1 rounded px-1 text-[10px] font-bold leading-4" aria-hidden="true">
						×{copies}
					</span>
				)}
			</span>
		)
	})
}
