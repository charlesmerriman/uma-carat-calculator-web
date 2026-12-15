import { useState } from "react"
import type { TeamTrialsRules, TrialsRaces } from "../../../types/teamTrials"
import { useAccount } from "../../../services/AuthContext"
import { shareFileName } from "../../../utils/shareFileName"
import type { TrialsBook } from "../../../utils/teamTrialsLineup"
import { ShareOption, SharePictureButton } from "../../share/SharePictureButton"
import { LineupPicture } from "./LineupPicture"

/**
 * "Share picture" on the stage: the lineup on the board as a picture
 * (LineupPicture), through the same button and panel as the pull plan's and a
 * PvP team's, so Copy, Share and Download behave the same on every browser.
 *
 * Team Rank is on by default (it is what the picture is usually posted for)
 * and one tick takes it off. The name is off by default, like its siblings'.
 * The panel is the site's own and follows the theme; only the button wears
 * the game's look.
 */
export function ShareLineupButton({ rules, book, races, perRace, goal, className, rating }: {
	rules: TeamTrialsRules
	book: TrialsBook
	races: TrialsRaces
	perRace: number
	/** The Goal lineup is on the board. */
	goal: boolean
	className: string | null
	/** The Team Rank points of the lineup on the board. */
	rating: number
}) {
	const { account } = useAccount()
	const name = account?.display_name.trim() || null
	const avatar = account?.avatar_url ?? null
	const [showRank, setShowRank] = useState(true)
	const [showName, setShowName] = useState(false)

	return (
		<SharePictureButton
			buttonClassName="g-btn g-btn--sm"
			blurb="A picture of this lineup, to post anywhere."
			shareTitle="My Team Trials lineup"
			filename={(stamp) => shareFileName("uma-team-trials", [showName ? name : null, goal ? "goal" : null], stamp)}
			optionsKey={`${showRank}|${showName && !!name}`}
			options={
				<>
					<ShareOption checked={showRank} onChange={setShowRank}>
						Show Team Rank
					</ShareOption>
					{name && (
						<ShareOption checked={showName} onChange={setShowName}>
							{avatar ? "Show my name and picture" : "Show my name"} ({name})
						</ShareOption>
					)}
				</>
			}
			picture={(now) => (
				<LineupPicture
					rules={rules}
					book={book}
					races={races}
					perRace={perRace}
					goal={goal}
					className={className}
					rating={showRank ? rating : null}
					ownerName={showName ? name : null}
					ownerPicture={showName ? avatar : null}
					ownerPictureLayers={showName ? account?.avatar_layers ?? null : null}
					now={now}
				/>
			)}
		/>
	)
}
