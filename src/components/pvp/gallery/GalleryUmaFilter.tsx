/**
 * The feed's uma filter: a field that shows the uma applied (framed, the
 * way every uma on the site is drawn) and opens a search-and-grid picker to
 * change it. It replaced a native <select>, which could only print names.
 *
 * The picker offers what the API's `umas` tally offers: only umas on teams
 * that match the other filters, most used first, each with its team count, so
 * every tile finds something. With the win filter on, those are the winners.
 * An uma applied that finds nothing (from a link, or one who never won) still
 * shows, at 0, so the picker shows what is applied. "Any uma" is the
 * first tile, and the field's X clears it too.
 */

import { useState } from "react"
import { Users } from "lucide-react"
import { UmaPortrait } from "./GalleryBits"
import { GalleryFilterDialog, GalleryFilterField, PictureChoice, PictureChoices } from "./GalleryFilterField"
import { countLabel } from "../../../utils/plural"
import type { PvpCatalogueIndex } from "../../../hooks/usePvpCatalogue"
import { nameMatches } from "../../../utils/searchText"
import { nicknamesOf } from "../../../utils/characterNicknames"
import { useCharacterNicknames } from "../../../hooks/useCharacterNicknames"
import type { GalleryFeed } from "../../../types/gallery"

interface UmaFilterProps {
	uma: number | null
	choices: GalleryFeed["umas"]
	index: Pick<PvpCatalogueIndex, "umasById">
	onFilter: (uma: number | null) => void
}

const nameIn = (index: UmaFilterProps["index"], id: number) => index.umasById.get(id)?.name ?? "Unknown uma"

export function GalleryUmaFilter(props: UmaFilterProps) {
	const { uma, index, onFilter } = props
	const [open, setOpen] = useState(false)
	return (
		<GalleryFilterField
			label="Filter by uma"
			applied={uma === null ? null : nameIn(index, uma)}
			face={uma !== null && <UmaPortrait uma={index.umasById.get(uma)} className="w-7 shrink-0" />}
			icon={Users}
			empty="Any uma"
			clearLabel="Show every uma"
			onClear={() => onFilter(null)}
			open={open}
			onOpen={() => setOpen(true)}
		>
			<UmaFilterDialog {...props} onClose={() => setOpen(false)} />
		</GalleryFilterField>
	)
}

function UmaFilterDialog({ uma, choices, index, onFilter, onClose }: UmaFilterProps & { onClose: () => void }) {
	const [search, setSearch] = useState("")
	const nicknames = useCharacterNicknames()
	const options = uma !== null && !choices.some((entry) => entry.uma === uma) ? [...choices, { uma, count: 0 }] : choices
	const needle = search.trim().toLocaleLowerCase()
	// A stand-in is nobody to look for.
	const matching = options.filter((entry) =>
		!index.umasById.get(entry.uma)?.placeholder && nameMatches(needle, nameIn(index, entry.uma), ...nicknamesOf(index.umasById.get(entry.uma)?.character_id, nicknames))
	)
	const pick = (next: number | null) => {
		if (next !== uma) onFilter(next)
		onClose()
	}

	return (
		<GalleryFilterDialog
			label="Filter by uma"
			title="Show Teams With"
			search={{ value: search, placeholder: "Search umas…", label: "Search umas", onChange: setSearch }}
			onClose={onClose}
		>
			<PictureChoices
				noMatch={needle && matching.length === 0 ? "No umas match that search." : null}
				any={
					!needle && (
						<PictureChoice
							// The size of a framed tile, so the row lines up.
							face={
								<span className="flex aspect-square w-20 items-center justify-center rounded-lg bg-gray-800 text-gray-400">
									<Users className="h-8 w-8" aria-hidden="true" />
								</span>
							}
							name="Any uma"
							note="Every team"
							current={uma === null}
							onPick={() => pick(null)}
						/>
					)
				}
			>
				{matching.map((entry) => (
					<PictureChoice
						key={entry.uma}
						face={<UmaPortrait uma={index.umasById.get(entry.uma)} className="w-20" />}
						name={nameIn(index, entry.uma)}
						note={countLabel(entry.count, "team")}
						current={entry.uma === uma}
						onPick={() => pick(entry.uma)}
					/>
				))}
			</PictureChoices>
		</GalleryFilterDialog>
	)
}
