/**
 * A text box that knows `[[Skill]]` and `((Uma))`: which name the caret is
 * inside, what the catalogue offers for it, and the edits a list or a toolbar
 * makes. The box itself (its layout, its label, when it saves) is the
 * caller's: MentionField for the guide editors, BannerNoteEditor for a note.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type SyntheticEvent } from "react"
import type { PvpCatalogueIndex } from "./usePvpCatalogue"
import type { CatalogueSkill, CatalogueUma } from "../types/pvpTeam"
import { mentionName } from "../utils/catalogueMentions"
import { skillMatches, skillSearchWords } from "../utils/skillList"

/** A suggestion: what it inserts, and the skill or uma it names (for the picture and the kind). */
export type Suggestion = { insert: string; skill: CatalogueSkill; uma?: undefined } | { insert: string; uma: CatalogueUma; skill?: undefined }

export type MentionBoxElement = HTMLInputElement | HTMLTextAreaElement

const MAX_SUGGESTIONS = 8

/**
 * The `[[fragment` or `((fragment` the caret sits in, or null: a skill or an
 * uma (((Uma name)), 2026-11-18), whichever opened last. An uma's
 * fragment may hold her outfit's own "(".
 */
function openMention(value: string, caret: number): { start: number; query: string; kind: "skill" | "uma" } | null {
	const before = value.slice(0, caret)
	const skillAt = before.lastIndexOf("[[")
	const umaAt = before.lastIndexOf("((")
	if (skillAt === -1 && umaAt === -1) return null
	const kind = umaAt > skillAt ? "uma" : "skill"
	const start = kind === "uma" ? umaAt : skillAt
	const fragment = before.slice(start + 2)
	if (fragment.includes("\n")) return null
	if (kind === "skill" && (fragment.includes("]]") || fragment.includes("[["))) return null
	if (kind === "uma" && fragment.includes("))")) return null
	return { start, query: fragment, kind }
}

