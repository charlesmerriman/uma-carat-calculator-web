/**
 * A text box that knows the guide's marks: `==red==`, `[[Skill]]` and `((Uma))`.
 *
 * Typing `((` offers the catalogue's uma names, and inserts `((Name))`.
 * Typing `[[` offers the catalogue's skill names (skills on global, the only
 * ones a mention may name); picking one inserts `[[Name]]` where the caret
 * is. A multiline box can carry a markdown toolbar (bold, italic, red, skill,
 * link) and a Preview toggle that renders the text with the site's own
 * renderer, so what the editor sees is what the page shows.
 *
 * The field is controlled; the parent owns the value (the document).
 * What the box does with a name is hooks/useMentionBox.ts, which a planned
 * banner's note shares (carat-calculator/BannerNote.tsx).
 */

import { useId, useState, type ReactNode } from "react"
import { MarkdownContent } from "../../info/MarkdownContent"
import { SkillMention, UmaMention } from "../PvpTiles"
import { useGuideEditor } from "./GuideEditorContext"
import { FormatTools } from "./FormatTools"
import { MentionList } from "./MentionList"
import { useMentionBox } from "../../../hooks/useMentionBox"
import { FIELD_ERROR, INPUT } from "./editorStyles"

// Module scope, so MarkdownContent's memoised components keep one identity.
const renderSkill = (name: string, { scenarioLink }: { scenarioLink: boolean }) => (
	<SkillMention name={name} scenarioLink={scenarioLink} />
)
const renderUma = (name: string) => <UmaMention name={name} />

export function MentionField({
	id,
	label,
	value,
	onChange,
	multiline = false,
	markdown = false,
	placeholder,
	maxLength,
	errors = [],
	className = "",
	rows = 4,
	hideLabel = false,
	children,
}: {
	id?: string
	/** The accessible name; drawn as a label only with `children` unset. */
	label: string
	value: string
	onChange: (value: string) => void
	multiline?: boolean
	/** A toolbar and a Preview toggle (multiline only). */
	markdown?: boolean
	placeholder?: string
	maxLength?: number
	errors?: string[]
	className?: string
	rows?: number
	/** Keeps the label for screen readers only, where the row already says what the box is. */
	hideLabel?: boolean
	/** Drawn as the label row's extra content (a hint, a count). */
	children?: ReactNode
}) {
	const generated = useId()
	const fieldId = id ?? generated
	const { index } = useGuideEditor()
	const [preview, setPreview] = useState(false)

	const box = useMentionBox({ value, onChange, index })

	const listId = `${fieldId}-mentions`
	const shared = {
		id: fieldId,
		...box.fieldProps,
		placeholder,
		maxLength,
		onBlur: box.leave,
		"aria-label": children ? label : undefined,
		"aria-autocomplete": "list" as const,
		"aria-controls": box.suggestions.length > 0 ? listId : undefined,
		"aria-invalid": errors.length > 0 || undefined,
		className: `${INPUT} w-full ${multiline ? "resize-y leading-relaxed" : ""}`,
	}

	return (
		<div className={`flex flex-col gap-1 ${className}`}>
			<div className={hideLabel ? "sr-only" : "flex flex-wrap items-center justify-between gap-2"}>
				{children ? (
					<span className="text-xs font-semibold uppercase tracking-wide text-gray-400">{label}</span>
				) : (
					<label htmlFor={fieldId} className="text-xs font-semibold uppercase tracking-wide text-gray-400">
						{label}
					</label>
				)}
				<div className="flex items-center gap-1">
					{children}
					{multiline && markdown && (
						<FormatTools
							wrap={box.wrap}
							onSkill={() => box.wrap("[[", "]]", "Skill name")}
							onLink={() => box.wrap("[", "](/faq)", "the words")}
							preview={preview}
							onPreview={() => setPreview(!preview)}
						/>
					)}
				</div>
			</div>
			{preview && multiline ? (
				<div className="min-h-16 rounded border border-gray-700 bg-gray-900/40 px-3 py-2 text-sm">
					{value.trim() ? (
						<MarkdownContent markdown={value} paragraphClassName="mt-2 first:mt-0 leading-relaxed text-gray-300" renderSkill={renderSkill} renderUma={renderUma} />
					) : (
						<p className="text-gray-500">Nothing to preview yet.</p>
					)}
				</div>
			) : (
				<div className="relative">
					{multiline ? (
						<textarea rows={rows} {...shared} />
					) : (
						<input type="text" {...shared} />
					)}
					<MentionList id={listId} box={box} />
				</div>
			)}
			{errors.map((message) => (
				<p key={message} className={FIELD_ERROR} role="alert">
					{message}
				</p>
			))}
		</div>
	)
}
