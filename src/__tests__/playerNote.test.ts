/**
 * A player's note split into bold, italic, red and mentions (utils/playerNote.ts).
 * Half of these are the notes people wrote BEFORE notes took formatting: every
 * one of those must come out as the one plain piece it went in as.
 */

import { describe, expect, it } from "vitest"
import { plainPlayerNote, splitPlayerNote, type PlayerNotePiece } from "../utils/playerNote"

/** The pieces as a short string, so a case reads on one line. */
const shape = (pieces: PlayerNotePiece[]): string =>
	pieces
		.map((piece) =>
			piece.kind === "text" ? piece.text : "name" in piece ? `{${piece.kind}:${piece.name}}` : `<${piece.kind}>${shape(piece.pieces)}</>`
		)
		.join("")
const read = (text: string) => shape(splitPlayerNote(text))

describe("a note from before formatting reads as it was typed", () => {
	it.each([
		"*",
		"**",
		"5* only",
		"5* uma and 4* card",
		"3*SSR and 2*SR",
		"2*3*4 = 24",
		"200 pulls*\n*if I get lucky",
		"* one\n* two",
		"a * b * c",
		"*not closed",
		"**not closed",
		"*over\ntwo lines*",
		"★★★★ / ***** / ****",
		"** spaced **",
		"=====",
		"==",
		"Title\n=====\nwords",
		"Title\n-----\nwords",
		"=== Title ===",
		"===Title===",
		"a == b == c",
		"x = 1, y == 2",
		"# not a heading\n- not a list\n> not a quote\n    not code",
		"1. first\n2. second",
		"100~200 now, 300~400 later",
		"snake_case and _this_ and __that__",
		"<b>not bold</b> <script>alert(1)</script> &amp; &lt;",
		"[words](https://example.com) ![x](https://example.com/x.png)",
		"https://example.com/a*b*c",
		"`code`",
		"[one] (two) [[]] (())",
		"\\*escaped",
	])("%j", (note) => {
		expect(splitPlayerNote(note)).toEqual([{ kind: "text", text: note }])
		expect(plainPlayerNote(note)).toBe(note)
	})

	it("an empty note has no pieces", () => {
		expect(splitPlayerNote("")).toEqual([])
	})
})

describe("formatting", () => {
	it.each([
		["**bold**", "<bold>bold</>"],
		["*italic*", "<italic>italic</>"],
		["***both***", "<bold><italic>both</></>"],
		["==red==", "<highlight>red</>"],
		["a **b** c *d* e", "a <bold>b</> c <italic>d</> e"],
		["**one** and **two**", "<bold>one</> and <bold>two</>"],
		["**bold *and italic* in it**", "<bold>bold <italic>and italic</> in it</>"],
		["**bold *to the end***", "<bold>bold <italic>to the end</></>"],
		["***first* then bold**", "<bold><italic>first</> then bold</>"],
		["*italic **and bold** in it*", "<italic>italic <bold>and bold</> in it</>"],
		["==**red and bold**==", "<highlight><bold>red and bold</></>"],
		["**==red and bold==**", "<bold><highlight>red and bold</></>"],
		["**(Ace | Runner):** x", "<bold>(Ace | Runner):</> x"],
		["これは**重要**です", "これは<bold>重要</>です"],
		["**5* uma**", "<bold>5* uma</>"],
	])("%j", (note, expected) => {
		expect(read(note)).toBe(expected)
	})

	it("reads mentions, an outfit's own brackets included, anywhere", () => {
		expect(read("Take [[Groundwork]] on ((Oguri Cap (Christmas)))")).toBe("Take {skill:Groundwork} on {uma:Oguri Cap (Christmas)}")
		expect(read("**((Mr. C.B.)) has [[Encroaching Shadow]]**")).toBe("<bold>{uma:Mr. C.B.} has {skill:Encroaching Shadow}</>")
		expect(read("==[[Groundwork]]==")).toBe("<highlight>{skill:Groundwork}</>")
	})

	it("reads the banner note from the request", () => {
		const note = "**Mr. C.B. (Ace | End Closer | Medium/Long)**\nShe is strong.\n==Recommended for:== Dolphins, Selectors (Low Priority)\nCM #24 (★★★★)"
		expect(read(note)).toBe(
			"<bold>Mr. C.B. (Ace | End Closer | Medium/Long)</>\nShe is strong.\n<highlight>Recommended for:</> Dolphins, Selectors (Low Priority)\nCM #24 (★★★★)"
		)
		expect(plainPlayerNote(note)).toBe("Mr. C.B. (Ace | End Closer | Medium/Long)\nShe is strong.\nRecommended for: Dolphins, Selectors (Low Priority)\nCM #24 (★★★★)")
	})

	it("stays quick on a note made of nothing but marks", () => {
		const start = performance.now()
		for (const mark of ["*a ", "**a ", "(", "[[a", "==a ", "*a **b "]) splitPlayerNote(mark.repeat(1000).slice(0, 1000))
		expect(performance.now() - start).toBeLessThan(500)
	})
})
