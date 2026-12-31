/**
 * A banner's full pool (GET /gacha-pools/<uma|support>/<banner id>), from the
 * game's own files. Mirrors backend/calculatorapi/views/gacha_pool.py.
 */
import type { PortraitLayers } from "./portraitLayers"

export interface PoolCard {
	/** Our row, or null for a card the site has none for. */
	id: number | null
	game_id: number
	name: string
	/** The POOL's: 3 = ★3/SSR, 2 = ★2/SR, 1 = ★1/R. An uma not on Global yet has none anywhere else. */
	rarity: number
	/** A featured card's own chance, a DECIMAL. Null on the rest, which share what is left of their rarity evenly. */
	rate: number | null
	image: string | null
	/** An uma's. */
	portrait?: string | null
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	/** A support card's. */
	image_borderless?: string | null
	card_type?: string | null
}

export interface GachaPool {
	/** The game's own banner id. */
	gacha: number
	/** Each rarity's chance on a pull, as DECIMALS. */
	odds: Record<1 | 2 | 3, number>
	/** Top rarity first. */
	cards: PoolCard[]
}
