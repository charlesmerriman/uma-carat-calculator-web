/**
 * What on THIS page needs attention (notes/admin-mode-plan.md, PR 10): the
 * needs-attention checks, cut down to the records drawn on the page now. The
 * admin bar shows the count beside "Needs attention" and lists them
 * (OnThisPage.tsx).
 *
 * The page is read when the bar draws, again when the list is opened
 * (`reread`), and a moment after a scroll, since a page like the Timeline
 * draws more cards as it goes.
 */

import { useEffect, useState } from "react"
import { useAttention } from "../../services/siteAdminQueries"
import type { AttentionRecordsCheck } from "../../types/siteAdmin"
import { pageRecordIds } from "./adminTargets"

export interface PageAttentionGroup {
	check: AttentionRecordsCheck
	items: AttentionRecordsCheck["items"]
}

/** How long after the last scroll the page is read again. */
const SETTLE_MS = 400

/** The checks with a record on this page, how many records that is, and a way to read the page again. */
export function usePageAttention(): { groups: PageAttentionGroup[]; total: number; reread: () => void } {
	const attention = useAttention()
	// Bumped to read the page again; the value itself is never read.
	const [, setRead] = useState(0)
	useEffect(() => {
		let timer = 0
		const onScroll = () => {
			window.clearTimeout(timer)
			timer = window.setTimeout(() => setRead((count) => count + 1), SETTLE_MS)
		}
		// Capture: an inner scroller's scroll does not bubble.
		document.addEventListener("scroll", onScroll, { capture: true, passive: true })
		return () => {
			window.clearTimeout(timer)
			document.removeEventListener("scroll", onScroll, { capture: true })
		}
	}, [])
	const groups = (attention.data?.checks ?? []).flatMap((check) => {
		if (check.kind !== "records" || check.count === 0) return []
		const onPage = pageRecordIds(check.resource)
		const items = check.items.filter((item) => onPage.has(String(item.id)))
		return items.length > 0 ? [{ check, items }] : []
	})
	return {
		groups,
		total: groups.reduce((sum, group) => sum + group.items.length, 0),
		reread: () => setRead((count) => count + 1),
	}
}
