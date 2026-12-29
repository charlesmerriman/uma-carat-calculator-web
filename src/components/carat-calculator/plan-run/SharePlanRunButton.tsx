import { useState } from "react"
import { shareFileName } from "../../../utils/shareFileName"
import type { PlanOdds } from "../../../utils/planLuck"
import { SECONDARY_BUTTON } from "../../pvp/gallery/galleryStyles"
import { ShareOption, SharePictureButton } from "../../share/SharePictureButton"
import { PLAN_RESULTS } from "./planResults"
import type { FinishedRun, RunExtremes } from "./planRunView"
import { PlanRunPicture } from "./PlanRunPicture"

/** "Share picture" under a finished run (PlanRunPicture). A guest's plan has no name, so nothing to show or hide. */
export function SharePlanRunButton({ run, odds, extremes, planName }: {
	run: FinishedRun
	odds: PlanOdds
	extremes: RunExtremes
	planName: string | null
}) {
	const [showName, setShowName] = useState(true)
	const name = showName ? planName : null

	return (
		<SharePictureButton
			className="ml-auto"
			buttonClassName={`${SECONDARY_BUTTON} h-11`}
			labelOnPhone
			blurb="A picture of this run, to post anywhere."
			shareTitle="My simulated Uma Musume pull plan"
			filename={(stamp) => shareFileName("simulated", [PLAN_RESULTS[run.reading.result].name, name], stamp)}
			optionsKey={String(showName)}
			options={planName !== null && <ShareOption checked={showName} onChange={setShowName}>Plan name</ShareOption>}
			picture={(opened) => <PlanRunPicture run={run} odds={odds} extremes={extremes} planName={name} now={opened} />}
		/>
	)
}
