import { useState } from "react"
import type { SelectorPlan } from "../../../hooks/useSelectorPlanner"
import { useAccount } from "../../../services/AuthContext"
import type { BannerSupport, BannerUma } from "../../../types"
import type { PictureCampaign } from "./selectorsPictureLayout"
import { shareFileName } from "../../../utils/shareFileName"
import { ShareOption, SharePictureButton } from "../../share/SharePictureButton"
import { SelectorsPicture } from "./SelectorsPicture"

/**
 * "Share picture" on the Selectors page: the planned selectors and packs as a
 * picture (SelectorsPicture), through the same panel as the pull plan's.
 *
 * Every option starts off, every time: who planned this, what it adds up to and
 * what they wrote on it are the player's to show.
 */
export function ShareSelectorsButton({ plan, campaigns, umaBannerData, supportBannerData, planName }: {
	plan: SelectorPlan
	/** What the picture draws (selectorsPictureLayout, `pictureCampaigns`). */
	campaigns: PictureCampaign[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	/** The open plan's name when these purchases are its own, for the file's
	 *  name; null when they are the account's or a guest's. */
	planName: string | null
}) {
	const { account } = useAccount()
	const name = account?.display_name.trim() || null
	const avatar = account?.avatar_url ?? null
	const [showName, setShowName] = useState(false)
	const [showDollarTotals, setShowDollarTotals] = useState(false)
	const [showNotes, setShowNotes] = useState(false)
	const hasNotes = campaigns.some((entry) => entry.note !== "")
	// Taken out here, not hidden in the picture, so its column heights are
	// worked out from what is drawn.
	const drawn = showNotes ? campaigns : campaigns.map((entry) => ({ ...entry, note: "" }))

	return (
		<SharePictureButton
			buttonClassName="flex h-8 items-center gap-1.5 rounded-md border border-gray-600 px-2 text-sm font-medium text-gray-300 transition hover:border-gray-400 hover:bg-gray-800 hover:text-gray-100"
			blurb="A picture of your selectors and packs, to post anywhere."
			shareTitle="My Uma Musume selectors and packs"
			filename={(stamp) => shareFileName("uma-selectors", [showName ? name : null, planName], stamp)}
			optionsKey={`${showName && !!name}|${showDollarTotals}|${showNotes}`}
			options={
				<>
					{name && (
						<ShareOption checked={showName} onChange={setShowName}>
							{avatar ? "Show my name and picture" : "Show my name"} ({name})
						</ShareOption>
					)}
					<ShareOption checked={showDollarTotals} onChange={setShowDollarTotals}>
						Show dollar totals
					</ShareOption>
					{hasNotes && (
						<ShareOption checked={showNotes} onChange={setShowNotes}>
							Show my notes
						</ShareOption>
					)}
				</>
			}
			picture={(now) => (
				<SelectorsPicture
					plan={plan}
					campaigns={drawn}
					umaBannerData={umaBannerData}
					supportBannerData={supportBannerData}
					ownerName={showName ? name : null}
					ownerPicture={showName ? avatar : null}
					ownerPictureLayers={showName ? account?.avatar_layers ?? null : null}
					showDollarTotals={showDollarTotals}
					now={now}
				/>
			)}
		/>
	)
}
