import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import { toast } from "sonner"
import type { StarPieceRow, StarPieces } from "../types"
import { getAuthToken } from "./authToken"
import { writeGuestStarPieces } from "./guestPlanStore"
import { starPiecesPut } from "./starPieceFetchCalls"

type Edit = (rows: StarPieceRow[]) => StarPieceRow[]

/** Long enough that a count typed digit by digit is one save. */
const SAVE_DELAY_MS = 800
/** How often one save may find that the account moved on before it gives up. */
const TRIES = 3

/**
 * The player's Star Piece rows and how they are saved, for CalculatorProvider.
 * Apart from the plan's auto-save because the API keeps them apart: that save
 * replaces lists whole, so a tab left open since yesterday would put
 * yesterday's counts back.
 *
 * A CHANGE IS A FUNCTION OF THE ROWS, not the rows it made. When the account
 * has moved on (a 409), the changes not saved yet are played again on the
 * account's own rows and sent once more:
 *
 *   | Tab, open since yesterday | Phone, today     | Saved                      |
 *   |---------------------------|------------------|----------------------------|
 *   | shows Agnes Digital 96    | types 120 for her|                            |
 *   | types 40 for Fine Motion  |                  | 120 and 40, never 96 again |
 *
 * One request at a time, each naming the version the last one answered with.
 * A tab saves the way it loaded (`loadedAs`, as in the provider): a guest's
 * rows go straight to the device.
 */
export function useStarPieceRows(loadedAs: RefObject<"guest" | "account" | null>) {
	// Null until a payload brings them: an API that doesn't know about Star Pieces.
	const [rows, setRows] = useState<StarPieceRow[] | null>(null)
	const latest = useRef<StarPieceRow[] | null>(null)
	const version = useRef(0)
	const unsaved = useRef<Edit[]>([])
	const sending = useRef(false)
	const timer = useRef<number | undefined>(undefined)

	const show = useCallback((next: StarPieceRow[] | null) => {
		latest.current = next
		setRows(next)
	}, [])

	const load = useCallback((list: StarPieces | undefined) => {
		version.current = list?.version ?? 0
		unsaved.current = []
		show(list?.rows ?? null)
	}, [show])

	const save = useCallback(async (): Promise<void> => {
		window.clearTimeout(timer.current)
		if (sending.current || !getAuthToken()) return
		sending.current = true
		try {
			for (let tries = 0; tries < TRIES && unsaved.current.length > 0; tries++) {
				const sent = unsaved.current.length
				const response = await starPiecesPut({ version: version.current, rows: latest.current ?? [] })
				const moved = response.status === 409
				if (!response.ok && !moved) break
				const body = (await response.json()) as StarPieces & { current: StarPieces }
				const account = moved ? body.current : body
				version.current = account.version
				if (!moved) {
					unsaved.current = unsaved.current.slice(sent)
					tries = -1
				}
				show(unsaved.current.reduce((list, edit) => edit(list), account.rows))
			}
			// Kept, and sent again with the next change or as the page is left.
			if (unsaved.current.length > 0) toast.error("Save failed. Your changes may not have been saved.")
		} catch {
			toast.error("Save failed. Check your connection.")
		} finally {
			sending.current = false
		}
	}, [show])

	const change = useCallback((edit: Edit) => {
		const before = latest.current
		if (before === null) return
		const next = edit(before)
		if (next === before) return
		if (loadedAs.current === "guest") {
			show(next)
			// Signed in from another tab, which has moved the device's rows already.
			if (!getAuthToken()) writeGuestStarPieces(next)
			return
		}
		if (loadedAs.current !== "account") return
		show(next)
		unsaved.current.push(edit)
		window.clearTimeout(timer.current)
		timer.current = window.setTimeout(() => void save(), SAVE_DELAY_MS)
	}, [loadedAs, save, show])

	// Leaving the page, or the app's pages, doesn't wait for the timer.
	useEffect(() => {
		const leaving = () => {
			if (document.visibilityState === "hidden" && unsaved.current.length > 0) void save()
		}
		document.addEventListener("visibilitychange", leaving)
		return () => {
			document.removeEventListener("visibilitychange", leaving)
			if (unsaved.current.length > 0) void save()
		}
	}, [save])

	return { rows, load, change }
}
