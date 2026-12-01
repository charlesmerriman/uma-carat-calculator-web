/**
 * Admin view's click layer (notes/admin-mode-plan.md, Design 7). Mounted once,
 * at the app root, while Admin view is on, so the info pages and the
 * Encyclopedia's detail pages get it too. Renders nothing; it:
 *
 *   - sets `data-admin-view` on <html>, which the stylesheet uses to outline
 *     every target (index.css, "ADMIN VIEW"). Outlines take no space, so
 *     nothing on the page moves when the view turns on;
 *   - catches clicks in the CAPTURE phase, before the page's own handlers: a
 *     click inside a target selects that record (the innermost one wins) and
 *     goes no further, so a banner card opens its editor instead of its link.
 *     Alt-click goes through to what the site normally does;
 *   - does the same for Enter on a focused target (useAdminTarget gives each
 *     one a tabIndex), so it all works without a mouse;
 *   - E opens the target under the pointer, and J and K step the open editor
 *     to the next and previous record of its kind (adminKeys.ts, PR 9);
 *   - Shift-click picks a target for "edit many" instead of opening it
 *     (adminPicks.ts, PR 12), and the picked ones stay marked;
 *   - a record drawn with unsaved values (PR 13) is marked "Not saved".
 *
 * What a target is, and stepping, live in adminTargets.ts: every element
 * marked by useAdminTarget, and every uma and card tile on the site (the
 * hover card's own attribute, PR 7). The admin's own chrome (anything inside
 * `[data-admin-chrome]`) is never a target.
 */

import { useEffect } from "react"
import { currentPreviews, subscribePreviews } from "../../services/adminPreviewStore"
import { selectAdminTarget } from "./adminSelection"
import { adminKey } from "./adminKeys"
import { clearPicks, currentPicks, subscribePicks, togglePick } from "./adminPicks"
import { adminTargetOf, markPicked, markPreviewed, selectElement, stepAdminTarget, targetOf } from "./adminTargets"

export const AdminLayer = () => {
	useEffect(() => {
		const root = document.documentElement
		root.setAttribute("data-admin-view", "")
		// The target under the pointer, for E. Tracked from mouseover rather than
		// read from :hover, so a key press needs no layout query.
		let hovered: HTMLElement | null = null
		const onOver = (event: MouseEvent) => {
			hovered = adminTargetOf(event.target)
		}
		const onClick = (event: MouseEvent) => {
			if (event.altKey) return
			const element = adminTargetOf(event.target)
			if (element && event.shiftKey) {
				const target = targetOf(element)
				if (target && /^\d+$/.test(target.id)) {
					togglePick(target.resource, Number(target.id))
					event.preventDefault()
					event.stopPropagation()
				}
				return
			}
			if (element && selectElement(element)) {
				event.preventDefault()
				event.stopPropagation()
			}
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Enter" && !event.altKey) {
				const element = adminTargetOf(document.activeElement)
				if (element && element === document.activeElement && selectElement(element)) {
					event.preventDefault()
					event.stopPropagation()
				}
				return
			}
			const key = adminKey(event)
			if (key === "e") {
				const element = hovered?.isConnected ? hovered : adminTargetOf(document.activeElement)
				if (element && selectElement(element)) event.preventDefault()
			} else if ((key === "j" || key === "k") && stepAdminTarget(key === "j" ? 1 : -1)) {
				event.preventDefault()
			}
		}
		const remark = () => markPicked(currentPicks().resource, currentPicks().ids)
		const unsubscribePicks = subscribePicks(remark)
		// After React has drawn the previewed values, so the marks land on the new elements.
		const remarkPreviews = () => requestAnimationFrame(() => markPreviewed(new Set(currentPreviews().keys())))
		const unsubscribePreviews = subscribePreviews(remarkPreviews)
		document.addEventListener("mouseover", onOver, true)
		document.addEventListener("click", onClick, true)
		document.addEventListener("keydown", onKeyDown, true)
		return () => {
			root.removeAttribute("data-admin-view")
			unsubscribePicks()
			clearPicks()
			markPicked("", [])
			unsubscribePreviews()
			markPreviewed(new Set())
			document.removeEventListener("mouseover", onOver, true)
			document.removeEventListener("click", onClick, true)
			document.removeEventListener("keydown", onKeyDown, true)
			// Admin view is off: the editor goes with it (its card unmounts anyway).
			selectAdminTarget(null, true)
		}
	}, [])
	return null
}
