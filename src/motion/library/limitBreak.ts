import { EASE_OUT, afterAnswer, canPlay, inWindow } from "../play"
import { createRoller } from "../roll"
import "./limitBreak.css"

/**
 * A LIMIT BREAK IS PICKED, on a support card's page and in Compare
 * (useLimitBreak.ts), or another star level on an uma's: the white pick slides to the new button and the level's
 * knob along its track, every number that changed rolls, and an effect that
 * unlocked lands with a small bounce.
 *
 * It finds its parts by what the page draws them with: `data-figure` on the
 * numbers, `.switch-tray`, `.enc-level__track`.
 *
 * The page is measured as the press comes, while nothing on it has changed. The
 * frame that answers it only stands the old pick and the old knob over the new
 * ones; they set off in the frame after, like the roller's digits.
 */

const PICK_MS = 240
const KNOB_MS = 320
const BOUNCE_MS = 340
const BOUNCE: Keyframe[] = [{ transform: "scale(0.4)" }, { transform: "scale(1.18)", offset: 0.6 }, { transform: "none" }]

const roller = createRoller()
/** What the roller last took in of each figure. One it never did is an effect that just unlocked. */
const texts = new WeakMap<HTMLElement, string>()

/** A pick or a knob drawn again in the place of the real one, on its way or about to be. */
interface Slide {
	from: number
	to: number
	copy: HTMLElement
	/** Empty until it sets off. */
	animations: Animation[]
	setOff: () => Animation[]
}
const slides = new Map<HTMLElement, Slide>()
/** Effects that just unlocked, not to be seen before their bounce. */
const unlocked = new Set<HTMLElement>()

interface Tray { was: HTMLElement; from: number; boxes: Map<Element, DOMRect>; left: number; top: number }
interface Track { from: number; thumb: number; width: number }
/** What was on screen as the press came. */
let seen: { figures: HTMLElement[]; trays: Map<HTMLElement, Tray>; tracks: Map<HTMLElement, Track> } | null = null
let callOff: (() => void) | null = null

function stop(home: HTMLElement, slide: Slide | undefined = slides.get(home)): void {
	if (!slide || slides.get(home) !== slide) return
	slides.delete(home)
	for (const animation of slide.animations) animation.cancel()
	slide.copy.remove()
	delete home.dataset.slides
}

/** Where a copy still on its way is showing, between the two ends of its slide. */
function showing(home: HTMLElement): number | undefined {
	const slide = slides.get(home)
	if (!slide) return undefined
	const progress = slide.animations[0]?.effect?.getComputedTiming().progress ?? 0
	return slide.from + (slide.to - slide.from) * progress
}

/** Stand the copy where the real one was. */
function hold(home: HTMLElement, slide: Omit<Slide, "animations">): void {
	stop(home)
	home.append(slide.copy)
	// For good: the button under the copy would fade its white in as the copy goes.
	home.dataset.slid = ""
	home.dataset.slides = ""
	slides.set(home, { ...slide, animations: [] })
}

/** The answer is on screen. */
function setOff(): void {
	callOff = null
	const landing = [...unlocked].filter((figure) => figure.isConnected).map((figure) => ({ figure, isSeen: inWindow(figure.getBoundingClientRect()) }))
	unlocked.clear()
	for (const { figure, isSeen } of landing) {
		delete figure.dataset.unlocks
		if (isSeen) figure.animate(BOUNCE, { duration: BOUNCE_MS, easing: "ease-out" })
	}
	for (const [home, slide] of slides) {
		if (slide.animations.length > 0) continue
		slide.animations = slide.setOff()
		slide.animations[0].finished.then(() => stop(home, slide), () => {})
	}
}

function drawn(className: string, ...children: HTMLElement[]): HTMLElement {
	const element = document.createElement("span")
	element.className = className
	element.setAttribute("aria-hidden", "true")
	element.append(...children)
	return element
}
const at = (x: number) => `translateX(${x}px)`
const across = (part: HTMLElement, from: number, to: number, duration: number) =>
	part.animate([{ transform: at(from) }, { transform: at(to) }], { duration, easing: EASE_OUT, fill: "forwards" })

