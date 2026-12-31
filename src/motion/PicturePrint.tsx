import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from "react"
import { EASE_OUT, afterAnswer, canPlay } from "./play"
import "./picturePrint.css"

/**
 * THE SHARE PICTURE IS PRINTED, in SharePictureButton's panel, on Full alone.
 *
 * Blank paper comes out of a slot as the panel opens, and rests there while the
 * picture is being made: that is a second of hard work for the page, and nothing
 * new may move beside it. Once it is made, the paper runs all the way out and the
 * plan comes up in it. Nothing waits for any of it: Copy and Download switch on
 * when the picture exists, whatever the paper is doing.
 *
 * What it shows is a small copy, made off the page's thread from the finished
 * file. The file itself is never touched.
 */

const FEED_MS = 300
const PRINT_MS = 620

/** The tallest it gets, and less than this is not worth looking at. */
const MOST_PX = 314
const LEAST_PX = 96
/** What the panel keeps clear of the button and of the window's edge (SharePictureButton's GAP and EDGE). */
const KEPT_CLEAR_PX = 14

export interface PicturePrintHandle {
	/**
	 * Take the room there is, before the panel is placed: `picture` says how tall
	 * the paper is, the button how much of the window is left. Once an opening, so
	 * the buttons under it never move away from a finger.
	 */
	fit: (button: HTMLElement, picture: Element | null | undefined) => void
	/** The picture was copied: it dips towards the button that took it. */
	dip: () => void
}

export function PicturePrint({ blob, busy, ref }: {
	blob: Blob | null
	/** The line that says the picture is being made. In here, the panel is as tall while it
	 *  is made as after: a panel that opens upwards would drop as the line under it goes. */
	busy: ReactNode
	ref: Ref<PicturePrintHandle>
}) {
	const slotRef = useRef<HTMLDivElement>(null)
	const paperRef = useRef<HTMLDivElement>(null)
	const canvasRef = useRef<HTMLCanvasElement>(null)
	const sheenRef = useRef<HTMLDivElement>(null)
	const fitted = useRef(false)
	const feed = useRef<Animation | null>(null)
	const printing = useRef<Animation[]>([])

	useImperativeHandle(ref, () => ({
		fit(button, picture) {
			const slot = slotRef.current
			const paper = paperRef.current
			const panel = slot?.closest<HTMLElement>(".popup")
			if (fitted.current || !slot || !paper || !panel) return
			const rest = panel.offsetHeight - slot.offsetHeight
			const { top, bottom } = button.getBoundingClientRect()
			const room = Math.max(top, window.innerHeight - bottom) - KEPT_CLEAR_PX - rest
			const { offsetWidth: width = 0, offsetHeight: height = 0 } = picture instanceof HTMLElement ? picture : {}
			const whole = width > 0 ? Math.round((paper.clientWidth * height) / width) : MOST_PX
			const shown = Math.min(whole, MOST_PX, Math.floor(room))
			slot.hidden = shown < Math.min(LEAST_PX, whole)
			slot.style.height = `${shown}px`
			// Longer than the slot shows: its bottom edge ends up out of sight.
			slot.toggleAttribute("data-cut", shown < whole)
			// Without a picture to measure yet (its data is still loading), once more when there is one.
			fitted.current = width > 0
		},
		dip() {
			if (!canPlay() || printing.current.some((one) => one.playState === "running")) return
			afterAnswer(() => {
				paperRef.current?.animate(
					[{ transform: "none" }, { transform: "translateY(10px) scale(0.96)" }, { transform: "none" }],
					{ duration: 320, easing: "ease-in-out" }
				)
			})
		},
	}), [])

	// The panel's first frame is the empty slot: a paper already moving in it is one more
	// layer to draw, and the panel shows later. Asked for in the layout effect, so that it
	// is out before the hard work starts.
	useLayoutEffect(() => {
		if (!canPlay()) return
		const callOff = afterAnswer(() => {
			if (!slotRef.current || "printed" in slotRef.current.dataset) return
			feed.current = paperRef.current?.animate(
				[{ transform: "translateY(-100%)" }, { transform: "translateY(-55%)" }],
				{ duration: FEED_MS, easing: EASE_OUT, fill: "both" }
			) ?? null
		})
		return () => {
			callOff()
			feed.current?.cancel()
		}
	}, [])

	useEffect(() => {
		const [slot, paper, canvas] = [slotRef.current, paperRef.current, canvasRef.current]
		if (!blob || !slot || !paper || !canvas || slot.hidden) return
		let wanted = true
		const print = async () => {
			// Decoded and made small away from the page's thread: the file is some two thousand pixels wide.
			const small = await createImageBitmap(blob, {
				resizeWidth: Math.round(paper.clientWidth * window.devicePixelRatio),
				resizeQuality: "high",
			})
			if (!wanted) return small.close()
			canvas.width = small.width
			canvas.height = small.height
			canvas.getContext("bitmaprenderer")?.transferFromImageBitmap(small)
			// Another picture, after an option changed: it takes the place of the one there.
			if ("printed" in slot.dataset) return
			const from = getComputedStyle(paper).transform
			slot.dataset.printed = ""
			feed.current?.cancel()
			if (!canPlay()) return
			printing.current = [
				paper.animate([{ transform: from }, { transform: "none" }], { duration: PRINT_MS, easing: EASE_OUT }),
				canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 800, delay: 200, easing: "ease-in-out", fill: "backwards" }),
				sheenRef.current?.animate([{ transform: "translateX(-110%)" }, { transform: "translateX(110%)" }], { duration: 700, delay: 750, easing: "ease-in-out" }),
			].filter((one) => one !== undefined)
		}
		// A browser that can't make the small copy has no preview. The picture is fine.
		print().catch(() => {
			slot.hidden = true
		})
		return () => {
			wanted = false
		}
	}, [blob])

	useEffect(() => () => printing.current.forEach((one) => one.cancel()), [])

	return (
		<div ref={slotRef} className="print-slot">
			<div ref={paperRef} className="print-paper">
				<canvas ref={canvasRef} role="img" aria-label="The picture you're about to share" />
				<div ref={sheenRef} className="print-sheen" />
			</div>
			{busy}
		</div>
	)
}
