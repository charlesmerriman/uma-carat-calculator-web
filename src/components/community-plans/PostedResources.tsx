/**
 * An opened plan post's "Resources when this was posted", there only when its
 * author ticked "Include my current resources". One tile per thing they held,
 * nothing at zero and no total (utils/postedResources.ts has the list).
 *
 * The numbers stop here: "Your max" on the rows below and "average a month"
 * never read them.
 */

import type { PostedResources as PostedResourceFields } from "../../types/gallery"
import { heldItems } from "../../utils/postedResources"

export function PostedResources({ resources }: { resources: PostedResourceFields }) {
	const held = heldItems(resources)
	if (held.length === 0) return null
	return (
		<section className="rounded-xl border border-gray-700 bg-gray-800/50 p-3 sm:p-4" aria-label="Resources when this was posted">
			<h3 className="text-sm font-semibold text-gray-100">Resources when this was posted</h3>
			{/* Five across, as the income tiles are when both blocks show. */}
			<ul className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
				{held.map(({ field, label, icon, amount }) => (
					<li key={field} className="flex min-w-0 items-center gap-2 rounded-lg border border-gray-700 bg-gray-900 px-2 py-1.5">
						<img src={icon} alt="" className="h-8 w-8 shrink-0 object-contain" />
						<span className="flex min-w-0 flex-col">
							<span className="text-base font-bold leading-tight text-gray-100">{amount.toLocaleString()}</span>
							<span className="text-xs leading-tight text-gray-400">{label}</span>
						</span>
					</li>
				))}
			</ul>
		</section>
	)
}