const figuresOf = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>("[data-figure]")]
const buttonOf = (tray: HTMLElement) => tray.querySelector<HTMLElement>(':scope > :is([aria-pressed="true"], [aria-checked="true"])')
const levelOf = (track: HTMLElement) => Number(track.style.getPropertyValue("--p"))

/** What the figure says, without the roller's own digits over it. */
const textOf = (figure: HTMLElement) => figure.firstChild?.nodeValue ?? ""

/** As a limit break is picked: what the page says before it changes. */
export function noticeLimitBreak(page: HTMLElement): void {
	const figures = figuresOf(page)
	for (const figure of figures) {
		// Not the ones that say what they said: one still rolling goes on from where it is.
		if (texts.get(figure) === textOf(figure)) continue
		roller.learn([figure])
		texts.set(figure, textOf(figure))
	}
	const trays = [...page.querySelectorAll<HTMLElement>(".switch-tray")].flatMap((tray) => {
		const [was, home] = [buttonOf(tray), tray.getBoundingClientRect()]
		// Compare draws a phone's menu and a desktop's switch, one of them hidden.
		if (!was || !inWindow(home)) return []
		const [left, top] = [home.left + tray.clientLeft, home.top + tray.clientTop]
		const boxes = new Map([...tray.children].map((button) => [button, button.getBoundingClientRect()] as const))
		return [[tray, { was, from: showing(tray) ?? was.getBoundingClientRect().left - left, boxes, left, top }] as const]
	})
	const tracks = [...page.querySelectorAll<HTMLElement>(".enc-level__track")].flatMap((track) => {
		const input = track.querySelector("input")
		if (!input || !inWindow(track.getBoundingClientRect())) return []
		return [[track, { from: showing(track) ?? levelOf(track), thumb: input.offsetHeight, width: track.clientWidth }] as const]
	})
	seen = { figures: figures.filter((figure) => inWindow(figure.getBoundingClientRect())), trays: new Map(trays), tracks: new Map(tracks) }
}

/** Whatever is on its way is there at once. */
export function landLimitBreak(page: HTMLElement): void {
	const figures = figuresOf(page)
	roller.forget(figures)
	for (const figure of figures) {
		texts.delete(figure)
		unlocked.delete(figure)
		delete figure.dataset.unlocks
	}
	for (const home of [...slides.keys()]) if (page.contains(home)) stop(home)
}

/** In a layout effect, once another limit break is drawn. It measures nothing. */
export function playLimitBreak(page: HTMLElement, unlocks = true): void {
	const before = seen
	seen = null
	if (!before || !canPlay()) return

	const figures = figuresOf(page)
	const there = new Set(before.figures)
	roller.play([{ figures: figures.filter((figure) => there.has(figure)), delay: 0 }])
	for (const figure of figures) {
		if (unlocks && !texts.has(figure)) {
			unlocked.add(figure)
			figure.dataset.unlocks = ""
		}
		if (!there.has(figure)) roller.learn([figure])
		texts.set(figure, textOf(figure))
	}

	for (const [tray, { was, from, boxes, left, top }] of before.trays) {
		const is = buttonOf(tray)
		// A level between two limit breaks has no button.
		if (!is) stop(tray)
		const box = is && boxes.get(is)
		if (!box || is === was) continue
		const to = box.left - left
		const copy = drawn("switch-pick")
		Object.assign(copy.style, { left: "0", top: `${box.top - top}px`, width: `${box.width}px`, height: `${box.height}px`, transform: at(from) })
		hold(tray, { from, to, copy, setOff: () => [across(copy, from, to, PICK_MS)] })
	}
	for (const [track, { from, thumb, width }] of before.tracks) {
		const to = levelOf(track)
		if (to === from) continue
		const [knob, fill] = [drawn("level-slide__knob"), drawn("level-slide__fill")]
		const knobAt = (level: number) => level * (width - thumb)
		const fillAt = (level: number) => knobAt(level) + thumb / 2 - width
		knob.style.transform = at(knobAt(from))
		fill.style.transform = at(fillAt(from))
		hold(track, {
			from, to, copy: drawn("level-slide", drawn("level-slide__bar", fill), knob),
			setOff: () => [across(knob, knobAt(from), knobAt(to), KNOB_MS), across(fill, fillAt(from), fillAt(to), KNOB_MS)],
		})
	}
	callOff ??= afterAnswer(setOff)
}
