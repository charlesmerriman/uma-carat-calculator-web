import { copyOf } from "../copy"
import { onceASession } from "../onceASession"
import { EASE_OUT, afterAnswer, canPlay, inWindow } from "../play"
import "./heroRise.css"

/**
 * SHE POPS UP INTO HER FRAME. On an uma's page, opened from inside the site: her
 * colours sweep in along their slant, she rises from the bottom of her frame until
 * her ears are out over the top, and her stars land one by one. Pressed, she ducks
 * and comes back up.
 *
 * What moves is a copy of her frame laid over the real one, because each layer of
 * her picture needs a window to move behind (heroRise.css). The real one is held
 * back meanwhile by an animation, so nothing can leave her hidden.
 */

const SWEEP_MS = 460
const RISE_AFTER_MS = 260
const RISE_MS = 560
const PERK_MS = 260
/** Both from the moment she sets off. */
const PERK_AFTER_MS = 520
const STARS_AFTER_MS = 500
const STAR_STEP_MS = 90
const STAR_MS = 280
const DUCK_MS = 170
const DOWN_MS = 190
const UP = "cubic-bezier(0.16, 0.9, 0.25, 1)"
/** The ears' layer is taller than the body's, so one distance is a smaller share of it. */
const EARS_TALLER = 1.16667

let stop = () => {}

/** An overlay of the hero's, exactly over one of its own pieces. It scrolls with it. */
function layOver(hero: HTMLElement, piece: HTMLElement, copy: HTMLElement): HTMLElement {
	const [frame, box] = [hero.getBoundingClientRect(), piece.getBoundingClientRect()]
	Object.assign(copy.style, {
		position: "absolute", margin: "0", pointerEvents: "none",
		left: `${box.left - frame.left}px`, top: `${box.top - frame.top}px`, width: `${box.width}px`, height: `${box.height}px`,
	})
	copy.setAttribute("aria-hidden", "true")
	return copy
}

/** Her frame with nobody in it yet, and what puts her there. */
function emptyFrame(hero: HTMLElement, frame: HTMLElement) {
	const { copy, ready } = copyOf(frame)
	const layers = [...copy.querySelectorAll("img")].map((inside, index) => {
		inside.className = ""
		const pane = document.createElement("span")
		pane.className = `uma-peek uma-peek--${index === 0 ? "body" : "ears"}`
		pane.append(inside)
		return { pane, inside, tall: index === 0 ? 1 : EARS_TALLER }
	})
	layOver(hero, frame, copy)
	return { copy, layers, enter: () => copy.append(...layers.map(({ pane }) => pane)), ready }
}

type Layers = ReturnType<typeof emptyFrame>["layers"]

/** Up from `share` of her own height below, then the ears alone perk up a little and settle. */
function comeUp(layers: Layers, path: (down: string) => Keyframe[], share: number, timing: KeyframeAnimationOptions, landsAt: number): Animation[] {
	return layers.flatMap(({ inside, tall }) => [
		inside.animate(path(`translateY(${(share / tall).toFixed(3)}%)`), { fill: "backwards", ...timing }),
		...(tall === 1 ? [] : [inside.animate([{ transform: "none" }, { transform: "scaleY(1.14)" }, { transform: "none" }], { duration: PERK_MS, delay: landsAt, easing: "ease-in-out" })]),
	])
}

const hold = (piece: Element) => piece.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 0, fill: "forwards" })

/** No frame when nobody is in it: not every uma has a picture, and then there is nothing to play. */
const partsOf = (hero: HTMLElement) => ({
	frame: hero.querySelector(":scope > .enc-hero__artbox > .uma-frame > img")?.parentElement ?? null,
	stars: hero.querySelector<HTMLElement>(".enc-hero__tags > .enc-stars"),
	field: hero.querySelector<HTMLElement>(":scope > .enc-hero__field"),
})

/** All of it over: the real ones show again, and the copies go once those are drawn under them. */
function settle(copy: HTMLElement, playing: Animation[], clear: () => void): void {
	void Promise.all(playing.map((one) => one.finished)).then(() => {
		// Hers and the copy's together would be twice as dark.
		Object.assign(copy.style, { boxShadow: "none", filter: "none" })
		for (const one of playing) one.cancel()
		afterAnswer(clear)
	}, () => {})
}

/**
 * Once a session for each uma. `page` names her. The frame that answers the press
 * only holds her back; everything else is measured and made after it.
 */
