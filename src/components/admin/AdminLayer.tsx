/**
 * Admin view's click layer (notes/admin-mode-plan.md, Design 7). Mounted once,
 * at the app root, while Admin view is on, so the info pages and the
 * Encyclopedia's detail pages get it too. Renders nothing; it:
 *
 *   - sets `data-admin-view` on <html>, which the stylesheet uses to outline
 *     every target (index.css, "ADMIN VIEW"). Outlines take no space, so
 *     nothing on the page moves when the view turns on;
 *   - catches clicks in the CAPTURE phase, before the page's own handlers: a
 *     click inside a `[data-admin]` element selects that record (the innermost
 *     one wins) and goes no further, so a banner card opens its editor instead
 *     of its link. Alt-click goes through to what the site normally does;
 *   - does the same for Enter on a focused target (useAdminTarget gives each
 *     one a tabIndex), so it all works without a mouse.
 *
 * The admin's own chrome (anything inside `[data-admin-chrome]`: the window,
 * the editor, the navbar button) is never a target.
 *
 * EVERY UMA AND CARD IS A TARGET TOO. A tile that opens a hover card carries
 * `data-hover-card="uma:198"` (utils/hoverCards.ts), with the record's row
 * id, on every page that draws one. So in Admin view a click on any uma or
 * support card, anywhere on the site, opens that uma or card: no component
 * has to mark it again (notes/admin-mode-plan.md, PR 7). The innermost mark
 * still wins: a featured uma inside a banner's panel opens the uma.
 */

import { useEffect } from "react"
import { parseAdminTarget } from "../../hooks/useAdminTarget"
import { parseHoverCard } from "../../utils/hoverCards"
import { selectAdminTarget } from "./adminSelection"

const TARGETS = "[data-admin], [data-hover-card]"

/** The element a click or key on `node` selects, or null. */
function adminTargetOf(node: EventTarget | null): HTMLElement | null {
	if (!(node instanceof Element)) return null
	if (node.closest("[data-admin-chrome]")) return null
	return node.closest<HTMLElement>(TARGETS)
}

/** A target's record: its own mark, else the hover card's uma or card. */
function targetOf(element: HTMLElement): { resource: string; id: string } | null {
	const marked = parseAdminTarget(element.getAttribute("data-admin"))
	if (marked) return marked
	const hover = parseHoverCard(element.getAttribute("data-hover-card"))
	return hover ? { resource: hover.kind === "uma" ? "uma" : "supportcard", id: String(hover.id) } : null
}

function select(element: HTMLElement): boolean {
	const parsed = targetOf(element)
	if (!parsed) return false
	const box = element.getBoundingClientRect()
	selectAdminTarget({ ...parsed, rect: { top: box.top, left: box.left, width: box.width, height: box.height } })
	return true
}

export const AdminLayer = () => {
	useEffect(() => {
		const root = document.documentElement
		root.setAttribute("data-admin-view", "")
		const onClick = (event: MouseEvent) => {
			if (event.altKey) return
			const element = adminTargetOf(event.target)
			if (element && select(element)) {
				event.preventDefault()
				event.stopPropagation()
			}
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Enter" || event.altKey) return
			const element = adminTargetOf(document.activeElement)
			if (element && element === document.activeElement && select(element)) {
				event.preventDefault()
				event.stopPropagation()
			}
		}
		document.addEventListener("click", onClick, true)
		document.addEventListener("keydown", onKeyDown, true)
		return () => {
			root.removeAttribute("data-admin-view")
			document.removeEventListener("click", onClick, true)
			document.removeEventListener("keydown", onKeyDown, true)
			selectAdminTarget(null)
		}
	}, [])
	return null
}
