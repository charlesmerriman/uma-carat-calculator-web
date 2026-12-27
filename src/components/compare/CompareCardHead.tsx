/**
 * One compared card's column head: the card with its limit break's diamonds
 * and its name (a link to its page, whose click opens the card's popup like
 * any other card on the site), its limit break, whether its unique effect
 * counts, and copy and remove. `CompareCardPin` is its short copy for the
 * pinned row.
 *
 * The limit break is the card page's switch where a column has room for one,
 * and a dropdown where it doesn't (a phone, a tablet). Both are here and
 * compare.css shows one, so only that one is ever read out or tabbed to.
 */

import { ChevronDown, Copy, X } from "lucide-react"
import type { CatalogueSupportCard } from "../../types/pvpTeam"
import { COMPARE_LIMIT_BREAKS } from "../../utils/compareCards"
import { cardHref } from "../../utils/encyclopediaRoutes"
import { CARD_LINK_TITLE, hoverCardProps } from "../../utils/hoverCards"
import { FramedCard } from "../FramedCard"
import { Switch, TileLink } from "../encyclopedia/pieces"

/** The card page's words for them (CardEffects.tsx): the switch has no room for "0LB". */
const SWITCH_OPTIONS = COMPARE_LIMIT_BREAKS.map((word, value) => ({ value, label: word === "MLB" ? word : String(value) }))

export function CompareCardHead({ card, gameId, limitBreak, onLimitBreak, unique, onUnique, onCopy, onRemove }: {
	card: CatalogueSupportCard
	gameId: number
	/** 0 to 4. */
	limitBreak: number
	onLimitBreak: (limitBreak: number) => void
	/** Whether the unique effect counts; null when it gives nothing to count at this limit break, so there is no switch. */
	unique: boolean | null
	onUnique: (unique: boolean) => void
	/** Null when there is no place left for a copy. */
	onCopy: (() => void) | null
	onRemove: () => void
}) {
	return (
		<>
			<TileLink resource="supportcard" recordId={card.id} to={cardHref(gameId)} {...hoverCardProps("card", card.id)} title={CARD_LINK_TITLE} className="cmp-card">
				<FramedCard card={card} limitBreaks={limitBreak} className="cmp-card__art" />
				<span className="cmp-card__name">{card.name}</span>
			</TileLink>
			<span className="cmp-lb cmp-lb--switch">
				<Switch label={`Limit break, ${card.name}`} options={SWITCH_OPTIONS} value={limitBreak} onChange={onLimitBreak} oneStop />
			</span>
			<span className="cmp-lb cmp-lb--menu">
				<select aria-label={`Limit break, ${card.name}`} value={limitBreak} onChange={(event) => onLimitBreak(Number(event.target.value))}>
					{COMPARE_LIMIT_BREAKS.map((word, value) => <option key={word} value={value}>{word}</option>)}
				</select>
				<ChevronDown aria-hidden="true" />
			</span>
			{/* Always there, to hold the switch's line in the column's grid (compare.css). */}
			<span className="cmp-unique">
				{unique !== null && (
					<button type="button" aria-pressed={unique} aria-label={`Unique, ${card.name}`} title="Unique effect" onClick={() => onUnique(!unique)}>
						Unique
					</button>
				)}
			</span>
			<span className="cmp-tools">
				{onCopy && (
					<button type="button" aria-label={`Copy ${card.name}`} title="Copy" onClick={onCopy}>
						<Copy aria-hidden="true" />
					</button>
				)}
				<button type="button" aria-label={`Remove ${card.name}`} title="Remove" onClick={onRemove}>
					<X aria-hidden="true" />
				</button>
			</span>
		</>
	)
}

export function CompareCardPin({ card, limitBreak }: { card: CatalogueSupportCard; limitBreak: number }) {
	return (
		<>
			<FramedCard card={card} className="cmp-pin__art" />
			<span className="cmp-pin__name">{card.name}</span>
			<b>{COMPARE_LIMIT_BREAKS[limitBreak]}</b>
		</>
	)
}
