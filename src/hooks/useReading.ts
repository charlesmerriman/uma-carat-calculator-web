import { useEffect, useRef, useState, type RefObject } from "react"
import { useMotionCode } from "../motion/play"
import { markLanding } from "./useLanding"

const loadMarks = () => import("../motion/marks")

/** How far down the window under the bar a part's top has to have come for it to be the one being read. */
const READ_AT = 0.3
/** Two parts whose tops are this close stand beside each other. */
const BESIDE = 4

/** Only a row that stays in the window has a line worth moving. The FAQ's list isn't pinned on a phone. */
const isPinned = (row: HTMLElement): boolean => getComputedStyle(row).position === "sticky"

/** The last part that has come up far enough. Of two beside each other, the first. */
function readingOf(parts: string[], under: number): string | null {
	const line = under + (window.innerHeight - under) * READ_AT
	let reading: { id: string; top: number } | null = null
	for (const id of parts) {
		const top = document.getElementById(id)?.getBoundingClientRect().top
		if (top !== undefined && top <= line && (!reading || top > reading.top + BESIDE)) reading = { id, top }
	}
	return reading?.id ?? null
}

/**
 * Which part of a long page is being read, for the pinned row of words that
 * jumps between them: its word wears `aria-current`, and the line under it
 * slides along (motion/marks.ts) unless Animations are on None.
 *
 * A part that was pressed is the one being read from the press on, while the
 * page is still on its way there, and until it has left the window: the last
 * parts of a page never come up to the row, and of two beside each other
 * scrolling only ever finds the first.
 *
 * Null until the page is running (the pages are prerendered, and nothing waits
 * for it), and while the row isn't pinned, where nobody could see it.
 */
export function useReading(row: RefObject<HTMLElement | null>, parts: string[]): { reading: string | null; press: (part: string) => void } {
	const marks = useMotionCode(loadMarks)
	const [reading, setReading] = useState<string | null>(null)
	const shown = useRef<string | null>(null)
	const pressed = useRef<{ part: string; isThere: boolean } | null>(null)

	const show = (part: string | null) => {
		if (part === shown.current) return
		shown.current = part
		// Measured now, while the page's layout is still good.
		if (part && row.current) marks?.noticeRow(row.current)
		setReading(part)
	}
	const look = useRef(() => {})
	useEffect(() => {
		look.current = () => {
			const bar = row.current
			if (!bar) return
			if (!isPinned(bar)) return show(null)
			// Beside the page (the FAQ's list) it covers nothing: the window is read from the top.
			const box = bar.getBoundingClientRect()
			const under = box.width > window.innerWidth / 2 ? box.bottom : 0
			const held = pressed.current
			if (held) {
				const part = document.getElementById(held.part)?.getBoundingClientRect()
				const isInView = part !== undefined && part.bottom > under && part.top < window.innerHeight
				held.isThere ||= isInView
				if (isInView || !held.isThere) return
				pressed.current = null
			}
			show(readingOf(parts, under))
		}
	})

	const list = parts.join(" ")
	useEffect(() => {
		pressed.current = null
		const moved = () => look.current()
		// Pressed, and then scrolled by hand before the page got there.
		const taken = () => {
			if (pressed.current && !pressed.current.isThere) pressed.current = null
		}
		moved()
		const over = new AbortController()
		const quietly = { capture: true, passive: true, signal: over.signal }
		// The page scrolls in the window on a phone and in the shell on a computer: `capture` hears both.
		document.addEventListener("scroll", moved, quietly)
		for (const type of ["wheel", "touchmove"]) document.addEventListener(type, taken, quietly)
		window.addEventListener("resize", moved, { signal: over.signal })
		return () => over.abort()
	}, [list])

	return {
		reading,
		press: (part) => {
			const heading = document.getElementById(part)?.querySelector<HTMLElement>("h2, h3")
			if (heading) markLanding(heading)
			if (!row.current || !isPinned(row.current)) return
			pressed.current = { part, isThere: false }
			show(part)
		},
	}
}