export function riseOnce(hero: HTMLElement, page: string): void {
	const { frame, stars, field } = partsOf(hero)
	if (!frame || !canPlay() || !onceASession(`uma-rose:${page}`)) return
	stop()
	const began = performance.now()
	// Her pictures and not her frame: that is there from the first frame, empty.
	const held = [...frame.querySelectorAll("img"), stars, field].filter((piece) => piece !== null).map(hold)
	const callOff = afterAnswer(() => {
		if (inWindow(frame.getBoundingClientRect())) rise(hero, frame, stars, field, began)
		else stop()
		for (const one of held) one.cancel()
	})
	const clear = () => {
		if (stop === clear) stop = () => {}
		callOff()
		for (const one of held) one.cancel()
	}
	stop = clear
}

function rise(hero: HTMLElement, frame: HTMLElement, stars: HTMLElement | null, field: HTMLElement | null, began: number): void {
	const { copy, layers, enter, ready } = emptyFrame(hero, frame)
	const row = stars && layOver(hero, stars, stars.cloneNode(false) as HTMLElement)
	const each = [...(stars?.textContent ?? "")].map((star) => Object.assign(document.createElement("i"), { textContent: star }))
	row?.classList.add("uma-peek__stars")
	row?.append(...each)

	const playing: Animation[] = [frame, ...(stars ? [stars] : [])].map(hold)
	const clear = () => {
		if (stop === clear) stop = () => {}
		for (const one of playing) one.cancel()
		copy.remove()
		row?.remove()
	}
	stop = clear
	hero.append(copy, ...(row ? [row] : []))

	const sweep = [{ transform: "translateX(-104%)" }, { transform: "none" }]
	const across = (delay: number): KeyframeAnimationOptions => ({ duration: SWEEP_MS, delay, easing: EASE_OUT, fill: "backwards" })
	if (field) {
		playing.push(field.animate(sweep, { pseudoElement: "::before", ...across(0) }))
		field.querySelectorAll("i").forEach((stripe, index) => playing.push(stripe.animate(sweep, across(70 * (index + 1)))))
	}
	const up = () => {
		// How long until she comes up: at once if her picture kept her.
		const first = Math.max(0, RISE_AFTER_MS - (performance.now() - began))
		enter()
		for (const star of each) star.style.visibility = ""
		playing.push(...comeUp(layers, (down) => [{ transform: down }, { transform: "none" }], 88, { duration: RISE_MS, delay: first, easing: UP }, first + PERK_AFTER_MS))
		each.forEach((star, index) => playing.push(star.animate(
			[{ transform: "scale(0)" }, { transform: "scale(1.5)", offset: 0.6 }, { transform: "scale(1)" }],
			{ duration: STAR_MS, delay: first + STARS_AFTER_MS + index * STAR_STEP_MS, easing: "ease-out", fill: "backwards" }
		)))
		settle(copy, playing, clear)
	}
	for (const star of each) star.style.visibility = "hidden"
	// Her picture may still be on its way. If it takes too long she is simply there.
	void ready?.then((isReady) => {
		if (stop !== clear) return
		if (isReady) up()
		else clear()
	})
}

/** A press on her: down, and back up. Returns how to leave her alone. */
export function duckOnPress(hero: HTMLElement): () => void {
	const { frame } = partsOf(hero)
	if (!frame) return () => {}
	const pressed = () => {
		if (!canPlay()) return
		stop()
		const { copy, layers, enter, ready } = emptyFrame(hero, frame)
		const playing: Animation[] = []
		const clear = () => {
			if (stop === clear) stop = () => {}
			for (const one of playing) one.cancel()
			copy.remove()
		}
		stop = clear
		void ready?.then((isReady) => {
			if (stop !== clear || !isReady) return
			enter()
			hero.append(copy)
			playing.push(hold(frame))
			const whole = DOWN_MS + RISE_MS
			playing.push(...comeUp(layers, (down) => [
				{ transform: "none", easing: "cubic-bezier(0.5, 0, 0.8, 0.4)" },
				{ transform: down, offset: DUCK_MS / whole },
				{ transform: down, offset: DOWN_MS / whole, easing: UP },
				{ transform: "none" },
			], 72, { duration: whole }, DOWN_MS + PERK_AFTER_MS))
			settle(copy, playing, clear)
		})
	}
	frame.addEventListener("click", pressed)
	frame.style.cursor = "pointer"
	return () => {
		frame.removeEventListener("click", pressed)
		frame.style.cursor = ""
		stop()
	}
}
