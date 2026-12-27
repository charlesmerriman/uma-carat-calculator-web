/**
 * A player's own note (on a planned banner, or on a campaign), split into the
 * pieces it is drawn from: the guide's three marks (remarkHighlight.ts) plus
 *
 *   **bold**   *italic*   ***both***
 *
 * NOT MARKDOWN, on purpose. The guide's big boxes are, but notes have been
 * plain text since long before they took formatting, and markdown would redraw
 * those: a line under a row of "===" turns into a heading, "- " into a bullet,
 * four spaces into a code block, "100~200, 300~400" into struck out text, and
 * single line breaks vanish. So a note is read by the guide's one-line parser,
 * and everything that isn't one of the marks above stays as it was typed.
 * There is no link and no picture: "[words](address)" shows as those letters.
 *
 * WHAT COUNTS AS A MARK is a little stricter than in a guide, for the same
 * old notes:
 * - The marks hug their words: "a * b * c", "== b ==" and a lone "*" stay.
 * - A star straight after a digit or a Latin letter opens nothing:
 *   "3*SSR and 2*SR", "2*3*4", "a*b*c".
 * - A row of "=" or "*" is a row of "=" or "*".
 * - Nothing runs over a line break.
 */

import { TOKEN } from "./remarkHighlight"

export type PlayerNotePiece =
	| { kind: "text"; text: string }
	| { kind: "bold" | "italic" | "highlight"; pieces: PlayerNotePiece[] }
	// `typed` is the mention as written, for a name nobody knows.
	| { kind: "skill" | "uma"; name: string; typed: string }

const SPACE = /\s/u
const DIGIT_OR_LATIN = /[\p{N}\p{Script=Latin}]/u
const WORD = /[\p{L}\p{N}]/u

/** One run of stars, and whether it may open or close bold or italic. */
interface StarRun {
	at: number
	length: number
	opens: boolean
	closes: boolean
}

/**
 * Markdown's own rule for a run of stars (CommonMark, "flanking"), plus the
 * rule above about digits and Latin letters: it opens when text follows it, closes when text comes
 * before it, and punctuation on the inside needs a space or punctuation on
 * the outside. Japanese has no spaces, so letters on both sides still work.
 */
function starRun(text: string, at: number): StarRun {
	let end = at
	while (text[end] === "*") end++
	const before = text[at - 1] ?? " "
	const after = text[end] ?? " "
	const spaceBefore = SPACE.test(before)
	const spaceAfter = SPACE.test(after)
	return {
		at,
		length: end - at,
		opens: !spaceAfter && !DIGIT_OR_LATIN.test(before) && (WORD.test(after) || !WORD.test(before)),
		closes: !spaceBefore && (WORD.test(before) || !WORD.test(after)),
	}
}

/** The text's `==`, `[[` or `((` mark starting exactly at `at`, if there is one. */
function tokenAt(text: string, at: number): RegExpExecArray | null {
	if (text[at] !== "=" && text[at] !== "[" && text[at] !== "(") return null
	const pattern = new RegExp(TOKEN.source, "y")
	pattern.lastIndex = at
	const match = pattern.exec(text)
	if (!match || match[1] === undefined) return match
	// A highlight hugs its words, and isn't part of a longer row of "=".
	const end = at + match[0].length
	const hugs = match[1].trim() === match[1]
	return hugs && text[at - 1] !== "=" && text[end] !== "=" ? match : null
}

/**
 * Where the emphasis `width` stars wide, whose words start at `from`, ends:
 * the index of its first closing star, or -1. `width` 1 is italic and 2 is
 * bold; the other of the two may be open inside, and one run of three stars
 * closes both. A mention is stepped over whole.
 */
function closingStars(text: string, from: number, width: 1 | 2): number {
	const other = 3 - width
	let inside = false
	let at = from
	while (at < text.length && text[at] !== "\n") {
		if (text[at] !== "*") {
			const token = tokenAt(text, at)
			// A highlight is walked into: its words may hold stars of their own.
			at += token && token[1] === undefined ? token[0].length : 1
			continue
		}
		const run = starRun(text, at)
		if (at === from) {
			// The words start with stars of their own: "***a* b**".
			inside = run.length === other
		} else if (run.length === width && run.closes) {
			return at
		} else if (run.length === 3 && run.closes) {
			return inside ? at + other : at
		} else if (run.length === other) {
			if (inside && run.closes) inside = false
			else if (run.opens) inside = true
		}
		at += run.length
	}
	return -1
}

/** Bold, italic or both starting at `at`: the piece and where it ends. */
function emphasisAt(text: string, at: number): { piece: PlayerNotePiece; end: number } | null {
	const run = starRun(text, at)
	if (run.length > 3 || !run.opens) return null
	if (run.length === 3) {
		const end = text.indexOf("***", at + 3)
		const line = text.indexOf("\n", at)
		if (end !== -1 && (line === -1 || end < line) && starRun(text, end).closes && !text.slice(at + 3, end).includes("*")) {
			return { piece: { kind: "bold", pieces: [{ kind: "italic", pieces: splitPlayerNote(text.slice(at + 3, end)) }] }, end: end + 3 }
		}
	}
	const widths: (1 | 2)[] = run.length === 3 ? [2, 1] : [run.length === 2 ? 2 : 1]
	for (const width of widths) {
		const from = at + width
		const end = closingStars(text, from, width)
		if (end > from) {
			return { piece: { kind: width === 2 ? "bold" : "italic", pieces: splitPlayerNote(text.slice(from, end)) }, end: end + width }
		}
	}
	return null
}

/** "**Take** [[Groundwork]]" -> bold text, then text, then a skill. */
export function splitPlayerNote(text: string): PlayerNotePiece[] {
	const pieces: PlayerNotePiece[] = []
	let plainFrom = 0
	let at = 0
	const push = (piece: PlayerNotePiece, end: number) => {
		if (at > plainFrom) pieces.push({ kind: "text", text: text.slice(plainFrom, at) })
		pieces.push(piece)
		at = end
		plainFrom = end
	}
	while (at < text.length) {
		if (text[at] === "*") {
			const found = emphasisAt(text, at)
			if (found) push(found.piece, found.end)
			// The whole run is plain, so its later stars never open on their own.
			else at += starRun(text, at).length
			continue
		}
		const token = tokenAt(text, at)
		if (!token) {
			at++
			continue
		}
		const [typed, highlight, skill, uma] = token
		push(
			highlight !== undefined
				? { kind: "highlight", pieces: splitPlayerNote(highlight) }
				: skill !== undefined
					? { kind: "skill", name: skill.trim(), typed }
					: { kind: "uma", name: uma.trim(), typed },
			at + typed.length
		)
	}
	if (plainFrom < text.length) pieces.push({ kind: "text", text: text.slice(plainFrom) })
	return pieces
}

/**
 * The note as plain words, for a tooltip or a picture's measurements: the
 * marks gone, a mention as its name.
 */
export function plainPlayerNote(text: string): string {
	const flatten = (pieces: PlayerNotePiece[]): string =>
		pieces.map((piece) => (piece.kind === "text" ? piece.text : "name" in piece ? piece.name : flatten(piece.pieces))).join("")
	return flatten(splitPlayerNote(text))
}

/** Whether the note names a skill or an uma, so the catalogue is worth fetching. */
export function hasMention(text: string): boolean {
	return (text.includes("[[") && text.includes("]]")) || (text.includes("((") && text.includes("))"))
}
