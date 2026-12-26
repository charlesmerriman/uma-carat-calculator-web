import { useState } from "react"
import type { BannerSupport, BannerUma, UserStepUpSelection } from "../../../types"
import type { BannerResources, PullSources } from "../../../hooks/bannerResources"
import type { PlannerRow } from "../../../utils/plannerSections"
import { useAccount } from "../../../services/AuthContext"
import { ShareOption, SharePictureButton } from "../../share/SharePictureButton"
import { shareFileName } from "../../../utils/shareFileName"
import { PlanPicture } from "./PlanPicture"

/**
 * "Share picture" on the calculator: the pull plan as a poster (PlanPicture),
 * with two options. The panel, the drawing and Copy / Share / Download are
 * SharePictureButton's, shared with the PvP team's picture.
 */
export function SharePlanButton({ plannerRows, bannerResources, pullSources, now, balancesDated = false, umaBannerData, supportBannerData, userStepUpSelectionData, planName = null, inBar = false }: {
	plannerRows: PlannerRow[]
	bannerResources: BannerResources[]
	pullSources: PullSources
	/** The instant the rows were worked out from, which the picture is dated by. */
	now?: Date
	/** The player set that instant ("Balances as of"). */
	balancesDated?: boolean
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	userStepUpSelectionData: UserStepUpSelection[]
	/** The open plan's name, for the file's name; a guest's plan has none. */
	planName?: string | null
	/** On the PLANS bar (signed in), dressed like the bar's "New" and "..."
	 *  buttons; otherwise in the add-banner row, the guest's only toolbar. */
	inBar?: boolean
}) {
	const { account } = useAccount()
	const name = account?.display_name.trim() || null
	const avatar = account?.avatar_url ?? null
	// Off by default (board post, 2026-10-21): the share link's preview never
	// shows a name either, so showing it is the player's choice each time.
	const [showName, setShowName] = useState(false)
	const [hideSpend, setHideSpend] = useState(false)
	// Paid carats are one tile of the picture, there only when some are spent:
	// with none, the box would do nothing.
	const spendsPaid = plannerRows.some((row) => row.kind === "banner" && (bannerResources[row.index]?.paidCaratsSpent ?? 0) > 0)

	return (
		<SharePictureButton
			// A flex box: in the add-banner row the button stretches to the add
			// buttons' height beside it; on the PLANS bar it centres at the bar's 32px.
			className={inBar ? "self-center" : ""}
			buttonClassName={`flex items-center gap-1.5 rounded-md border border-gray-600 font-medium transition ${
				inBar
					? "h-8 px-2 text-sm text-gray-300 hover:border-gray-400 hover:bg-gray-800 hover:text-gray-100"
					: "px-3 text-gray-200 hover:border-brand hover:text-brand"
			}`}
			blurb="A picture of your plan, to post anywhere."
			shareTitle="My Uma Musume pull plan"
			filename={(stamp) => shareFileName("uma-plan", [showName ? name : null, planName], stamp)}
			optionsKey={`${showName && !!name}|${hideSpend}`}
			options={
				<>
					{name && (
						<ShareOption checked={showName} onChange={setShowName}>
							{avatar ? "Show my name and picture" : "Show my name"} ({name})
						</ShareOption>
					)}
					{spendsPaid && (
						<ShareOption checked={hideSpend} onChange={setHideSpend}>
							Hide paid carats
						</ShareOption>
					)}
				</>
			}
			picture={(opened) => (
				<PlanPicture
					plannerRows={plannerRows}
					bannerResources={bannerResources}
					pullSources={pullSources}
					umaBannerData={umaBannerData}
					supportBannerData={supportBannerData}
					userStepUpSelectionData={userStepUpSelectionData}
					ownerName={showName ? name : null}
					ownerPicture={showName ? avatar : null}
					ownerPictureLayers={showName ? account?.avatar_layers ?? null : null}
					hideSpend={hideSpend}
					now={now ?? opened}
					balancesDated={balancesDated}
				/>
			)}
		/>
	)
}