export function useMentionBox({ value, onChange, index }: {
	value: string
	onChange: (value: string) => void
	/** Null while the catalogue isn't loaded: the box works, with nothing to offer. */
	index: PvpCatalogueIndex | null
}) {
	const fieldRef = useRef<MentionBoxElement | null>(null)
	const [caret, setCaret] = useState<number | null>(null)
	const [highlighted, setHighlighted] = useState(0)
	/** `leave`'s timer: the box can go before it is up. */
	const leaving = useRef(0)
	useEffect(() => () => window.clearTimeout(leaving.current), [])
	// An object, so placing the caret twice at one spot is still two placings.
	const [placing, setPlacing] = useState<{ at: number } | null>(null)

	const mention = caret === null ? null : openMention(value, caret)
	const suggestions = useMemo(() => {
		if (!mention || !index) return []
		if (mention.kind === "uma") {
			// Every word typed in the name, in any order ("oguri xmas" finds no one; "oguri christ" does).
			const words = mention.query.toLowerCase().split(/\s+/).filter(Boolean)
			return index.catalogue.umas
				.filter((uma) => words.every((word) => uma.name.toLowerCase().includes(word)))
				.slice(0, MAX_SUGGESTIONS)
				.map((uma): Suggestion => ({ insert: uma.name, uma }))
		}
		const words = skillSearchWords(mention.query)
		const found: Suggestion[] = []
		for (const skill of index.catalogue.skills) {
			// Matched by any name or the id, but always suggested by the shown
			// name: that is what the guide should say. A unique and its
			// inherited copy share a name, so each is offered, the copy
			// written with " (inherited)" (2026-11-20).
			if (!skillMatches(skill, words)) continue
			const insert = mentionName(skill)
			if (!found.some((suggestion) => suggestion.insert === insert)) found.push({ insert, skill })
			if (found.length >= MAX_SUGGESTIONS) break
		}
		return found
	}, [index, mention])

	/** An edit made for the writer (a picked name, a tool), and where it leaves the caret. */
	const setValue = (next: string, nextCaret: number) => {
		onChange(next)
		setCaret(nextCaret)
		setPlacing({ at: nextCaret })
	}
	// Once the new text is in the box, before the next key can land in it.
	useLayoutEffect(() => {
		const field = fieldRef.current
		if (!placing || !field) return
		field.focus()
		field.setSelectionRange(placing.at, placing.at)
	}, [placing])

	const insertMention = ({ insert: name }: Suggestion) => {
		if (!mention || caret === null) return
		const [open, close] = mention.kind === "uma" ? ["((", "))"] : ["[[", "]]"]
		// Picked inside a name that already has its closing brackets: they are used, not doubled.
		const rest = value.slice(caret)
		const after = rest.startsWith(close) ? rest.slice(close.length) : rest
		const next = `${value.slice(0, mention.start)}${open}${name}${close}${after}`
		setValue(next, mention.start + name.length + 4)
	}

	/**
	 * Put marks round the selection, or round `fallback` when nothing is
	 * selected. Each line gets its own pair, and the spaces at its ends stay
	 * outside them: a double click on Windows selects the space after the word
	 * too, and "**word **" is not bold.
	 */
	const wrap = (before: string, after: string, fallback = "") => {
		const field = fieldRef.current
		if (!field) return
		const start = field.selectionStart ?? value.length
		const end = field.selectionEnd ?? start
		const marked = (value.slice(start, end) || fallback)
			.split("\n")
			.map((line) => {
				const words = line.trim()
				return words ? line.replace(words, () => `${before}${words}${after}`) : line
			})
			.join("\n")
		setValue(`${value.slice(0, start)}${marked}${value.slice(end)}`, start + marked.length)
	}

	/**
	 * Start a name at the caret, which opens the list; a selection is taken as
	 * the name itself.
	 */
	const startMention = (kind: "skill" | "uma") => {
		const field = fieldRef.current
		if (!field) return
		const [open, close] = kind === "uma" ? ["((", "))"] : ["[[", "]]"]
		const start = field.selectionStart ?? value.length
		if ((field.selectionEnd ?? start) > start) wrap(open, close)
		else setValue(`${value.slice(0, start)}${open}${value.slice(start)}`, start + open.length)
	}

	const fieldProps = {
		ref: (node: MentionBoxElement | null) => {
			fieldRef.current = node
		},
		value,
		onChange: (change: ChangeEvent<MentionBoxElement>) => {
			onChange(change.target.value)
			setCaret(change.target.selectionStart)
			setHighlighted(0)
		},
		onKeyDown: (key: KeyboardEvent<MentionBoxElement>) => {
			if (suggestions.length === 0) return
			if (key.key === "ArrowDown") {
				key.preventDefault()
				setHighlighted((current) => (current + 1) % suggestions.length)
			} else if (key.key === "ArrowUp") {
				key.preventDefault()
				setHighlighted((current) => (current - 1 + suggestions.length) % suggestions.length)
			} else if (key.key === "Enter" || key.key === "Tab") {
				key.preventDefault()
				insertMention(suggestions[highlighted] ?? suggestions[0])
			} else if (key.key === "Escape") {
				// Closes the names alone, and not the dialog the box may be in.
				key.preventDefault()
				setCaret(null)
			}
		},
		onSelect: (select: SyntheticEvent<MentionBoxElement>) => setCaret(select.currentTarget.selectionStart),
	}

	return {
		fieldProps,
		/** Close the list a moment after the box is left, so a click on it still lands. */
		leave: () => {
			window.clearTimeout(leaving.current)
			leaving.current = window.setTimeout(() => setCaret(null), 150)
		},
		/** The caret is inside a name being typed: "skill", "uma" or null. */
		naming: mention?.kind ?? null,
		suggestions,
		highlighted,
		insertMention,
		wrap,
		startMention,
	}
}
