/**
 * When the Collection's tiles turn to colour (motion/library/colourIn.ts): one
 * pressed by hand and the ones an import brings, on screen, once.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createColouring } from "../motion/library/colourIn"

let runs: Array<{ element: Element; keyframes: Keyframe[]; timing: KeyframeAnimationOptions; end: () => void }> = []
let list: HTMLElement
let pristine: string
/** Tiles under this place are off screen. */
let fold: number

const row = (source: string) => ({ source })
const OWNED = new Map([[1, row("import")]])
const tile = (id: number) => list.querySelector<HTMLElement>(`[data-tile="${id}"]`)!
/** The copies are made once the press is answered. */
const answered = (after = 0) => new Promise((resolve) => setTimeout(resolve, 50 + after))
const circles = () => runs.filter(({ keyframes }) => "clipPath" in keyframes[0])
const opened = () => circles().map(({ element }) => Number(element.closest<HTMLElement>("[data-tile]")!.dataset.tile))
const press = (id: number, clientX: number, clientY: number, detail = 1) =>
	tile(id).dispatchEvent(new MouseEvent("click", { bubbles: true, clientX, clientY, detail }))

beforeEach(() => {
	runs = []
	fold = 100
	Element.prototype.animate = function (keyframes, timing) {
		let end = () => {}
		const finished = new Promise<void>((resolve) => { end = resolve })
		runs.push({ element: this, keyframes: keyframes as Keyframe[], timing: timing as KeyframeAnimationOptions, end })
		return { cancel: () => {}, finished } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		return new DOMRect(0, Number((this as HTMLElement).dataset.tile) > fold ? window.innerHeight + 10 : 0, 200, 100)
	}
	list = document.createElement("ul")
	list.innerHTML = [1, 2, 3, 4, 5].map((id) => `<li><button data-tile="${id}"><span class="card-frame"><img src="card.webp"><img src="lb.svg"></span></button></li>`).join("")
		+ '<li><button data-tile="6"><span class="card-frame"></span></button></li>'
	document.body.append(list)
	pristine = list.innerHTML
})
afterEach(() => {
	list.remove()
	for (const name of ["animate", "getBoundingClientRect"]) Reflect.deleteProperty(Element.prototype, name)
})

function start() {
	const colouring = createColouring(list)
	colouring.follow(OWNED, false)
	return colouring
}

describe("the Collection's colour", () => {
	it("spreads from the finger, and leaves the tile as React drew it", async () => {
		const colouring = start()
		expect(runs).toEqual([])
		press(2, 50, 25)
		colouring.follow(new Map([...OWNED, [2, row("manual")]]), false)
		// The frame that answers has the new card in it already, kept grey, and no copy.
		expect(tile(2).dataset.fresh).toBe("waits")
		expect(tile(2).firstElementChild).toHaveClass("card-frame")
		await answered()
		expect(opened()).toEqual([2])
		expect(circles()[0].keyframes[0].clipPath).toBe("circle(0% at 25% 25%)")
		// Its old self behind it, without the diamonds it has now.
		expect(tile(2).firstElementChild).toHaveClass("colour-grey")
		expect(tile(2).firstElementChild!.children).toHaveLength(1)
		runs.forEach(({ end }) => end())
		await new Promise((resolve) => setTimeout(resolve))
		expect(list.innerHTML).toBe(pristine)
	})

	it("comes from the corner for a key press", async () => {
		const colouring = start()
		press(2, 0, 0, 0)
		colouring.follow(new Map([...OWNED, [2, row("manual")]]), false)
		await answered()
		expect(circles()[0].keyframes[0].clipPath).toBe("circle(0% at 80% 88%)")
	})

	it("runs down an import's new cards, on screen only and once", async () => {
		const colouring = start()
		fold = 3
		const all = new Map([1, 2, 3, 4].map((id) => [id, row("import")]))
		colouring.follow(all, true)
		await answered()
		expect(opened()).toEqual([2])
		// The next one's turn, and nothing for the one below the window.
		await answered(70)
		expect(opened()).toEqual([2, 3])
		expect(tile(4)).not.toHaveAttribute("data-fresh")
		// The panel closes and the fourth comes up into the window.
		fold = 100
		colouring.follow(all, false)
		await answered()
		expect(opened()).toEqual([2, 3, 4])
		colouring.follow(new Map(all), false)
		await answered()
		expect(opened()).toHaveLength(3)
	})

	it("is over at once for a card taken away again, or when the grid goes", async () => {
		const colouring = start()
		press(2, 50, 25)
		colouring.follow(new Map([...OWNED, [2, row("manual")]]), false)
		// Before its copies were made, and after.
		colouring.follow(OWNED, false)
		expect(list.innerHTML).toBe(pristine)
		await answered()
		expect(runs).toEqual([])
		press(3, 50, 25)
		colouring.follow(new Map([...OWNED, [3, row("manual")]]), false)
		await answered()
		colouring.stop()
		expect(list.innerHTML).toBe(pristine)
	})
})
