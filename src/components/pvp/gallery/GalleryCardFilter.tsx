/**
 * The feed's support card filter: teams with this card in any of their decks,
 * the borrowed slot included. The uma filter's field and picker, with the
 * cards framed as everywhere (FramedCard) and offered by the API's `cards`
 * tally, so every tile finds something. The search also reads a card's title,
 * since several cards share an uma's name.
 */

import { useState } from "react"
import { Layers } from "lucide-react"
import { GalleryFilterDialog, GalleryFilterField, PictureChoice, PictureChoices } from "./GalleryFilterField"
import { FramedCard } from "../../FramedCard"
import { countLabel } from "../../../utils/plural"
import type { PvpCatalogueIndex } from "../../../hooks/usePvpCatalogue"
import { nameMatches } from "../../../utils/searchText"
import { nicknamesOf } from "../../../utils/characterNicknames"
import { useCharacterNicknames } from "../../../hooks/useCharacterNicknames"
import type { GalleryFeed } from "../../../types/gallery"

interface CardFilterProps {
	card: number | null
	choices: NonNullable<GalleryFeed["cards"]>
	index: Pick<PvpCatalogueIndex, "cardsById">
	onFilter: (card: number | null) => void
}

const nameIn = (index: CardFilterProps["index"], id: number) => index.cardsById.get(id)?.name ?? "Unknown card"

/** A card's art, or a grey tile once it has left the catalogue. */
function CardFace({ id, index, className }: { id: number; index: CardFilterProps["index"]; className: string }) {
	const card = index.cardsById.get(id)
	return card ? <FramedCard card={card} className={className} /> : <span className={`block aspect-[3/4] rounded bg-gray-700 ${className}`} aria-hidden="true" />
}

export function GalleryCardFilter(props: CardFilterProps) {
	const { card, index, onFilter } = props
	const [open, setOpen] = useState(false)
	return (
		<GalleryFilterField
			label="Filter by support card"
			applied={card === null ? null : nameIn(index, card)}
			face={card !== null && <CardFace id={card} index={index} className="w-[1.3rem] shrink-0" />}
			icon={Layers}
			empty="Any card"
			clearLabel="Show every card"
			onClear={() => onFilter(null)}
			open={open}
			onOpen={() => setOpen(true)}
		>
			<CardFilterDialog {...props} onClose={() => setOpen(false)} />
		</GalleryFilterField>
	)
}

function CardFilterDialog({ card, choices, index, onFilter, onClose }: CardFilterProps & { onClose: () => void }) {
	const [search, setSearch] = useState("")
	const nicknames = useCharacterNicknames()
	const options =
		card !== null && !choices.some((entry) => entry.support_card === card) ? [...choices, { support_card: card, count: 0 }] : choices
	const needle = search.trim().toLocaleLowerCase()
	const matching = options.filter((entry) => {
		const found = index.cardsById.get(entry.support_card)
		return nameMatches(needle, nameIn(index, entry.support_card), found?.title, ...nicknamesOf(found?.character_id, nicknames))
	})
	const pick = (next: number | null) => {
		if (next !== card) onFilter(next)
		onClose()
	}

	return (
		<GalleryFilterDialog
			label="Filter by support card"
			title="Show teams with"
			search={{ value: search, placeholder: "Search cards…", label: "Search cards", onChange: setSearch }}
			onClose={onClose}
		>
			<PictureChoices
				noMatch={needle && matching.length === 0 ? "No cards match that search." : null}
				any={
					!needle && (
						<PictureChoice
							face={
								<span className="flex aspect-[3/4] w-20 items-center justify-center rounded-lg bg-gray-800 text-gray-400">
									<Layers className="h-8 w-8" aria-hidden="true" />
								</span>
							}
							name="Any card"
							note="Every team"
							current={card === null}
							onPick={() => pick(null)}
						/>
					)
				}
			>
				{matching.map((entry) => (
					<PictureChoice
						key={entry.support_card}
						face={<CardFace id={entry.support_card} index={index} className="w-20" />}
						name={nameIn(index, entry.support_card)}
						note={countLabel(entry.count, "team")}
						current={entry.support_card === card}
						onPick={() => pick(entry.support_card)}
					/>
				))}
			</PictureChoices>
		</GalleryFilterDialog>
	)
}
