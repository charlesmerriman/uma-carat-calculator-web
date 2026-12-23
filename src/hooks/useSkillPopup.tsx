/**
 * A skill's popup on any link to its page: the Encyclopedia's skill rows
 * (encyclopedia/skillRows.tsx, whose header says why a click opens the card
 * and not the page) and the Team Trials planner's gold chips
 * (team-trials/TrialsCardPicker.tsx).
 */

import { useState, type MouseEvent } from "react"
import { SkillHoverCard, type PopupSkill } from "../components/encyclopedia/SkillHover"
import { useHoverPopup } from "../components/pvp/hoverPopup"
import { skillHref } from "../utils/skillSearch"

/**
 * Stops a plain click or tap on a skill's link from following its link, so the popup
 * hook's own click and tap handlers pin the card instead. In the CAPTURE
 * phase: react-router's Link skips navigation when the event arrives already
 * defaultPrevented. A keyboard's Enter (`detail` 0) and a click with a
 * modifier key still follow the link; a middle click never fires `click`.
 */
function keepPlainClickOnLink(event: MouseEvent<HTMLAnchorElement>) {
	if (event.detail === 0 || event.button !== 0) return
	if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
	event.preventDefault()
}

/**
 * A link to a skill's page whose hover shows the skill's card and whose plain
 * click or tap pins it (keepPlainClickOnLink says which presses
 * still follow the link).
 * Spread `linkProps` on a <Link> and draw `popup` beside it, never inside it.
 *
 * `overPicker`: the link sits in a full-window picker, so the card draws above
 * that (useHoverPopup).
 */
export function useSkillPopup(skill: PopupSkill, { overPicker }: { overPicker?: boolean } = {}) {
	// Fetch on the first hover and keep asking after it closes, so the card
	// doesn't empty while it fades out.
	const [wanted, setWanted] = useState(false)
	const { referenceProps, popup, pinned } = useHoverPopup("bottom-start", {
		pin: true,
		overPicker,
		onOpenChange: (open) => open && setWanted(true),
	})
	return {
		linkProps: { ...referenceProps, onClickCapture: keepPlainClickOnLink, to: skillHref(skill.game_id) },
		popup: popup(<SkillHoverCard skill={skill} wanted={wanted} pinned={pinned} />, "w-80"),
	}
}
