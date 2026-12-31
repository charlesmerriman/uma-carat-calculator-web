import { useCallback, useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from "react"
import { toast } from "sonner"
import type { UserPlannedBanner } from "../types"
import { plannedBannerTarget } from "../utils/bannerHelpers"
import { isSameRow, putBackBanner, rememberBanner } from "../utils/putBackBanner"

/** Longer than a message's four seconds: this one is a decision. */
const UNDO_MS = 10_000

/**
 * Deleting a planned banner: at once, with a message whose Undo puts the row
 * back whole and in its place (utils/putBackBanner.ts has the rules).
 *
 * `savesSent` counts the saves that carried the banner rows. If one went out
 * since the delete, the server may have dropped the row, so it goes back
 * without its id.
 *
 * The Undo belongs to the plan it was made in: `forgetDeleted` takes the
 * messages away when other rows replace these (a plan switch does it by
 * itself), and so does leaving the calculator's pages, where nothing is left
 * to put a row back into.
 */
export function useDeleteBanner({ banners, staged, setBanners, planId, savesSent }: {
	banners: UserPlannedBanner[]
	staged: UserPlannedBanner[]
	setBanners: Dispatch<SetStateAction<UserPlannedBanner[]>>
	planId: number | null
	savesSent: RefObject<number>
}) {
	const latest = useRef({ banners, staged })
	useEffect(() => {
		latest.current = { banners, staged }
	}, [banners, staged])

	const messages = useRef(new Set<string | number>())
	const forgetDeleted = useCallback((): void => {
		for (const id of messages.current) toast.dismiss(id)
		messages.current.clear()
	}, [])
	useEffect(() => forgetDeleted, [planId, forgetDeleted])

	const deleteBanner = useCallback((row: UserPlannedBanner): void => {
		const deleted = rememberBanner(latest.current.banners, row)
		if (!deleted) return
		const savesAtDelete = savesSent.current
		setBanners((rows) => rows.filter((other) => !isSameRow(other, row)))

		const target = plannedBannerTarget(row)
		const id = toast("Banner deleted", {
			description: target.type === "Empty" ? undefined : target.banner.name,
			duration: UNDO_MS,
			action: {
				label: "Undo",
				onClick: () => {
					messages.current.delete(id)
					const { banners: now, staged: stagedNow } = latest.current
					const back = putBackBanner(now, deleted, { keepId: savesSent.current === savesAtDelete, staged: stagedNow })
					if (back) setBanners(back)
					else toast.error("This banner is already in your calculator.")
				},
			},
			onDismiss: () => messages.current.delete(id),
			onAutoClose: () => messages.current.delete(id),
		})
		messages.current.add(id)
	}, [setBanners, savesSent])

	/** Whether an Undo is on screen, which a passing "Saved" would cover. */
	const canUndo = useCallback((): boolean => messages.current.size > 0, [])

	return { deleteBanner, forgetDeleted, canUndo }
}
