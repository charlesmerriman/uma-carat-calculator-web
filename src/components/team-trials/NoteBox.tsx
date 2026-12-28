/**
 * The player's own notes in Team Trials: one on each uma, in a row at the
 * foot of her column on the race page, and one on each week of the Weekly
 * log. A note follows the uma (the owner's call, 2026-12-20): a planned
 * uma's lives on her plan, a veteran's on the veteran, so the Collection's
 * veteran editor shows the same one. Shown only to the player.
 *
 * HOW A NOTE SAVES. The box keeps what is typed and hands it on:
 *
 *   - A plan's note at every keystroke, like the column's target box: it
 *     joins the plan's other edits on the lineup saver, which already waits
 *     out the typing (hooks/useTrialsLineups.ts) and shows "Saving".
 *   - A veteran's or a week's (`wait`) once the typing pauses, on leaving the
 *     box, and when the box goes away with something unsent. Each is a
 *     request of its own (PATCH /trained-umas/<id>, PUT /team-trials/weeks),
 *     and one per keystroke would run into the per-account request limit.
 *
 * While the box has focus it keeps the player's text, whatever comes back
 * from a save; once it loses focus it shows the stored note again, so a
 * change made elsewhere (the Collection, another tab) appears on the next
 * look rather than being typed over.
 *
 * An API older than the field sends no `note` at all; the callers then draw
 * no box (and send none), so nothing typed is ever silently dropped.
 */

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react"
import { useLimit } from "../../hooks/useLimit"
import { NOTE_MAX_LENGTH } from "../../utils/trainedUmas"

/** How long a `wait` box lets the typing pause before it saves on its own. */
const WAIT_MS = 800

export function NoteBox({ value, onSave, wait = false, rows = 2, limit = NOTE_MAX_LENGTH, label, labelledBy }: {
	/** The stored note ("" for none). */
	value: string
	onSave: (note: string) => void
	/** Save once the typing pauses (and on leaving the box) instead of at every keystroke. */
	wait?: boolean
	/** Its height before anything is typed, where a browser can't fit the box to its text. */
	rows?: number
	/** How long the note may be. One stored longer (a pledge that ended) can be kept or shortened. */
	limit?: number
	/** The box's name for a screen reader, when no heading names it (`labelledBy`). */
	label?: string
	labelledBy?: string
}) {
	const [text, setText] = useState(value)
	const [focused, setFocused] = useState(false)
	// The stored note this box last saw. When it changes while the player isn't
	// typing here, the box shows it (React's "adjust state on a prop change":
	// set during render, so there's never a frame of the old text).
	const [seen, setSeen] = useState(value)
	if (value !== seen) {
		setSeen(value)
		if (!focused) setText(value)
	}

	// What the box still owes a save, and its timer. Refs, so the flush on
	// unmount sends the latest text whatever render it closes over.
	const owed = useRef<string | null>(null)
	const timer = useRef<number | null>(null)
	const save = useRef(onSave)
	useEffect(() => {
		save.current = onSave
	}, [onSave])
	const flush = useCallback(() => {
		if (timer.current !== null) window.clearTimeout(timer.current)
		timer.current = null
		const note = owed.current
		owed.current = null
		if (note !== null) save.current(note)
	}, [])
	// Leaving the page (or the column) mid-pause still sends what was typed.
	useEffect(() => flush, [flush])

	return (
		<textarea
			className="g-input g-notebox"
			aria-label={label}
			aria-labelledby={labelledBy}
			maxLength={Math.max(limit, value.length)}
			rows={rows}
			value={text}
			onFocus={() => setFocused(true)}
			onBlur={() => {
				setFocused(false)
				flush()
			}}
			onChange={(change) => {
				const note = change.target.value
				setText(note)
				if (!wait) {
					onSave(note)
					return
				}
				owed.current = note
				if (timer.current !== null) window.clearTimeout(timer.current)
				timer.current = window.setTimeout(flush, WAIT_MS)
			}}
		/>
	)
}

/**
 * A race-page column's Note row: the row under Parents (`.g-lane__note`,
 * teamTrials.css). Every column draws it, empty or not, since it ends the
 * column and carries its bottom padding, as KitRows' rows do above it.
 */
export function NoteRow({ children }: { children?: ReactNode }) {
	return <div className="g-lane__note">{children}</div>
}

/** The column's note: a "Note" heading in the column's section style, over the box it names. */
export function LaneNote(props: { value: string; onSave: (note: string) => void; wait?: boolean; limit?: number }) {
	const id = useId()
	return (
		<>
			<h3 className="g-sub" id={id}>
				Note
			</h3>
			<NoteBox {...props} labelledBy={id} />
		</>
	)
}

/** A veteran's note, the same one her Collection card shows, and as long as it may be there. */
export function VeteranLaneNote(props: { value: string; onSave: (note: string) => void }) {
	const { limit } = useLimit("pvp_note_length")
	return <LaneNote {...props} wait limit={limit} />
}
