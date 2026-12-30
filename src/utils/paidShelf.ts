import type { BannerStepUp, PaidGameBanner } from "../types"
import { paidKind } from "./paidBanner"
import type { PaidKind } from "./paidBanner"

/**
 * How the pictures of a window's paid banners are laid out: umas in the left
 * half, support cards in the right (components/PaidPictureShelf.tsx draws it,
 * on the Timeline and the Selectors page).
 *
 * With 4 columns, 3 umas and 5 cards:
 *
 *     uma 1   uma 2   card 1   card 2
 *     uma 3   ·       card 3   card 4
 *     ·       ·       card 5   ·
 *
 * Row by row, not one long list, because the panel of a pressed picture opens
 * under its own row.
 */

/** One picture: a banner of the game, and the paid banner players plan it as. */
export interface ShelfItem {
	banner: BannerStepUp
	game: PaidGameBanner
}

export type ShelfColumns = 2 | 4

/** The step-ups first, then the Stamp Banner, then the scouts: the few before the many. */
const KIND_ORDER: PaidKind[] = ["step_up", "stamp", "scout"]

/** Every picture these paid banners have, in the order they are shown. */
export function shelfItems(banners: BannerStepUp[]): ShelfItem[] {
	const place = (banner: BannerStepUp) => KIND_ORDER.indexOf(paidKind(banner))
	return [...banners]
		.sort((a, b) => place(a) - place(b) || a.order - b.order)
		// Each paid banner's own come from the API in order.
		.flatMap((banner) => (banner.game_banners ?? []).map((game) => ({ banner, game })))
}

/** The pictures in rows. `null` is an empty place that keeps a half on its own side. */
export function shelfRows(items: ShelfItem[], columns: ShelfColumns): (ShelfItem | null)[][] {
	const umas = items.filter((item) => item.banner.card_type === "uma")
	const cards = items.filter((item) => item.banner.card_type === "support")
	if (items.length === 0) return []
	// One kind only: no halves to keep, so it takes the full width.
	if (umas.length === 0 || cards.length === 0) return inRows(items, columns)
	// Few enough for one row: an uma, a card, an uma, a card, with no gap between them.
	if (items.length <= columns) {
		const longest = Math.max(umas.length, cards.length)
		return [Array.from({ length: longest }, (_, i) => [umas[i], cards[i]]).flat().filter(Boolean)]
	}
	const half = columns / 2
	const left = inRows(umas, half)
	const right = inRows(cards, half)
	const filled = (row: ShelfItem[] = []) => Array.from({ length: half }, (_, i) => row[i] ?? null)
	return Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [...filled(left[i]), ...filled(right[i])])
}

const inRows = (items: ShelfItem[], width: number): ShelfItem[][] =>
	Array.from({ length: Math.ceil(items.length / width) }, (_, i) => items.slice(i * width, (i + 1) * width))

/**
 * Whether the rows past the first fold away behind "11 more". Not when that
 * would hide one phone row: its button takes as much room as the row.
 */
export const shelfFolds = (rows: unknown[], columns: ShelfColumns): boolean => rows.length > (columns === 2 ? 2 : 1)
