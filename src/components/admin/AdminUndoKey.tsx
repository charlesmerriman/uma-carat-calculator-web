/**
 * Ctrl+Z (Cmd+Z on a Mac) undoes this tab's last write while Admin mode is on,
 * on any page, the Admin panel included (notes/admin-mode-plan.md, PR 9).
 * What it may undo, and what stops it, is services/adminUndo.ts; the undo
 * itself is `undoLastWrite`. It always says what it did, or why not: an undo
 * is a real write to the live site, made by one key.
 */

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { undoLastWrite } from "../../services/siteAdminQueries"
import { isUndoKey } from "./adminKeys"

export const AdminUndoKey = () => {
	const queryClient = useQueryClient()
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!isUndoKey(event)) return
			event.preventDefault()
			void undoLastWrite(queryClient).then((result) => {
				if (!result) return
				if (result.ok) toast.success(result.message)
				else toast.error(result.message)
			})
		}
		document.addEventListener("keydown", onKeyDown)
		return () => document.removeEventListener("keydown", onKeyDown)
	}, [queryClient])
	return null
}
