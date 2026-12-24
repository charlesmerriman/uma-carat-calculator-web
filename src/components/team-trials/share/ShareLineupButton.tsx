import { useMemo, useState } from "react"
import type { TeamTrialsRules, TrialsLineupKind, TrialsRaces } from "../../../types/teamTrials"
import { useAccount } from "../../../services/AuthContext"
import { shareFileName } from "../../../utils/shareFileName"
import type { TrialsBook } from "../../../utils/teamTrialsLineup"
import { pictureFigures } from "../../../utils/teamTrialsShare"
import type { RunnerStats } from "../../../utils/teamTrialsStats"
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
 * THE FIGURES ARE THE BOARD'S (notes/team-trials-plan-3.md, T6): `stats` is what
 * the page worked out for its match averages, over the matches the player chose
 * there, so a picture never disagrees with the board behind it. No picture is
 * drawn while they load (a picture without its figures must never be the one
 * downloaded), and a read that failed leaves the figures out: the lineup and
 * the class are still posted. The picture carries no end-of-week banner
 * (LineupPicture's header), so nothing here reads the weekly log.
 */
export function ShareLineupButton({ rules, book, stats, current, goal, hasGoal, perRace, onBoard, className }: {
	rules: TeamTrialsRules
	book: TrialsBook
	/** Each runner's figures (`runnerStats`), the board's own: "loading" while the matches load, null when the read failed. */
	stats: ReadonlyMap<string, RunnerStats> | null | "loading"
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

	const waiting = stats === "loading"
	const figures = useMemo(
		() => (stats && stats !== "loading" ? pictureFigures({ races: lineup.races, perRace, goal: isGoal, book, stats }) : null),
		[stats, lineup.races, perRace, isGoal, book]
	)
	// Part of the options key, so a read that settles redraws.
	const read = waiting ? "pending" : stats === null ? "error" : "ready"
	// The figures themselves, so a match stored while the panel is open (the folder watch) redraws
	// the picture, and a read that brings back the same matches does not.
	const figuresKey = figures ? [...figures.runners].map(([place, runner]) => `${place}=${runner.average}/${runner.matches}`).join(",") : ""

	return (
		<SharePictureButton
			buttonClassName="g-btn g-btn--sm"
			blurb="A picture of your lineup, to post anywhere."
			shareTitle={isGoal ? "My Team Trials goal" : "My Team Trials lineup"}
			filename={(stamp) => shareFileName("uma-team-trials", [showName ? name : null, isGoal ? "goal" : null], stamp)}
			optionsKey={`${kind}|${showRank}|${showName && !!name}|${read}|${figuresKey}`}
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
