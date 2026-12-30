/**
 * The editor's tab strip: Guide, then the styles it offers (editorTabsFor), each with how many
 * rows it holds and, in red, how many problems the last check found there.
 * The same shape as the reader's style tabs, so the editor reads as the page.
 */

import type { EditorTab } from "../../../utils/guideDocument"
import { STYLE_LABELS } from "../../../utils/pvpGuide"

export function EditorTabs({ tabs, tab, rows, errors, onChange }: {
	tabs: EditorTab[]
	tab: EditorTab
	rows: Map<EditorTab, number>
	errors: Map<EditorTab, number>
	onChange: (tab: EditorTab) => void
}) {
	return (
		<div role="tablist" aria-label="Guide section" className="switch-tray flex-wrap self-start">
			{tabs.map((candidate) => {
				const active = candidate === tab
				const count = rows.get(candidate) ?? 0
				const problems = errors.get(candidate) ?? 0
				return (
					<button
						key={candidate}
						type="button"
						role="tab"
						aria-selected={active}
						onClick={() => onChange(candidate)}
						className="flex min-h-9 items-center gap-1.5"
					>
						{candidate === "guide" ? "Guide" : STYLE_LABELS[candidate]}
						{count > 0 && <span className="font-normal text-gray-400">{count}</span>}
						{problems > 0 && (
							<span className="tag tag-tint px-1.5 text-highlight" aria-label={`${problems} problems`}>
								{problems}
							</span>
						)}
					</button>
				)
			})}
		</div>
	)
}
