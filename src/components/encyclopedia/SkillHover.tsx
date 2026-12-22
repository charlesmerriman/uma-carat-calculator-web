/**
 * What a skill's popup holds: the guide's own skill card (pvp/SkillDetail.tsx),
 * its body fetched once per skill. Opened by hooks/useSkillPopup.tsx.
 */

import { useSkillPage } from "../../services/encyclopediaQueries"
import { detailToCardSkill, rowToCardSkill } from "../../utils/skillCard"
import { SkillDetail } from "../pvp/SkillDetail"

/** What the card's header draws before the full skill lands. */
export type PopupSkill = Parameters<typeof rowToCardSkill>[0]

/** The card's body: the full skill once fetched, the row's own header until then. */
export function SkillHoverCard({ skill, wanted, pinned }: { skill: PopupSkill; wanted: boolean; pinned: boolean }) {
	const page = useSkillPage(wanted ? skill.game_id : null)
	// Only a pinned card takes the pointer, so only it offers "Open Encyclopedia".
	if (page.data) return <SkillDetail skill={detailToCardSkill(page.data)} link={pinned} full />
	return (
		<>
			<SkillDetail skill={rowToCardSkill(skill)} link={pinned} full />
			{!page.isError && <span className="enc-skeleton mt-1 block h-3 w-3/4 rounded" role="status" aria-label="Loading the skill" />}
		</>
	)
}
