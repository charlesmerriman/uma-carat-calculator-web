/**
 * Compare's card picker: the team builder's (PvpCardPicker) with where a card
 * is out as a switch under its header, as Team Trials' has its release switch.
 * Any card may go in more than once, so it refuses none. Like the team's, its
 * filters stay until the page reloads.
 */

import { useContext, useMemo, useState } from "react"
import { AuthContext } from "../../services/AuthContext"
import { useRoster } from "../../services/rosterQueries"
import type { CatalogueSkill, CatalogueSupportCard } from "../../types/pvpTeam"
import { WHERE_OPTIONS, type WhereFilter } from "../../utils/encyclopedia"
import { ownedForPicker } from "../../utils/roster"
import { Switch } from "../encyclopedia/pieces"
import { PvpCardPicker } from "../pvp/PvpCardPicker"

const NO_PICKS = new Set<number>()
/** Read only for an uma's letters; a support card has none. */
const NO_EVENT = { surface_type: "", distance: "", length: "" }
const anyCard = () => null

let rememberedWhere: WhereFilter = "all"

export function CompareCardPicker({ cards, skillsById, onPick, onClose }: {
	/** Every card with a page. */
	cards: CatalogueSupportCard[]
	skillsById: Map<number, CatalogueSkill>
	onPick: (gameId: number) => void
	onClose: () => void
}) {
	const roster = useRoster(Boolean(useContext(AuthContext)?.isLoggedIn))
	const owned = useMemo(() => ownedForPicker(roster.data, "support"), [roster.data])
	const [where, setWhere] = useState(rememberedWhere)
	const items = useMemo(
		() => (where === "all" ? cards : cards.filter((card) => Boolean(card.on_global) === (where === "global"))),
		[cards, where]
	)
	return (
		<PvpCardPicker
			pool="support"
			items={items}
			owned={owned}
			place="compare"
			title="Add a card"
			skillsById={skillsById}
			event={NO_EVENT}
			style={null}
			recommended={NO_PICKS}
			blockReason={anyCard}
			tabs={
				// `enc-page` holds the colours the switch is drawn in.
				<div className="enc-page">
					<div>
						<Switch
							label="Where"
							options={WHERE_OPTIONS}
							value={where}
							onChange={(next) => {
								setWhere(next)
								rememberedWhere = next
							}}
						/>
					</div>
				</div>
			}
			pageLinks
			selectedId={null}
			onPick={(id) => {
				const gameId = cards.find((card) => card.id === id)?.game_id
				if (gameId != null) onPick(gameId)
			}}
			onClose={onClose}
		/>
	)
}
