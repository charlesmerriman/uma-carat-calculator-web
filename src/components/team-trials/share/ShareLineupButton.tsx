import { useMemo, useState } from "react"
import type { TeamTrialsRules, TrialsLineupKind, TrialsRaces } from "../../../types/teamTrials"
import { useAccount } from "../../../services/AuthContext"
import { useTeamTrialsMatches, useTeamTrialsWeeks } from "../../../services/teamTrialsQueries"
import { shareFileName } from "../../../utils/shareFileName"
import type { TrialsBook } from "../../../utils/teamTrialsLineup"
import { lastWeekEnd, pictureFigures } from "../../../utils/teamTrialsShare"
import { runnerStats } from "../../../utils/teamTrialsStats"
import { ShareChoice, ShareOption, SharePictureButton } from "../../share/SharePictureButton"
import { LineupPicture } from "./LineupPicture"

const LINEUPS: ReadonlyArray<{ value: TrialsLineupKind; label: string }> = [
	{ value: "current", label: "Current lineup" },
	{ value: "goal", label: "Goal lineup" },
]

/** One of the two lineups, as the picture needs it. */
type ShareLineup = {
	races: TrialsRaces
	/** Its Team Rank points. */
	rating: number
}

/**
 * "Share picture" on the stage: a lineup as a picture (LineupPicture), through
 * the same button and panel as the pull plan's and a PvP team's, so Copy,
 * Share and Download behave the same on every browser.
 *
 * Either lineup can be posted from either board (owner, 2026-12-15): the
 * panel opens on the one being looked at and offers the other. The choice is
 * left out while there is no Goal of its own to post (an empty Goal reads as
 * the Current lineup, so the two pictures would be the same).
 *
 * Team Rank is on by default (it is what the picture is usually posted for)
 * and one tick takes it off. The name is off by default, like its siblings'.
 * The panel is the site's own and follows the theme; only the button wears
 * the game's look.
 *
 * THE FIGURES ARE READ HERE, while the panel is open (notes/team-trials-plan-3.md,
 * T6): the stored matches for each runner's average (utils/teamTrialsShare.ts)
 * and the weekly log for how last week ended. The page reads its matches only
 * while something on it shows them, so the panel asks for them itself; the
 * query is the page's own, so a board with Match averages on has them already.
 * No picture is drawn until both reads settle (a picture without its figures
 * must never be the one downloaded), and a read that fails leaves its part
 * out: the lineup and the class are still posted.
 */
export function ShareLineupButton({ rules, book, current, goal, hasGoal, perRace, onBoard, className }: {
	rules: TeamTrialsRules
	book: TrialsBook
	current: ShareLineup
	goal: ShareLineup
	/** The Goal has runners of its own, and they are not the Current lineup's. */
	hasGoal: boolean
	perRace: number
	/** The lineup on the board: the one the panel starts on. */
	onBoard: TrialsLineupKind
	className: string | null
}) {
	const { account } = useAccount()
	const name = account?.display_name.trim() || null
	const avatar = account?.avatar_url ?? null
	const [showRank, setShowRank] = useState(true)
	const [showName, setShowName] = useState(false)
	// A pick holds only for the board it was made on: switching the board
	// between Current and Goal puts the panel back on what is being looked at.
	const [picked, setPicked] = useState<{ board: TrialsLineupKind; kind: TrialsLineupKind } | null>(null)
	const kind = !hasGoal ? onBoard : picked?.board === onBoard ? picked.kind : onBoard
	const isGoal = kind === "goal"
	const lineup = isGoal ? goal : current

	// The panel's reads (the header): only while it is open.
	const [open, setOpen] = useState(false)
	const matches = useTeamTrialsMatches(open)
	const log = useTeamTrialsWeeks(open)
	const stats = useMemo(() => (matches.data ? runnerStats(matches.data.matches) : null), [matches.data])
	const figures = useMemo(
		() => (stats ? pictureFigures({ races: lineup.races, perRace, goal: isGoal, book, stats }) : null),
		[stats, lineup.races, perRace, isGoal, book]
	)
	// "pending" until a read settles, then "ready" or "error"; part of the options key, so a settled read redraws.
	const settled = (query: { isPending: boolean; isError: boolean }) => (query.isError ? "error" : query.isPending ? "pending" : "ready")
	const reads = `${settled(matches)}|${settled(log)}`
	const waiting = reads.includes("pending")
	// The figures themselves, so a match stored while the panel is open (the folder watch) redraws
	// the picture, and a read that brings back the same matches does not.
	const figuresKey = figures ? [...figures.runners].map(([place, runner]) => `${place}=${runner.average}/${runner.matches}`).join(",") : ""

	return (
		<SharePictureButton
			buttonClassName="g-btn g-btn--sm"
			blurb="A picture of your lineup, to post anywhere."
			shareTitle={isGoal ? "My Team Trials goal" : "My Team Trials lineup"}
			filename={(stamp) => shareFileName("uma-team-trials", [showName ? name : null, isGoal ? "goal" : null], stamp)}
			optionsKey={`${kind}|${showRank}|${showName && !!name}|${reads}|${figuresKey}`}
			onOpenChange={setOpen}
			options={
				<>
					{hasGoal && (
						<ShareChoice legend="Which lineup" value={kind} choices={LINEUPS} onChange={(next) => setPicked({ board: onBoard, kind: next })} />
					)}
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
			picture={(now) => waiting ? null : (
				<LineupPicture
					rules={rules}
					book={book}
					races={lineup.races}
					perRace={perRace}
					goal={isGoal}
					className={className}
					figures={figures}
					// Last week's result is the player's Current team's: never on a Goal (utils/teamTrialsShare.ts).
					weekEnd={!isGoal && log.data ? lastWeekEnd(log.data.weeks, className, now) : null}
					rating={showRank ? lineup.rating : null}
					ownerName={showName ? name : null}
					ownerPicture={showName ? avatar : null}
					ownerPictureLayers={showName ? account?.avatar_layers ?? null : null}
					now={now}
				/>
			)}
		/>
	)
}
