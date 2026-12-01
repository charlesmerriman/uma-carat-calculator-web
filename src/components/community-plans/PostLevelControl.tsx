/**
 * Who can see your own plan post, and the way to change it: one control in
 * the author's action row, on the open post (PlanPostBody) and in the account
 * page's list (MyGalleryPosts). Never on someone else's post.
 *
 * THE LEVEL IS THE CONTROL'S OWN LABEL (owner, 2026-12-01: "no reason to warn
 * twice, and you can say plenty with less"). A native <select> styled as the
 * row's buttons: its visible text is the level, it opens the three choices,
 * and phones get their own picker for free. No sentence beside it restating
 * what it says.
 *
 * Coming out of "Only me" starts showing the author's name, so that one move
 * asks first, the dialog's agree box in a line (the server refuses it without
 * `confirm_public_identity`). Joining the Library needs a title: an untitled
 * post's move is refused by the server, and its sentence shows as a toast.
 * Every change goes through useSetPostLevel, which keeps the feeds and your
 * posts in step; inside the calculator the plan menu's mark follows too.
 */

import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { toast } from "sonner"
import { useCalculatorDataSafe } from "../../services/CalculatorContext"
import { failureText, useSetPostLevel } from "../../services/galleryQueries"
import type { PlanVisibility } from "../../types/gallery"
import { PLAN_LEVELS, showsName } from "../../utils/planPostLevel"
import { ACTION_BUTTON, PRIMARY_BUTTON_SMALL, SECONDARY_BUTTON_SMALL } from "../pvp/gallery/galleryStyles"

export function PostLevelControl({ publicId, level }: { publicId: string; level: PlanVisibility }) {
	const setLevel = useSetPostLevel()
	// Null outside the calculator (the account page): no plan menu to update.
	const calculator = useCalculatorDataSafe()
	const [asking, setAsking] = useState<PlanVisibility | null>(null)

	const move = (to: PlanVisibility, confirm: boolean) => {
		setAsking(null)
		setLevel.mutate(
			{ publicId, visibility: to, confirm },
			{
				onSuccess: () => calculator?.notePlanPostLevel(publicId, to),
				onError: (error) => toast.error(failureText(error, "That didn't save. Try again in a moment.")),
			}
		)
	}

	const pick = (to: PlanVisibility) => {
		if (to === level) return
		if (level === "private" && showsName(to)) setAsking(to)
		else move(to, false)
	}

	return (
		<>
			<span className="relative inline-flex">
				<select
					aria-label="Who can see it"
					value={asking ?? level}
					disabled={setLevel.isPending}
					onChange={(change) => pick(change.target.value as PlanVisibility)}
					className={`${ACTION_BUTTON} appearance-none pr-8`}
				>
					{PLAN_LEVELS.map((choice) => (
						<option key={choice.value} value={choice.value}>
							{choice.label}
						</option>
					))}
				</select>
				<ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
			</span>
			{asking && (
				<span className="flex items-center gap-1.5 text-sm text-gray-300">
					Show your name, picture and tier with it?
					<button type="button" onClick={() => move(asking, true)} className={PRIMARY_BUTTON_SMALL}>
						Show
					</button>
					<button type="button" onClick={() => setAsking(null)} className={SECONDARY_BUTTON_SMALL}>
						Cancel
					</button>
				</span>
			)}
		</>
	)
}
