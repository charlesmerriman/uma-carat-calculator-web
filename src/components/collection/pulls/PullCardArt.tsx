import { FramedCard } from "../../FramedCard"
import { FramedUma } from "../../FramedUma"
import { cardFrameArt } from "../../../utils/cardFrame"
import { useOshiIds } from "../../../hooks/useOshiIds"
import type { PullCard } from "../../../utils/pullHistory"

/** Two sizes, each a pair whose heights line up: the row's strip and the form's tiles. */
const SIZES = {
	small: { uma: "w-9", card: "h-9" },
	large: { uma: "w-12 sm:w-14", card: "h-12 sm:h-14" },
}

/**
 * An uma or a support card in its frame. `card` is undefined for one the
 * catalogue doesn't have (an editor removed it): a grey card, never nothing,
 * so what the player recorded stays visible.
 */
export function PullCardArt({ card, size, alt = "" }: { card: PullCard | undefined; size: keyof typeof SIZES; alt?: string }) {
	const oshiIds = useOshiIds()
	if (card?.kind === "uma") {
		const { uma } = card
		return <FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} oshi={oshiIds.has(uma.id)} alt={alt} className={`${SIZES[size].uma} shrink-0`} />
	}
	const art = card ? cardFrameArt(card.card) : { image: null, card_type: null, rarity: null }
	return <FramedCard card={art} alt={alt} className={`${SIZES[size].card} shrink-0`} />
}
