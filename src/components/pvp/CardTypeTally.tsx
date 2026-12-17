/**
 * How many cards of each type a deck holds, as the type's icon and a count:
 * "[Speed] 2 [Guts] 1 [Wit] 2 [Group] 1" (the 2026-12-15 restyle). Drawn
 * beside a guide deck's "Use this deck" and on each member of My team, where
 * the frames' own corner icons are too small to count at a glance.
 */

import { CARD_TYPE_ICONS } from "../../utils/cardTypeIcons"
import { CARD_TYPE_LABELS } from "../../utils/cardTypes"

/** The game's stat order, then Friend and Group. */
const ORDER = ["speed", "stamina", "power", "guts", "wit", "friend", "group"]

export function CardTypeTally({ types, small = false }: {
	/** Each card's `card_type`; a card with none (or an unknown type) is not counted. */
	types: Array<string | null | undefined>
	/** The smaller size, for a My team member's line. */
	small?: boolean
}) {
	const counts = new Map<string, number>()
	for (const type of types) {
		if (type && CARD_TYPE_ICONS[type]) counts.set(type, (counts.get(type) ?? 0) + 1)
	}
	const shown = ORDER.filter((type) => counts.has(type))
	if (shown.length === 0) return null
	return (
		<ul className={small ? "pvp-mix pvp-mix--sm" : "pvp-mix"} aria-label="Card types in this deck">
			{shown.map((type) => (
				<li key={type}>
					<img src={CARD_TYPE_ICONS[type]} alt={CARD_TYPE_LABELS[type]} />
					{counts.get(type)}
				</li>
			))}
		</ul>
	)
}
