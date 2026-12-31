import { FramedCard } from "../../FramedCard"
import { FramedUma } from "../../FramedUma"
import { cardFrameArt } from "../../../utils/cardFrame"
import { useOshiIds } from "../../../hooks/useOshiIds"
import type { PullCard } from "../../../utils/pullHistory"

/** Each a pair whose heights line up, but for "fill": there a grid's columns set the width and both kinds share it. */
const SIZES = {
	small: { uma: "w-9", card: "h-9" },
	medium: { uma: "w-11", card: "h-11" },
	large: { uma: "w-12 sm:w-14", card: "h-12 sm:h-14" },
	fill: { uma: "w-full", card: "w-full" },
}
export type PullCardSize = keyof typeof SIZES

/**
 * An uma or a support card in its frame. `card` is undefined for one the
 * catalogue doesn't have (an editor removed it): a grey card, never nothing,
 * so what the player recorded stays visible.
 */
export function PullCardArt({ card, size, alt = "" }: { card: PullCard | undefined; size: PullCardSize; alt?: string }) {
	const oshiIds = useOshiIds()
	if (card?.kind === "uma") {
		const { uma } = card
		return <FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} small={uma.portrait_layers_small} oshi={oshiIds.has(uma.id)} alt={alt} className={`${SIZES[size].uma} shrink-0`} />
	}
	const art = card ? cardFrameArt(card.card) : { image: null, card_type: null, rarity: null }
	return <FramedCard card={art} alt={alt} className={`${SIZES[size].card} shrink-0`} />
}
