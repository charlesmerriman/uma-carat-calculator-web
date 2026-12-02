/**
 * The list under the admin bar's "Needs attention": the records on this page
 * with something missing (pageAttention.ts works out which), one row each,
 * saying what is wrong. A row opens its record's editor.
 */

import { selectRecordOnPage } from "./adminTargets"
import type { PageAttentionGroup } from "./pageAttention"

/** `onPick` runs after a row opens its record (the bar closes the list). */
export const OnThisPage = ({ groups, onPick }: { groups: readonly PageAttentionGroup[]; onPick?: () => void }) => (
	<ul className="flex flex-col gap-0.5">
		{groups.flatMap(({ check, items }) =>
			items.map((item) => (
				<li key={`${check.key}-${item.id}`}>
					<button
						type="button"
						onClick={() => {
							selectRecordOnPage(check.resource, String(item.id))
							onPick?.()
						}}
						className="admin-bar__row w-full flex-col items-start gap-0"
					>
						<span>{item.label}</span>
						<span className="admin-ink-2 text-xs">{check.issue}</span>
					</button>
				</li>
			)),
		)}
	</ul>
)
