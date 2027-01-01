/**
 * A compact row of the Timeline that grows into its card (src/motion/max/rowOpens.ts):
 * the card is there at once, and what is laid over it is gone once it lands. Never
 * how it looks. The test DOM can't animate, so `animate` is a stand-in and an
 * element is where its `data-box` says.
 */
import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { beforeRowOpens } from "../motion/max/rowOpens"

let runs: Array<{ element: HTMLElement; keyframes: Keyframe[]; end: () => void }> = []
const realBox = Element.prototype.getBoundingClientRect

beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let end = () => {}
		let stop = () => {}
		const finished = new Promise<void>((resolve, reject) => { end = resolve; stop = () => reject(new Error("cancelled")) })
		finished.catch(() => {})
		runs.push({ element: this as HTMLElement, keyframes: keyframes as Keyframe[], end: () => end() })
		return { finished, cancel: () => stop(), effect: { getComputedTiming: () => ({ progress: 0 }) } } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		return new DOMRect(...((this as HTMLElement).dataset.box ?? "0,0,0,0").split(",").map(Number))
	}
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	Element.prototype.getBoundingClientRect = realBox
	document.body.replaceChildren()
})

const face = (id: number, box: string) => `<a data-hover-card="uma:${id}"><span class="uma-frame" data-box="${box}"></span></a>`
const SMALL = `<div class="tl-anchor tl-mini-anchor" data-box="0,100,800,70"><div class="tl-card tl-mini" data-box="0,100,800,70">
	${face(1, "200,110,40,40")}${face(2, "300,110,40,40")}<button data-row-toggle="" data-box="760,110,30,30"></button></div></div>`
const LARGE = `<div class="tl-anchor tl-mini-anchor" data-box="0,100,800,400"><button data-row-toggle="" data-box="760,110,30,30"></button>
	<div class="tl-card" data-box="0,100,800,300">${face(1, "400,200,100,100")}</div><div class="strip" data-box="0,400,800,100"></div></div>`

function listOf(...rows: string[]) {
	const list = document.createElement("div")
	list.innerHTML = rows.map((row, index) => `<div data-row-key="r${index}" data-box="0,${index * 100},800,90">${row}</div>`).join("")
	document.body.append(list)
	return { list, rows: [...list.children] as HTMLElement[] }
}
/** A style put back to nothing leaves an empty attribute. */
const htmlOf = (row: HTMLElement) => row.innerHTML.replaceAll(` style=""`, "")
const box = (element: Element, value: string) => { (element as HTMLElement).dataset.box = value }

describe("a compact row that opens", () => {
	it("has its card in place at once, and lays nothing but dead copies over it until they land", async () => {
		const { list, rows } = listOf("", SMALL, "")
		const play = beforeRowOpens(list, "r1")
		rows[1].innerHTML = LARGE
		box(rows[2], "0,600,800,90")
		const drawn = rows[1].innerHTML
		play()

		const anchor = rows[1].firstElementChild!
		const copies = [...anchor.querySelectorAll<HTMLElement>(":scope > [inert]")]
		// The plate, and the one face that both shapes have.
		expect(copies).toHaveLength(2)
		expect(copies.every((copy) => copy.getAttribute("aria-hidden") === "true")).toBe(true)
		expect(anchor.querySelectorAll("[data-row-toggle]")).toHaveLength(1)
		// The press is answered by the first picture of it, standing still: the row below is where it was.
		expect(runs).toHaveLength(0)
		expect(rows[2].style.translate).toBe("0px -400px")
		await vi.waitFor(() => expect(runs.length).toBeGreaterThan(0))
		expect(rows[2].style.translate).toBe("")
		// Neither the row nor its wrapper moves: the arrow hangs on it, and a deep link measures it.
		expect(runs.some(({ element }) => element === rows[1] || element === anchor)).toBe(false)
		expect(runs.find(({ element }) => element === rows[2])!.keyframes[0].transform).toBe("translate(0px, -400px)")

		await act(async () => runs.forEach(({ end }) => end()))
		expect(htmlOf(rows[1])).toBe(drawn)
	})

	it("leaves nothing when it is folded before it has set off", async () => {
		const { list, rows } = listOf("", SMALL, "")
		const opens = beforeRowOpens(list, "r1")
		rows[1].innerHTML = LARGE
		box(rows[2], "0,600,800,90")
		opens()
		const folds = beforeRowOpens(list, "r1")
		rows[1].innerHTML = SMALL
		box(rows[2], "0,200,800,90")
		const drawn = rows[1].innerHTML
		folds()
		expect(rows[2].style.translate).toBe("")
		await act(async () => new Promise((resolve) => setTimeout(resolve, 60)))
		await act(async () => runs.forEach(({ end }) => end()))
		expect(htmlOf(rows[1])).toBe(drawn)
	})

	it("sets off from where it was when it is folded halfway, and still leaves nothing", async () => {
		const { list, rows } = listOf("", SMALL)
		const opens = beforeRowOpens(list, "r1")
		rows[1].innerHTML = LARGE
		opens()
		await vi.waitFor(() => expect(runs.length).toBeGreaterThan(0))
		// The test DOM doesn't know where a box that travels is.
		for (const copy of rows[1].querySelectorAll("[inert]")) box(copy, "300,150,80,80")
		const folds = beforeRowOpens(list, "r1")
		rows[1].innerHTML = SMALL
		const drawn = rows[1].innerHTML
		folds()
		// The plate, the face, and the arrow that would fade in with the row.
		expect(rows[1].querySelectorAll("[inert]")).toHaveLength(3)
		await act(async () => runs.forEach(({ end }) => end()))
		expect(htmlOf(rows[1])).toBe(drawn)
	})
})
