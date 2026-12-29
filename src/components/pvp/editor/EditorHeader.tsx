/**
 * The strip over the editor: Draft or Published, the save line, undo and
 * redo, Save now, View as visitor, Publish, and the Actions menu (copy
 * from another guide, fill track greens, the revision
 * history, the changelog, delete).
 */

import { useRef } from "react"
import { CloudAlert, CloudCheck, Columns2, Eye, Globe, Heart, Loader2, Lock, MoreHorizontal, Redo2, TriangleAlert, Undo2 } from "lucide-react"
import type { GuideSaveState } from "../../../hooks/useGuideDocument"
import type { GuideVisibility } from "../../../types/pvpGuide"
import { GUIDE_VISIBILITY_LABELS } from "../../../utils/guideDocument"
import { ACTION_BUTTON, PRIMARY_BUTTON, SECONDARY_BUTTON } from "./editorStyles"
import { FormattingHelp } from "./FormattingHelp"

export type EditorDialog = "visibility" | "copy" | "greens" | "revisions" | "changelog" | "delete"

const VISIBILITY_ICONS = { private: Lock, supporters: Heart, public: Globe } as const

export function SaveLine({ saveState, saveError, problems }: { saveState: GuideSaveState; saveError: string | null; problems: number }) {
	let icon = <CloudCheck className="h-4 w-4" />
	let text = "Saved"
	let tone = "text-gray-400"
	if (saveState === "pending") {
		icon = <Loader2 className="h-4 w-4 animate-spin" />
		text = "Saving soon…"
	} else if (saveState === "saving") {
		icon = <Loader2 className="h-4 w-4 animate-spin" />
		text = "Saving…"
	} else if (saveState === "invalid") {
		icon = <TriangleAlert className="h-4 w-4" />
		text = `Not saved: ${problems} ${problems === 1 ? "problem" : "problems"} to fix`
		tone = "text-highlight"
	} else if (saveState === "conflict") {
		icon = <TriangleAlert className="h-4 w-4" />
		text = "Not saved: someone else saved first"
		tone = "text-highlight"
	} else if (saveState === "error") {
		icon = <CloudAlert className="h-4 w-4" />
		text = "Not saved"
		tone = "text-highlight"
	}
	return (
		<span className={`flex items-center gap-1.5 text-xs font-medium ${tone}`} role="status" aria-live="polite" title={saveState === "error" ? (saveError ?? undefined) : undefined}>
			{icon}
			{text}
		</span>
	)
}

export function EditorHeader({ visibility, saveState, saveError, problems, canUndo, canRedo, onUndo, onRedo, onSaveNow, onViewAsVisitor, beside, onBeside, hasChangelog, onOpen }: {
	visibility: GuideVisibility
	saveState: GuideSaveState
	saveError: string | null
	problems: number
	canUndo: boolean
	canRedo: boolean
	onUndo: () => void
	onRedo: () => void
	onSaveNow: () => void
	onViewAsVisitor: () => void
	/** Whether the guide is drawn beside the editor (wide screens only). */
	beside: boolean
	onBeside: (beside: boolean) => void
	/** The API has the changelog's editing routes. */
	hasChangelog: boolean
	onOpen: (dialog: EditorDialog) => void
}) {
	const menu = useRef<HTMLDetailsElement>(null)
	const isPrivate = visibility === "private"
	const VisibilityIcon = VISIBILITY_ICONS[visibility]
	const choose = (dialog: EditorDialog) => {
		if (menu.current) {
			menu.current.open = false
			// A dialog gives the focus back to what had it. That can't be the
			// item, which is out of sight once the menu is closed.
			menu.current.querySelector("summary")?.focus()
		}
		onOpen(dialog)
	}
	return (
		<div className="flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-gray-800/60 px-3 py-2">
			{/* Who may read the guide (guide-visibility-plan.md): amber while
			    it is a staff-only draft, the brand colour once anyone else can. */}
			<span
				className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
					isPrivate ? "border-staging/60 bg-staging/10 text-gray-100" : "border-brand/50 bg-brand/10 text-brand"
				}`}
			>
				<VisibilityIcon className="h-3.5 w-3.5" aria-hidden="true" />
				{GUIDE_VISIBILITY_LABELS[visibility]}
			</span>
			<SaveLine saveState={saveState} saveError={saveError} problems={problems} />
			<span className="ml-auto flex flex-wrap items-center gap-1.5">
				{/* Named, not bare arrows: as icons they went unseen (the team asked
				    for undo and redo, board 1575585787553128458, 2026-11-26). */}
				<button type="button" className={ACTION_BUTTON} title="Ctrl+Z" disabled={!canUndo} onClick={onUndo}>
					<Undo2 className="h-4 w-4" aria-hidden="true" />
					Undo
				</button>
				<button type="button" className={ACTION_BUTTON} title="Ctrl+Shift+Z" disabled={!canRedo} onClick={onRedo}>
					<Redo2 className="h-4 w-4" aria-hidden="true" />
					Redo
				</button>
				{(saveState === "pending" || saveState === "error") && (
					<button type="button" className={SECONDARY_BUTTON} onClick={onSaveNow}>
						Save now
					</button>
				)}
				<button type="button" className={ACTION_BUTTON} onClick={onViewAsVisitor}>
					<Eye className="h-4 w-4" aria-hidden="true" />
					View as visitor
				</button>
				<FormattingHelp />
				{/* Only where there is room for two columns (review item 18, 2026-11-24). */}
				<button type="button" className={`${ACTION_BUTTON} hidden 2xl:inline-flex`} aria-pressed={beside} onClick={() => onBeside(!beside)}>
					<Columns2 className="h-4 w-4" aria-hidden="true" />
					{beside ? "Hide the guide" : "Guide beside"}
				</button>
				{/* One dialog either way: "Publish" while it's a draft, then
				    "Visibility" to change who sees it. */}
				<button type="button" className={isPrivate ? PRIMARY_BUTTON : SECONDARY_BUTTON} onClick={() => onOpen("visibility")}>
					{isPrivate ? "Publish" : "Visibility"}
				</button>
				<details ref={menu} className="relative">
					<summary className={`${ACTION_BUTTON} cursor-pointer list-none [&::-webkit-details-marker]:hidden`} aria-label="More actions">
						<MoreHorizontal className="h-4 w-4" aria-hidden="true" />
						Actions
					</summary>
					<ul className="absolute right-0 top-full z-30 mt-1 w-60 rounded-lg border border-gray-600 bg-gray-900 py-1 text-sm shadow-lg" role="menu">
						{(
							[
								["copy", "Copy from another guide"],
								["greens", "Fill track green skills"],
								["revisions", "Revision history"],
								["changelog", "Changelog"],
								["delete", "Delete this guide"],
							] as Array<[EditorDialog, string]>
						)
							.filter(([dialog]) => dialog !== "changelog" || hasChangelog)
							.map(([dialog, label]) => (
							<li key={dialog} role="none">
								<button
									type="button"
									role="menuitem"
									onClick={() => choose(dialog)}
									className={`block w-full px-3 py-1.5 text-left transition hover:bg-gray-800 ${dialog === "delete" ? "text-highlight" : "text-gray-200"}`}
								>
									{label}
								</button>
							</li>
						))}
					</ul>
				</details>
			</span>
		</div>
	)
}
