import { useEffect, useEffectEvent } from "react"

/** Keys that mean something else: moving the focus, closing the window, or a shortcut. */
const NOT_A_SKIP = new Set(["Tab", "Escape", "Shift", "Control", "Alt", "Meta", "CapsLock"])

/** A press on one of these does its own thing, and the thing decides what happens to the show. */
const isControl = (target: EventTarget | null) => target instanceof Element && target.closest("button, a, input, label") !== null

/**
 * The clock of a show that is playing. The movement itself is all CSS delays
 * (simShow.css) and the canvas's own loop, so nothing here runs while it plays
 * but one timer, and `end` puts everything in its final place whenever it is
 * called. That is what makes skipping free. It is called when the time is up, by
 * a click or a key anywhere, and by the tab being hidden, so a show never runs
 * on where nobody sees it.
 *
 * `end` is told whether it was cut short.
 *
 * `ms` null means nothing is playing. `turn` tells one show from the next.
 */
export function useShow(ms: number | null, turn: number, end: (skipped: boolean) => void): void {
	const finish = useEffectEvent(end)
	useEffect(() => {
		if (ms === null) return
		const timer = setTimeout(() => finish(false), ms)
		const onClick = (click: MouseEvent) => {
			if (!isControl(click.target)) finish(true)
		}
		const onKey = (key: KeyboardEvent) => {
			if (NOT_A_SKIP.has(key.key) || key.ctrlKey || key.metaKey || key.altKey) return
			// Enter and Space on a button are that button's press.
			if ((key.key === "Enter" || key.key === " ") && isControl(key.target)) return
			if (key.key === " ") key.preventDefault()
			finish(true)
		}
		const onHidden = () => {
			if (document.hidden) finish(true)
		}
		document.addEventListener("click", onClick)
		document.addEventListener("keydown", onKey)
		document.addEventListener("visibilitychange", onHidden)
		return () => {
			clearTimeout(timer)
			document.removeEventListener("click", onClick)
			document.removeEventListener("keydown", onKey)
			document.removeEventListener("visibilitychange", onHidden)
		}
	}, [ms, turn])
}
