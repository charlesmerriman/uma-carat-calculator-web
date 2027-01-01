import { isPainted, type Part, type Uncover } from "../fold"

/**
 * A foldout on Max (fold.ts): the body is uncovered from under its head, and the
 * painted boxes it sits in (a card, a menu) grow with it. What is below slides the
 * same on Normal. All of this is `clip-path`, drawn again by the page in every
 * frame: on a computer six times slower 64 to 88% of the frames came in time,
 * where Normal asks for 85.
 */

/** How far past its own box a picture, a focus ring or a card's shadow may reach. */
const AROUND = 40

const clipBottom = (element: HTMLElement, clip: (open: number) => string): Part => ({
	element,
	frame: (open) => ({ clipPath: clip(open) }),
	hold: (open) => { element.style.clipPath = clip(open) },
	letGo: () => { element.style.clipPath = "" },
})

const pixels = (value: string) => Number.parseFloat(value) || 0

export const uncover: Uncover = (body, height, around) => {
	const parts = [clipBottom(body, (isOpen) => `inset(-${AROUND}px -${AROUND}px ${height * (1 - isOpen)}px -${AROUND}px)`)]
	const feet: HTMLElement[] = []
	for (const { box, open, shut } of around) {
		if (shut.bottom > window.innerHeight) continue
		if (!isPainted(box)) continue
		const style = getComputedStyle(box)
		const grows = open.height - shut.height
		const corner = Math.min(pixels(style.borderBottomLeftRadius), open.width / 2)
		parts.push(clipBottom(box, cardOf(open, grows, corner)))
		if (pixels(style.borderBottomWidth) === 0) continue
		const foot = footOf(box, open, style, corner)
		feet.push(foot)
		parts.push({
			element: foot,
			frame: (isOpen) => ({ transform: `translateY(${-grows * (1 - isOpen)}px)` }),
			hold: (isOpen) => { foot.style.transform = `translateY(${-grows * (1 - isOpen)}px)` },
			letGo: () => { foot.style.transform = "" },
		})
	}
	return { parts, feet }
}

/** A box down to where it is open: its shadow beside it, and its own round corners at the bottom. */
const cardOf = ({ width, height }: DOMRect, grows: number, corner: number) => (isOpen: number) => {
	const bottom = height - grows * (1 - isOpen)
	const [left, right, straight] = [-AROUND, width + AROUND, bottom - corner]
	return `path("M ${left} ${left} H ${right} V ${straight} H ${width} A ${corner} ${corner} 0 0 1 ${width - corner} ${bottom} H ${corner} A ${corner} ${corner} 0 0 1 0 ${straight} H ${left} Z")`
}

/** The box's lower edge, for while its own is out of sight. Outside the page's own elements: one more child would restyle its neighbours. */
function footOf(box: HTMLElement, { left, bottom, width }: DOMRect, style: CSSStyleDeclaration, corner: number): HTMLElement {
	const foot = document.createElement("i")
	foot.setAttribute("aria-hidden", "true")
	const tall = Math.max(corner, pixels(style.borderBottomWidth))
	Object.assign(foot.style, {
		position: "fixed", left: `${left}px`, top: `${bottom - tall}px`, width: `${width}px`, height: `${tall}px`, boxSizing: "border-box", pointerEvents: "none",
		borderStyle: "solid", borderColor: style.borderBottomColor, borderWidth: `0 ${style.borderRightWidth} ${style.borderBottomWidth} ${style.borderLeftWidth}`,
		borderRadius: `0 0 ${corner}px ${corner}px`,
	})
	// A window's own layer is over everything else on the page.
	const layer = box.closest("dialog") ?? document.body
	layer.append(foot)
	return foot
}
