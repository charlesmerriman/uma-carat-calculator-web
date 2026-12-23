import { useState } from "react"
import type { RaceEvent } from "../../../types"
import type { CatalogueUma } from "../../../types/pvpTeam"
import type { PvpRun } from "../../../types/pvpRun"
import type { TrainedUma } from "../../../types/trainedUma"
import { useAccount } from "../../../services/AuthContext"
import { runShape } from "../../../utils/pvpRuns"
import { racedVeterans, runsKey, runsPictureFilename } from "../../../utils/runsPicture"
import { veteranText } from "../../../utils/veteranGrade"
import { ShareOption, SharePictureButton } from "../../share/SharePictureButton"
import { RunsPicture } from "./RunsPicture"

/**
 * "Share picture" on CM Runs and LoH Runs: the event's results as one picture (RunsPicture),
 * through the same panel as every other picture. The page spreads them over a
 * tall column and one day tab at a time, so a screenshot can't hold them.
 *
 * The runs come in as a prop, never from a second usePvpRuns here: a reader
 * mounting in the middle of a save could fetch the runs from before it
 * (RunsView's note on useFinalsWin).
 *
 * The name and the veterans are both off to start with, as on the team's
 * picture: they are the player's own to give out. The veterans' box shows only
 * when one of them raced a ticket. A League of Heroes has thirty tickets to
 * draw, so it also offers the short version, off too.
 */
export function ShareRunsButton({ event, runs, umasById, oshiIds, veterans }: {
	event: RaceEvent
	runs: PvpRun[]
	umasById: ReadonlyMap<number, CatalogueUma>
	oshiIds: ReadonlySet<number>
	veterans: TrainedUma[]
}) {
	const { account } = useAccount()
	const name = account?.display_name.trim() || null
	const avatar = account?.avatar_url ?? null
	const [showName, setShowName] = useState(false)
	const [showVeterans, setShowVeterans] = useState(false)
	const [shortVersion, setShortVersion] = useState(false)
	const isLoh = runShape(event).points
	const linked = racedVeterans(runs, veterans)
	const shownVeterans = showVeterans && linked.length > 0 ? linked : null

	return (
		<SharePictureButton
			// The umadump button's look, which it stands beside.
			buttonClassName="flex min-h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-edge px-2 text-xs font-medium text-gray-300 hover:border-gray-500 hover:text-gray-100"
			blurb="A picture of your results, to post anywhere."
			shareTitle={`My ${isLoh ? "League of Heroes" : "Champions Meeting"} results`}
			filename={(stamp) => runsPictureFilename(event, stamp, showName ? name : null)}
			// The veterans by their words: a label edited elsewhere is a different picture.
			optionsKey={`${showName && !!name}|${shortVersion}|${shownVeterans?.map((veteran) => `${veteran.id} ${veteranText(veteran)}`).join() ?? ""}|${runsKey(runs)}`}
			options={
				<>
					{name && (
						<ShareOption checked={showName} onChange={setShowName}>
							{avatar ? "Show my name and picture" : "Show my name"} ({name})
						</ShareOption>
					)}
					{linked.length > 0 && (
						<ShareOption checked={showVeterans} onChange={setShowVeterans}>
							Show my veterans
						</ShareOption>
					)}
					{isLoh && (
						<ShareOption checked={shortVersion} onChange={setShortVersion}>
							Short version
						</ShareOption>
					)}
				</>
			}
			picture={(now) => (
				<RunsPicture
					event={event}
					runs={runs}
					umasById={umasById}
					isFavorite={(umaId) => oshiIds.has(umaId)}
					veterans={shownVeterans}
					ownerName={showName ? name : null}
					ownerPicture={showName ? avatar : null}
					ownerPictureLayers={showName ? account?.avatar_layers ?? null : null}
					short={shortVersion}
					now={now}
				/>
			)}
		/>
	)
}
