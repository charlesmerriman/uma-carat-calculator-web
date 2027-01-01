import { LIMIT_BREAK_OVERLAYS } from "../../assets/card-overlays/limitBreaks"
import { afterAnswer, canPlay } from "../play"
import { MARK_LANDS, MARK_MS, passOfLight } from "./mark"
import "./marksLand.css"

/**
 * A LIMIT BREAK OR A STAR SET BY HAND (useMarksLand.ts): the ones that were
 * added land on the picture one by one, left to right, and the last there is
 * takes a pass of light. One taken away is simply gone.
 *
 * React has drawn the new marks already. What lies over them is the marks as
 * they were, and the new ones on top of those as each one's turn comes.
 *
 * A card's four diamonds are one picture, so a new one is the full picture seen
 * through a diamond-shaped window. The pictures are made and fetched once, before
 * the first press: one made at the press would be empty in the frame that answers it.
 */

const APART_MS = 90
/** The light sets off as the last one lands. */
const LIGHT_AFTER_MS = 80

/** The middle of each diamond and half its size, in percent of the card: the overlays are drawn 762 by 1000. */
const DIAMONDS = [0, 1, 2, 3].map((place) => ({ x: ((78.5 + 87 * place) / 762) * 100, y: 90.85 }))
const HALF = { x: (46 / 762) * 100, y: 5.9 }

const overlay = (src: string): HTMLImageElement => {
	const picture = document.createElement("img")
	picture.className = "card-frame__layer"
	picture.decoding = "sync"
	picture.src = src
	return picture
}

interface Marks {
	/** React's own, out of sight until the new ones are on. */
	real: HTMLElement
	/** The marks as they were. */
	was: HTMLElement
	/** Puts one that was added over them, to land. */
	add: (place: number) => HTMLElement
}

export function createMarks(list: HTMLElement) {
	const before = LIMIT_BREAK_OVERLAYS.map(overlay)
	const lit = DIAMONDS.map(({ x, y }) => {
		const picture = overlay(LIMIT_BREAK_OVERLAYS[DIAMONDS.length])
		picture.style.clipPath = `polygon(${x}% ${y - HALF.y}%, ${x + HALF.x}% ${y}%, ${x}% ${y + HALF.y}%, ${x - HALF.x}% ${y}%)`
		picture.style.transformOrigin = `${x}% ${y}%`
		return picture
	})
	let callOff = () => {}

	const diamondsOf = (frame: Element, from: number): Marks => ({
		real: frame.lastElementChild as HTMLElement,
		was: before[from],
		add: (place) => {
			frame.append(lit[place])
			return lit[place]
		},
	})

	const starsOf = (badge: HTMLElement, from: number): Marks => {
		const was = badge.cloneNode(true) as HTMLElement
		const stars = [...was.children]
		for (const star of stars.slice(from)) star.className = "art-off mark-star"
		return {
			real: badge,
			was,
			add: (place) => {
				const star = document.createElement("i")
				star.className = "art-on"
				star.textContent = stars[place].textContent
				stars[place].append(star)
				return star
			},
		}
	}

	const play = (id: number, from: number, to: number) => {
		callOff()
		const tile = list.querySelector<HTMLElement>(`[data-tile="${id}"]`)
		// Still turning from grey to colour: her marks come with that.
		if (!tile || tile.dataset.fresh !== undefined || to <= from || !canPlay()) return
		const frame = tile.querySelector(".card-frame")
		const badge = tile.querySelector<HTMLElement>(":scope > .art-badge")
		const marks = frame ? diamondsOf(frame, from) : badge ? starsOf(badge, from) : null
		if (!marks) return
		const { real, was } = marks
		real.dataset.landing = ""
		real.after(was)
		const drawn = [was]
		const animations: Animation[] = []
		const dontStart = afterAnswer(() => {
			for (let place = from; place < to; place++) {
				const mark = marks.add(place)
				drawn.push(mark)
				animations.push(mark.animate(MARK_LANDS, { duration: MARK_MS, delay: (place - from) * APART_MS, easing: "ease-out", fill: "backwards" }))
			}
			if (to === (frame ? DIAMONDS.length : was.children.length)) {
				const light = passOfLight((to - from) * APART_MS + LIGHT_AFTER_MS)
				tile.append(light.box)
				drawn.push(light.box)
				animations.push(light.play())
			}
			Promise.all(animations.map(({ finished }) => finished)).then(end, () => {})
		})
		const end = () => {
			dontStart()
			for (const animation of animations) animation.cancel()
			for (const element of drawn) element.remove()
			delete real.dataset.landing
		}
		callOff = end
	}

	return { play, stop: () => callOff() }
}
