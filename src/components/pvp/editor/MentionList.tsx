/**
 * The names a mention box offers (hooks/useMentionBox.ts), hanging under the
 * box: each uma with her face, each skill with its icon. Drawn only while
 * there is something to offer.
 */

import { useEffect } from "react"
import type { useMentionBox } from "../../../hooks/useMentionBox"
import type { CatalogueSkill } from "../../../types/pvpTeam"
import { isInheritedCopy } from "../../../utils/catalogueMentions"
import { FramedUma } from "../../FramedUma"

/** The grey word that tells a unique from its inherited copy in the list; nothing for other skills. */
function kindWord(skill: CatalogueSkill): string {
	if (isInheritedCopy(skill)) return "inherited"
	return skill.rarity >= 3 && skill.rarity <= 5 ? "unique" : ""
}

export function MentionList({ id, box }: { id: string; box: ReturnType<typeof useMentionBox> }) {
	const open = box.suggestions.length > 0
	// The list hangs under the box, so near the foot of a dialog it would open
	// out of sight.
	useEffect(() => {
		if (open) document.getElementById(id)?.scrollIntoView?.({ block: "nearest" })
	}, [open, id])
	if (!open) return null
	return (
		<ul
			id={id}
			role="listbox"
			aria-label={box.naming === "uma" ? "Uma names" : "Skill names"}
			className="absolute left-0 top-full z-30 mt-1 max-h-56 w-72 max-w-full overflow-y-auto rounded-lg border border-gray-600 bg-gray-900 py-1 text-sm shadow-lg"
		>
			{box.suggestions.map((suggestion, position) => (
				<li
					key={suggestion.insert}
					role="option"
					aria-selected={position === box.highlighted}
					// mousedown, so the field's blur (which hides the list) comes after.
					onMouseDown={(mouse) => {
						mouse.preventDefault()
						box.insertMention(suggestion)
					}}
					className={`flex cursor-pointer items-center gap-2 px-3 py-1 ${position === box.highlighted ? "bg-gray-700 text-brand" : "text-gray-200 hover:bg-gray-800"}`}
				>
					{suggestion.uma ? (
						<FramedUma src={suggestion.uma.portrait} layers={suggestion.uma.portrait_layers} alt="" className="w-6 shrink-0" />
					) : suggestion.skill.image ? (
						<img src={suggestion.skill.image} alt="" className="h-4 w-4 shrink-0" loading="lazy" decoding="async" />
					) : (
						<span className="h-4 w-4 shrink-0 rounded-full bg-gray-700" aria-hidden="true" />
					)}
					<span className="min-w-0 flex-1 truncate">{suggestion.uma ? suggestion.uma.name : suggestion.skill.name}</span>
					{suggestion.skill && kindWord(suggestion.skill) && (
						<span className="shrink-0 text-xs text-gray-400">{kindWord(suggestion.skill)}</span>
					)}
				</li>
			))}
		</ul>
	)
}
