/**
 * Admin view's click layer (notes/admin-mode-plan.md, Design 7). Mounted once,
 * at the app root, while Admin view is on, so the info pages and the
 * Encyclopedia's detail pages get it too. Renders nothing; it:
 *
 *   - sets `data-admin-view` on <html>, which the stylesheet uses to mark
 *     every target (admin.css, "ADMIN VIEW"). The marks are outlines, which
 *     take no space, so nothing on the page moves when the view turns on;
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
 *   - a record drawn with unsaved values (PR 13) is marked "Not saved";
 *   - names the record under the pointer with one floating label ("Uma", and
 *     the key that opens it), and keeps an "Editing" label on the open one
 *     (notes/admin-overhaul-plan.md, "Marks").
 *
 * What a target is, and stepping, live in adminTargets.ts: every element
 * marked by useAdminTarget, and every uma and card tile on the site (the
 * hover card's own attribute, PR 7). The admin's own chrome (anything inside
 * `[data-admin-chrome]`) is never a target.
 *
 * THE LABELS ARE FLOATING ELEMENTS, NOT PSEUDO-ELEMENTS. A `::before` inside
 * the target would be clipped by a card's overflow and would fight the
 * pseudo-elements the page's own styles already use. Two `position: fixed`
 * elements on <body>, placed from the target's box, clip to nothing and move
 * nothing. They are re-placed on scroll and resize.
 */

import { useEffect, useRef } from "react"
import { currentPreviews, subscribePreviews } from "../../services/adminPreviewStore"
import { selectAdminTarget, useAdminSelection } from "./adminSelection"
import { adminKey } from "./adminKeys"
import { clearPicks, currentPicks, subscribePicks, togglePick } from "./adminPicks"
import { adminTargetOf, markEditing, markPicked, markPreviewed, selectElement, stepAdminTarget, targetOf } from "./adminTargets"

interface AdminLayerProps {
	/** Each resource's name as the admin words it ("Uma banner"), for the label. Without it the label says "Edit". */
	labels?: Readonly<Record<string, string>>
}

/** A box wider than this is a container (a banner window): its label sits on its top edge, like a legend. */
const WIDE = 500

function makeLabel(): HTMLDivElement {
	const label = document.createElement("div")
	label.className = "admin-mark-label"
	// The admin's own chrome: never a target, never picked up by a click.
	label.setAttribute("data-admin-chrome", "")
	label.hidden = true
	document.body.appendChild(label)
	return label
}

/** Put `label` at `target`'s top-left corner, or hide it when there is no target in view. */
function place(label: HTMLElement, target: HTMLElement | null): void {
	if (!target?.isConnected) {
		label.hidden = true
		return
	}
	const box = target.getBoundingClientRect()
	if (box.bottom < 0 || box.top > window.innerHeight) {
		label.hidden = true
		return
	}
	label.hidden = false
	const wide = box.width > WIDE
	// Above a tile; on the top edge of a wide box, where "above" is another record.
	label.style.left = `${Math.max(4, box.left + (wide ? 14 : -4))}px`
	label.style.top = `${Math.max(4, box.top - (wide ? 11 : 27))}px`
}

export const AdminLayer = ({ labels }: AdminLayerProps = {}) => {
	const selection = useAdminSelection()
	// Read by the handlers below, which are bound once: a ref, so a schema that
	// lands later is used without re-binding every listener.
	const labelsRef = useRef(labels)
	const hoverLabel = useRef<HTMLDivElement | null>(null)
	const editingLabel = useRef<HTMLDivElement | null>(null)
	const editingTarget = useRef<HTMLElement | null>(null)
	useEffect(() => {
		labelsRef.current = labels
	}, [labels])

	useEffect(() => {
		const root = document.documentElement
		root.setAttribute("data-admin-view", "")
		const hover = makeLabel()
		const editing = makeLabel()
		editing.textContent = "Editing"
		hoverLabel.current = hover
		editingLabel.current = editing
		// The target under the pointer, for E. Tracked from mouseover rather than
		// read from :hover, so a key press needs no layout query.
		let hovered: HTMLElement | null = null
		const nameHovered = () => {
			// The open record already wears "Editing": one label on a thing at a time.
			const target = hovered && !hovered.hasAttribute("data-admin-editing") ? targetOf(hovered) : null
			if (!hovered || !target) {
				hover.hidden = true
				return
			}
			const key = document.createElement("kbd")
			key.textContent = "E"
			hover.replaceChildren(labelsRef.current?.[target.resource] ?? "Edit", key)
			place(hover, hovered)
		}
		const onOver = (event: MouseEvent) => {
			const next = adminTargetOf(event.target)
			if (next === hovered) return
			hovered = next
			nameHovered()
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
		// The page moved under the labels: put them back on their targets.
		let frame = 0
		const replace = () => {
			cancelAnimationFrame(frame)
			frame = requestAnimationFrame(() => {
				nameHovered()
				place(editing, editingTarget.current)
			})
		}
		const remark = () => markPicked(currentPicks().resource, currentPicks().ids)
		const unsubscribePicks = subscribePicks(remark)
		// After React has drawn the previewed values, so the marks land on the new elements.
		const remarkPreviews = () => requestAnimationFrame(() => markPreviewed(new Set(currentPreviews().keys())))
		const unsubscribePreviews = subscribePreviews(remarkPreviews)
		document.addEventListener("mouseover", onOver, true)
		document.addEventListener("click", onClick, true)
		document.addEventListener("keydown", onKeyDown, true)
		// Capture: an inner scroller's scroll does not bubble.
		document.addEventListener("scroll", replace, { capture: true, passive: true })
		window.addEventListener("resize", replace)
		return () => {
			root.removeAttribute("data-admin-view")
			cancelAnimationFrame(frame)
			hover.remove()
			editing.remove()
			hoverLabel.current = null
			editingLabel.current = null
			unsubscribePicks()
			clearPicks()
			markPicked("", [])
			unsubscribePreviews()
			markPreviewed(new Set())
			markEditing(null)
			document.removeEventListener("mouseover", onOver, true)
			document.removeEventListener("click", onClick, true)
			document.removeEventListener("keydown", onKeyDown, true)
			document.removeEventListener("scroll", replace, { capture: true })
			window.removeEventListener("resize", replace)
			// Admin view is off: the editor goes with it (its card unmounts anyway).
			selectAdminTarget(null, true)
		}
	}, [])

	// The open record keeps its mark and its label for as long as its editor is
	// open. A record the page does not draw (an add, a tool, a panel record) has
	// no target, so nothing is marked.
	const editingKey = selection?.kind === "record" && selection.id !== null ? `${selection.resource}:${selection.id}` : null
	// An X-rayed record is open but not being edited, and its label says so.
	const xrayed = selection?.kind === "record" && selection.xray === true
	useEffect(() => {
		editingTarget.current = markEditing(editingKey)
		if (editingLabel.current) {
			editingLabel.current.textContent = xrayed ? "X-ray" : "Editing"
			place(editingLabel.current, editingTarget.current)
		}
		if (hoverLabel.current && editingTarget.current) hoverLabel.current.hidden = true
	}, [editingKey, xrayed])

	return null
}
