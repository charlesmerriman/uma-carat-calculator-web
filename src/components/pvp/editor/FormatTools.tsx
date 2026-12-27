/**
 * The tools over a text box that takes formatting: bold, italic, red, a
 * skill's name, and Preview. The guide editors' boxes (MentionField) and the
 * Calculator's notes (BannerNoteEditor) draw the same row; an uma's name and a
 * link are there only where the caller offers them, and `children` go last.
 */

import type { MouseEvent, ReactNode } from "react"
import { Bold, Eye, EyeOff, Highlighter, Italic, Link2, UserRound, Sparkles } from "lucide-react"
import { ICON_BUTTON } from "./editorStyles"

/** A press on a tool leaves the caret (and what is selected) in the box. */
const keepFocus = (mouse: MouseEvent) => mouse.preventDefault()

export function FormatTools({ wrap, onSkill, onUma, onLink, preview, onPreview, toolClassName = ICON_BUTTON, children }: {
	/** Marks round the selection, or round the third word when there is none. */
	wrap: (before: string, after: string, fallback: string) => void
	onSkill: () => void
	onUma?: () => void
	onLink?: () => void
	preview: boolean
	onPreview: () => void
	toolClassName?: string
	children?: ReactNode
}) {
	const tool = (label: string, title: string, icon: ReactNode, onClick: () => void) => (
		<button type="button" className={toolClassName} title={title} aria-label={label} disabled={preview} onMouseDown={keepFocus} onClick={onClick}>
			{icon}
		</button>
	)
	return (
		<>
			{tool("Bold", "Bold", <Bold className="h-4 w-4" />, () => wrap("**", "**", "bold"))}
			{tool("Italic", "Italic", <Italic className="h-4 w-4" />, () => wrap("*", "*", "italic"))}
			{tool("Red text", "Red text (a must-have)", <Highlighter className="h-4 w-4" />, () => wrap("==", "==", "Must have"))}
			{tool("Skill mention", "Skill mention", <Sparkles className="h-4 w-4" />, onSkill)}
			{onUma && tool("Uma mention", "Uma mention", <UserRound className="h-4 w-4" />, onUma)}
			{onLink && tool("Link", "Link", <Link2 className="h-4 w-4" />, onLink)}
			<button
				type="button"
				className={`${toolClassName} ${preview ? "text-brand" : ""}`}
				aria-pressed={preview}
				title={preview ? "Back to editing" : "Preview"}
				aria-label={preview ? "Back to editing" : "Preview"}
				onMouseDown={keepFocus}
				onClick={onPreview}
			>
				{preview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
			</button>
			{children}
		</>
	)
}
