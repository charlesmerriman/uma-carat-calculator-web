/**
 * What a skill's popup holds: the guide's own skill card (pvp/SkillDetail.tsx),
 * its body fetched once per skill. Opened by hooks/useSkillPopup.tsx, and by a
 * skill named in a player's note (pvp/PvpTiles.tsx, SkillMention's `fullCard`).
 */

import { useSkillPage } from "../../services/encyclopediaQueries"
import { detailToCardSkill, rowToCardSkill } from "../../utils/skillCard"
import { SkillDetail } from "../pvp/SkillDetail"
import type { PvpSkillRef } from "../../types/pvpGuide"

/** What the card's header draws before the full skill lands. */
export type PopupSkill = Parameters<typeof rowToCardSkill>[0]

/** The card's body: the full skill once fetched, the row's own header until then. */
export function SkillHoverCard({ skill, wanted, pinned }: { skill: PopupSkill; wanted: boolean; pinned: boolean }) {
	// Only a pinned card takes the pointer, so only it offers "Open Encyclopedia".
	return <SkillPageCard gameId={wanted ? skill.game_id : null} start={rowToCardSkill(skill)} link={pinned} />
}

/** The whole card for one skill, fetched by its game id; `start` is what shows until it lands (or if it never does). */
export function SkillPageCard({ gameId, start, link }: { gameId: number | null; start: PvpSkillRef; link: boolean }) {
	const page = useSkillPage(gameId)
	if (page.data) return <SkillDetail skill={detailToCardSkill(page.data)} link={link} full />
	return (
		<>
			<SkillDetail skill={start} link={link} full />
			{!page.isError && <span className="enc-skeleton mt-1 block h-3 w-3/4 rounded" role="status" aria-label="Loading the skill" />}
		</>
	)
}
