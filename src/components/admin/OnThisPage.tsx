/**
 * The admin window's "On this page" (notes/admin-mode-plan.md, PR 10): the
 * needs-attention checks, cut down to the records drawn on the page now.
 * Each opens its record's editor beside it.
 *
 * Read from the page when the window draws and again whenever the list is
 * opened, since a page like the Timeline draws more cards as it scrolls.
 */

import { useState } from "react"
import { useAttention } from "../../services/siteAdminQueries"
import { pageRecordIds, selectRecordOnPage } from "./adminTargets"

export const OnThisPage = () => {
	const attention = useAttention()
	// Bumped when the list is opened, so the page is read again.
	const [, setOpened] = useState(0)
	const groups = (attention.data?.checks ?? []).flatMap((check) => {
		if (check.kind !== "records" || check.count === 0) return []
		const onPage = pageRecordIds(check.resource)
		const items = check.items.filter((item) => onPage.has(String(item.id)))
		return items.length > 0 ? [{ check, items }] : []
	})
	const total = groups.reduce((sum, group) => sum + group.items.length, 0)
	if (total === 0) return null
	return (
		<details onToggle={() => setOpened((count) => count + 1)} className="rounded-md border border-gray-700">
			<summary className="cursor-pointer px-2 py-1.5 font-medium">On this page ({total})</summary>
			<ul className="flex max-h-56 flex-col gap-0.5 overflow-y-auto px-2 pb-2">
				{groups.flatMap(({ check, items }) =>
					items.map((item) => (
						<li key={`${check.key}-${item.id}`}>
							<button
								type="button"
								onClick={() => selectRecordOnPage(check.resource, String(item.id))}
								className="w-full rounded px-1.5 py-1 text-left text-xs hover:bg-gray-700"
							>
								<span className="text-gray-100">{item.label}</span>
								<span className="text-gray-400">: {check.issue}</span>
							</button>
						</li>
					)),
				)}
			</ul>
		</details>
	)
}
