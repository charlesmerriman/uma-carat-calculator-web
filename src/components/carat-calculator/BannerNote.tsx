import { useId, useMemo, useState } from "react"
import { ArrowUpRight, SlidersHorizontal } from "lucide-react"
import { PATREON_URL } from "../../constants/links"
import { useMentionBox } from "../../hooks/useMentionBox"
import { useLimit } from "../../hooks/useLimit"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useSkillList } from "../../hooks/useSkillList"
import { withShownSkills } from "../../utils/skillList"
import { plainPlayerNote } from "../../utils/playerNote"
import { NoteHelp } from "../notes/NoteHelp"
import { NoteMentions, PlayerNote } from "../notes/PlayerNote"
import { FormatTools } from "../pvp/editor/FormatTools"
import { MentionList } from "../pvp/editor/MentionList"
import { ICON_BUTTON } from "../pvp/editor/editorStyles"

/** The counter stays hidden until the note is this close to the limit. */
const COUNTER_MARGIN = 100

interface BannerNoteButtonProps {
	/** The saved note, so the button can show whether the row has one. */
	note: string
	/**
	 * Whether any row option is set (utils/rowOptions hasRowOptions). The
	 * button opens the whole options panel now, note included, so an override
	 * inks it in exactly as a note does.
	 */
	hasOptions?: boolean
	open: boolean
	onToggle: () => void
	disabled?: boolean
	/** Sizing and placement differ between the mobile card and the desktop cell. */
	className: string
}

/**
 * Toggles a row's options panel: its overrides and its note. Bright and filled
 * in when the row has a note or an override, dim and hollow when it has
 * neither, so a customised row can be spotted down the sheet without opening
 * every one. Grays rather than a hue on purpose: the gray scale
 * is remapped per theme, whereas a stock amber measures ~1.7:1 on the light
 * theme's card fill (see --color-staging in index.css). The label and tooltip
 * change too (WCAG 1.4.1), and the tooltip carries the note itself so a quick
 * hover reads it.
 */
export const BannerNoteButton = ({
	note,
	hasOptions = false,
	open,
	onToggle,
	disabled = false,
	className,
}: BannerNoteButtonProps) => {
	const hasNote = note.length > 0
	const inked = hasNote || hasOptions
	const label = inked ? "Edit row options and note" : "Row options and note"

	return (
		<button
			type="button"
			onClick={onToggle}
			disabled={disabled}
			aria-label={label}
			aria-expanded={open}
			title={hasNote ? plainPlayerNote(note) : disabled ? "Pick a banner first" : label}
			className={`${className} ${
				inked ? "text-gray-100" : "text-gray-500"
			} disabled:cursor-not-allowed disabled:opacity-40`}
		>
			<SlidersHorizontal
				className="h-4 w-4"
				// A row with something set reads as "inked in": heavier strokes.
				strokeWidth={inked ? 2.75 : 2}
			/>
		</button>
	)
}

/** A tool sized for a finger, on the phone card and the campaign's card. */
const TOUCH_TOOL = ICON_BUTTON.replace("h-7 w-7", "h-9 w-9")

interface BannerNoteEditorProps {
	note: string
	/** Names the banner (or campaign) in the field's accessible label. */
	bannerName: string
	/** Called once, with the trimmed text, when the field loses focus. */
	onCommit: (note: string) => void
	/** Fill the desktop drawer's Note column, top to bottom, instead of two rows. */
	fill?: boolean
	/**
	 * Opened by a button of its own (a campaign's note on the Selectors page),
	 * not as one field of an options panel: take the focus, and grow with the text.
	 */
	standalone?: boolean
	className?: string
}

/**
 * The note field itself, shown under a row while its note button is open, and
 * on a campaign's card (selectors/CampaignCard).
 *
 * The text lives in LOCAL state while the person types and reaches the plan
 * only on blur. Every change to the plan schedules an auto-save of the whole
 * row list, so committing per keystroke would PATCH the entire plan once per
 * character.
 *
 * The box holds the note as it was typed. How it reads is PlayerNote, which
 * Preview draws in the box's place, and everyone who opens the posted plan
 * sees. The tools and the list of names are the guide editors' own.
 */
