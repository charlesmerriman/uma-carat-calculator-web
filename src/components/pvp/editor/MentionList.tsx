/**
 * The names a mention box offers (hooks/useMentionBox.ts), hanging under the
 * box: each uma with her face, each skill with its icon. Drawn only while
 * there is something to offer.
 *
 * `inFlow`: the list takes its own space under the box instead of floating
 * over what comes next. For a box inside a card that clips (the phone's banner
 * card, a campaign's card): there a floating list is cut off at the card's
 * edge, and bringing it into view slides the card's insides, box and all, up
 * and out of sight.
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

/**
 * Bring the list into view, above the phone's keyboard. The keyboard covers the
 * page without making it shorter, and scrollIntoView doesn't know: only
 * visualViewport does.
 */
function reveal(list: HTMLElement | null) {
	const visible = window.visualViewport
	if (!list) return
	const covered = visible ? document.documentElement.clientHeight - (visible.offsetTop + visible.height) : 0
	list.style.scrollMarginBottom = `${Math.max(0, Math.round(covered))}px`
	list.scrollIntoView?.({ block: "nearest" })
}

export function MentionList({ id, box, inFlow = false }: { id: string; box: ReturnType<typeof useMentionBox>; inFlow?: boolean }) {
	const count = box.suggestions.length
	const open = count > 0
	// The list hangs under the box, so near the foot of a dialog or the screen
	// it would open out of sight. Again when it gets longer, and when the
	// keyboard comes up after it (a tool tapped before the box was).
	useEffect(() => {
		if (count === 0) return
		const show = () => reveal(document.getElementById(id))
		show()
		const visible = window.visualViewport
		visible?.addEventListener("resize", show)
		return () => visible?.removeEventListener("resize", show)
	}, [count, id])
	if (!open) return null
	return (
		<ul
			id={id}
			role="listbox"
			aria-label={box.naming === "uma" ? "Uma names" : "Skill names"}
			className={`${inFlow ? "" : "absolute left-0 top-full z-30 shadow-lg"} mt-1 max-h-56 w-72 max-w-full overflow-y-auto rounded-lg border border-gray-600 bg-gray-900 py-1 text-sm`}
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
						<FramedUma src={suggestion.uma.portrait} layers={suggestion.uma.portrait_layers} small={suggestion.uma.portrait_layers_small} alt="" className="w-6 shrink-0" />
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
