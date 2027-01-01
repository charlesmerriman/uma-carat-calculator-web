import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../motion/play"

const loadSheet = () => import("../motion/planner/sheet")

/** Ask for the sheet's animations before one opens: it rises in the frame that answers the tap, or not at all. */
export const useSheetMotion = () => useMotionCode(loadSheet)

/** This far down before it is a pull: less is a tap on what is in the head. */
const IS_PULL = 8
/** Let go past this part of its height, or quicker than this (pixels a millisecond), and it closes. */
const FAR = 0.3
const QUICK = 0.5
/** How far back the speed of the finger is read, in ms. */
const LATELY = 80

/**
 * A sheet pulled down by its head closes. The sheet follows the finger and closes with
 * Animations on None too, where it only doesn't travel by itself: that much is a control,
 * so it is here and not with the animations.
 *
 * The pull is written straight to the sheet and the dimming behind it: a render for every move
 * would draw the list again, and so would a variable on anything around it.
 */
export function useSheetPull({ dimRef, sheetRef, headRef, onClose }: {
	dimRef: RefObject<HTMLElement | null>
	sheetRef: RefObject<HTMLElement | null>
	headRef: RefObject<HTMLElement | null>
	onClose: () => void
}): void {
	const motion = useSheetMotion()
	const latest = useRef({ motion, onClose })
	useEffect(() => {
		latest.current = { motion, onClose }
	})

	useLayoutEffect(() => {
		if (dimRef.current && sheetRef.current) return motion?.rise(dimRef.current, sheetRef.current)
		// As it opens: code that arrives later would drop an open sheet to raise it.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	useEffect(() => {
		const [dim, sheet, head] = [dimRef.current, sheetRef.current, headRef.current]
		if (!dim || !sheet || !head) return
		let isGone = false
		let endedAt = -Infinity
		/** How tall the sheet is, read as a pull begins: read in every move it would lay the list out again. */
		let tall = 1
		/** One finger on the head: where it went down, and how far down the sheet was. */
		let pull: { id: number; y: number; from: number; isPulling: boolean; lately: Array<{ y: number; at: number }> } | null = null

		const put = (down: number) => {
			sheet.style.transform = down > 0 ? `translateY(${down}px)` : ""
			dim.style.opacity = down > 0 ? String(1 - down / tall) : ""
		}
		const downTo = (event: PointerEvent) => (pull ? Math.max(0, pull.from + event.clientY - pull.y) : 0)

		const onDown = (event: PointerEvent) => {
			if (!event.isPrimary || event.button !== 0) return
			// A mouse there marks what is typed.
			if (event.pointerType === "mouse" && event.target instanceof HTMLInputElement) return
			pull = { id: event.pointerId, y: event.clientY, from: 0, isPulling: false, lately: [] }
		}
		const onMove = (event: PointerEvent) => {
			if (pull?.id !== event.pointerId) return
			if (!pull.isPulling) {
				if (event.clientY - pull.y < IS_PULL) return
				// Caught on its way up or back: it is taken from where it is.
				pull.from = new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42
				pull.y = event.clientY
				pull.isPulling = true
				tall = sheet.offsetHeight || 1
				for (const animation of [...sheet.getAnimations(), ...dim.getAnimations()]) animation.cancel()
				// From here every move is the sheet's, wherever the finger goes.
				head.setPointerCapture(event.pointerId)
			}
			pull.lately = [...pull.lately.filter(({ at }) => event.timeStamp - at < LATELY), { y: event.clientY, at: event.timeStamp }]
			put(downTo(event))
		}
		const onUp = (event: PointerEvent) => {
			if (pull?.id !== event.pointerId) return
			const { isPulling, lately } = pull
			const down = downTo(event)
			pull = null
			if (!isPulling) return
			endedAt = event.timeStamp
			const [first] = lately
			const speed = first && event.timeStamp > first.at ? (event.clientY - first.y) / (event.timeStamp - first.at) : 0
			const closes = event.type === "pointerup" && (down > tall * FAR || (speed > QUICK && down > IS_PULL))
			const { motion: code, onClose: close } = latest.current
			if (!closes) {
				put(0)
				code?.goBack(dim, sheet, down)
			} else if (!code) close()
			// Closed some other way meanwhile: another sheet may be open by then, which isn't this one's to close.
			else void code.leave(dim, sheet, down, speed).then(() => { if (!isGone) close() })
		}
		// The press that ends a pull is no tap on the button it began on.
		const onClick = (event: MouseEvent) => {
			if (event.timeStamp - endedAt > 50) return
			event.preventDefault()
			event.stopPropagation()
		}
		head.addEventListener("pointerdown", onDown)
		head.addEventListener("pointermove", onMove)
		head.addEventListener("pointerup", onUp)
		head.addEventListener("pointercancel", onUp)
		head.addEventListener("click", onClick, true)
		return () => {
			isGone = true
			head.removeEventListener("pointerdown", onDown)
			head.removeEventListener("pointermove", onMove)
			head.removeEventListener("pointerup", onUp)
			head.removeEventListener("pointercancel", onUp)
			head.removeEventListener("click", onClick, true)
		}
	}, [dimRef, sheetRef, headRef])
}