export const BannerNoteEditor = ({
	note,
	bannerName,
	onCommit,
	fill = false,
	standalone = false,
	className = "",
}: BannerNoteEditorProps) => {
	const [draft, setDraft] = useState(note)
	const [preview, setPreview] = useState(false)
	// The names come with the catalogue, which waits until one is being typed:
	// most notes name nobody, and this is the Calculator (utils/hoverCards.ts,
	// PAGES_WITHOUT_CARDS, on what loading it here for everyone would cost).
	const [namesWanted, setNamesWanted] = useState(false)
	const catalogue = usePvpCatalogue(namesWanted)
	// Every skill, evolved and JP-only ones too, as the guide editors offer. Global's alone until it lands.
	const skillList = useSkillList(namesWanted)
	const index = useMemo(() => (catalogue.status === "ready" ? withShownSkills(catalogue, skillList) : null), [catalogue, skillList])
	const listId = useId()

	// Reset the draft when the saved note changes underneath it (the other
	// form factor's editor committed, or a reload brought new data). This is
	// React's "adjust state during render" pattern, used instead of an effect
	// so there is no frame where the old draft shows against the new note.
	const [syncedNote, setSyncedNote] = useState(note)
	if (note !== syncedNote) {
		setSyncedNote(note)
		setDraft(note)
	}

	// A note already over the limit (a pledge that ended, a copied plan) keeps
	// its length: it can be shortened and not lengthened, the rule the server
	// saves by (backend note_limits.py). `draft` is in it because the limit can
	// drop under a note being typed, and deleting must still work then.
	const { limit, canGetMore } = useLimit("note_length")
	const cap = Math.max(limit, note.length, draft.length)

	const box = useMentionBox({
		value: draft,
		// The box's own maxLength stops typing at the cap, but not a tool or a
		// picked name, and the save would leave out a note over it.
		onChange: (next) => {
			if (next.length <= cap) setDraft(next)
		},
		index,
	})
	if (box.naming && !namesWanted) setNamesWanted(true)

	const commit = (): void => {
		// Trimmed here because the server trims too: committing the raw text
		// would leave local state differing from what was saved.
		const trimmed = draft.trim()
		if (trimmed !== draft) setDraft(trimmed)
		if (trimmed !== note) onCommit(trimmed)
	}

	return (
		<div className={`flex flex-col gap-1 ${fill ? "flex-1" : ""} ${className}`}>
			<div className="-mx-1 flex items-center">
				<FormatTools
					wrap={box.wrap}
					onSkill={() => box.startMention("skill")}
					onUma={() => box.startMention("uma")}
					preview={preview}
					onPreview={() => {
						// The box is about to go, and a box that is taken away says no goodbye (no blur).
						commit()
						setPreview(!preview)
					}}
					toolClassName={fill ? ICON_BUTTON : TOUCH_TOOL}
				>
					<NoteHelp className={fill ? ICON_BUTTON : TOUCH_TOOL} />
				</FormatTools>
			</div>
			{preview ? (
				<div
					aria-label={`Preview of the note for ${bannerName}`}
					role="group"
					className={`min-h-[3.75rem] whitespace-pre-line wrap-anywhere rounded-md border border-gray-700 px-2 py-1.5 text-sm text-gray-300 ${fill ? "flex-1" : ""}`}
				>
					<NoteMentions texts={[draft]}>
						<PlayerNote text={draft} />
					</NoteMentions>
				</div>
			) : (
				<div className={`relative flex flex-col ${fill ? "flex-1" : ""}`}>
					<textarea
						{...box.fieldProps}
						onBlur={() => {
							box.leave()
							commit()
						}}
						maxLength={cap}
						rows={2}
						autoFocus={standalone}
						aria-label={`Note for ${bannerName}`}
						aria-autocomplete="list"
						aria-controls={box.suggestions.length > 0 ? listId : undefined}
						placeholder="A reminder for yourself. Only you can see it."
						className={`w-full ${fill ? "min-h-[4.5rem] flex-1 resize-none" : "resize-y"} ${standalone ? "field-sizing-content min-h-[3.75rem]" : ""} rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-sm text-gray-100 placeholder:text-gray-500 focus:border-gray-400 focus:outline-none`}
					/>
					{/* The desktop drawer lets the list float over the rows below; the cards clip. */}
					<MentionList id={listId} box={box} inFlow={!fill} />
				</div>
			)}
			{draft.length >= limit - COUNTER_MARGIN && (
				<div className="flex items-center gap-2 text-gray-400">
					{canGetMore && draft.length >= limit && (
						<a
							href={PATREON_URL}
							target="_blank"
							rel="noopener noreferrer"
							className="inline-flex items-center gap-1 text-xs text-brand underline-offset-2 hover:underline"
						>
							Longer notes on Patreon
							<ArrowUpRight className="h-3 w-3" aria-hidden="true" />
						</a>
					)}
					<span className="ml-auto text-[10px]">
						{draft.length}/{limit}
					</span>
				</div>
			)}
		</div>
	)
}
