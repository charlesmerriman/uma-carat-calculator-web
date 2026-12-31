/**
 * When the Collection's tiles turn to colour (motion/library/colourIn.ts): one
 * pressed by hand and the ones an import brings, on screen, once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createColouring } from "../motion/library/colourIn"

let runs: Array<{ element: Element; keyframes: Keyframe[]; timing: KeyframeAnimationOptions | number; end: () => void }> = []
let list: HTMLElement
let pristine: string
/** Tiles under this place are off screen. */
let fold: number

const row = (source: string) => ({ source })
const OWNED = new Map([[1, row("import")]])
const tile = (id: number) => list.querySelector<HTMLElement>(`[data-tile="${id}"]`)!
/** Long enough for whatever was going to open to have opened: only for when nothing should. */
const answered = () => new Promise((resolve) => setTimeout(resolve, 150))
const circles = () => runs.filter(({ keyframes }) => "clipPath" in keyframes[0])
const opened = () => circles().map(({ element }) => Number(element.closest<HTMLElement>("[data-tile]")!.dataset.tile))
/** The copies are made once the press is answered, and opened in a frame after. */
const opens = (...ids: number[]) => vi.waitFor(() => expect(opened()).toEqual(ids))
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
		await opens(2)
		expect(circles()[0].keyframes[0].clipPath).toBe("circle(0% at 25% 25%)")
		// A copy opens over the tile, which is grey until it is covered.
		expect(tile(2).firstElementChild!.nextElementSibling).toBe(circles()[0].element)
		expect(tile(2).dataset.fresh).toBe("opens")
		runs.find(({ timing }) => timing === 400)!.end()
		await vi.waitFor(() => expect(tile(2).dataset.fresh).toBe("shows"))
		runs.forEach(({ end }) => end())
		await new Promise((resolve) => setTimeout(resolve))
		expect(list.innerHTML).toBe(pristine)
	})

	it("comes from the corner for a key press", async () => {
		const colouring = start()
		press(2, 0, 0, 0)
		colouring.follow(new Map([...OWNED, [2, row("manual")]]), false)
		await opens(2)
		expect(circles()[0].keyframes[0].clipPath).toBe("circle(0% at 80% 88%)")
	})

	it("runs down an import's new cards, on screen only and once", async () => {
		const colouring = start()
		fold = 3
		const all = new Map([1, 2, 3, 4].map((id) => [id, row("import")]))
		colouring.follow(all, true)
		await opens(2)
		// The next one's turn, and nothing for the one below the window.
		await opens(2, 3)
		expect(tile(4)).not.toHaveAttribute("data-fresh")
		// The panel closes and the fourth comes up into the window.
		fold = 100
		colouring.follow(all, false)
		await opens(2, 3, 4)
		colouring.follow(new Map(all), false)
		await answered()
		expect(opened()).toHaveLength(3)
	})

	it("gives an import's cards below the window their colour a few at a time, with no show", async () => {
		const many = Array.from({ length: 60 }, (_, place) => 101 + place)
		list.insertAdjacentHTML("beforeend", many.map((id) => `<li><button data-tile="${id}"><span class="card-frame"></span></button></li>`).join(""))
		const colouring = start()
		const grey = () => list.querySelectorAll('[data-fresh="waits"]').length
		colouring.follow(new Map([1, ...many].map((id) => [id, row("import")])), true)
		const left = [grey()]
		while (left.at(-1)! > 0) {
			await new Promise(requestAnimationFrame)
			left.push(grey())
		}
		expect(left[0]).toBe(60)
		for (const [place, now] of left.slice(1).entries()) expect(left[place] - now).toBeLessThanOrEqual(16)
		await vi.waitFor(() => expect(list.querySelectorAll("[data-fresh]")).toHaveLength(0))
		expect(runs).toEqual([])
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
		await opens(3)
		colouring.stop()
		expect(list.innerHTML).toBe(pristine)
	})
})
