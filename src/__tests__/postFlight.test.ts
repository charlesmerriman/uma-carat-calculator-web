/** A Gallery team opening from its card on a phone (motion/max/postFlight.ts): who travels, and that nothing stays behind. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { land, leave } from "../motion/max/postFlight"

let runs: Array<{ to: string; cancel: () => void; finish: () => void }> = []
const frames = async (count: number) => { for (let i = 0; i < count; i += 1) await new Promise(requestAnimationFrame) }

/** The test page lays nothing out: a face is where its `data-at` says. */
beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let finish = () => {}
		const finished = new Promise<void>((resolve) => { finish = resolve })
		const run = { to: `${(keyframes as Keyframe[])[1].transform}`, cancel: vi.fn(), finish }
		runs.push(run)
		return { cancel: run.cancel, finished } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const [x, y, size] = ((this as HTMLElement).dataset.at ?? "0 0 0").split(" ").map(Number)
		return new DOMRect(x, y, size, size)
	}
	document.body.innerHTML = ""
})
afterEach(() => {
	dispatchEvent(new Event("pointerdown"))
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	vi.useRealTimers()
})

function faces(...places: string[]) {
	return places.map((at) => {
		const face = document.createElement("span")
		face.dataset.at = at
		document.body.append(face)
		return face
	})
}
const copies = () => document.querySelectorAll(".post-flight > *")

describe("a team's umas", () => {
	it("stand where they were until the post is here, then go to their places in it", async () => {
		const post = document.createElement("section")
		leave(faces("10 300 60", "80 300 60"))(post)
		expect(copies()).toHaveLength(2)
		expect(post.hasAttribute("data-held")).toBe(true)
		const there = faces("10 100 60", "10 400 30")
		land(there)
		expect(there.map(({ style }) => style.opacity)).toEqual(["0", "0"])
		await frames(3)
		expect(runs.map(({ to }) => to)).toEqual(["translate(0px, -200px) scale(1)", "translate(-70px, 100px) scale(0.5)"])
		for (const run of runs) run.finish()
		await vi.waitFor(() => expect(copies()).toHaveLength(0))
		expect(there.map(({ style }) => style.opacity)).toEqual(["", ""])
		expect(post.hasAttribute("data-held")).toBe(false)
	})

	it("of a card that is off the page go themselves, with their pictures already drawn", () => {
		const card = faces("10 300 60", "80 300 60")
		const hang = leave(card)
		for (const face of card) face.remove()
		hang()
		expect([...copies()].reverse()).toEqual(card)
	})

	it("leaves one that was out of the window where she is", () => {
		leave(faces("10 300 60", "80 -900 60"))()
		const there = faces("10 100 60", "10 400 60")
		land(there)
		expect(copies()).toHaveLength(1)
		expect(there.map(({ style }) => style.opacity)).toEqual(["0", ""])
	})

	it("are in their places at once for a second press", async () => {
		leave(faces("10 300 60"))()
		const there = faces("10 100 60")
		land(there)
		await frames(3)
		dispatchEvent(new Event("pointerdown"))
		expect(copies()).toHaveLength(0)
		expect(there[0].style.opacity).toBe("")
		expect(runs[0].cancel).toHaveBeenCalled()
	})

	it("aren't cut off on their way by the end of the wait", () => {
		vi.useFakeTimers()
		leave(faces("10 300 60"))()
		vi.advanceTimersByTime(600)
		land(faces("10 100 60"))
		vi.advanceTimersByTime(300)
		expect(copies()).toHaveLength(1)
	})

	it("don't wait for a slow answer, and don't travel once it comes", async () => {
		vi.useFakeTimers()
		leave(faces("10 300 60"))()
		vi.advanceTimersByTime(700)
		expect(copies()).toHaveLength(0)
		vi.useRealTimers()
		const there = faces("10 100 60")
		land(there)
		await frames(3)
		expect(there[0].style.opacity).toBe("")
		expect(runs).toEqual([])
	})
})
