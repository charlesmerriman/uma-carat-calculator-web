/** Compare's columns make room for a copy (motion/library/columnsMove.ts): held where they were, then off, and ended by the next change. */
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { beforeColumns } from "../motion/library/columnsMove"

let runs: Array<{ name: string; from: string }> = []
let cancelled = 0

/** The test page lays nothing out: a column is 100 wide, one beside another. */
beforeEach(() => {
	runs = []
	cancelled = 0
	Element.prototype.animate = function (keyframes) {
		runs.push({ name: this.textContent ?? "", from: String((keyframes as Keyframe[])[0].transform) })
		return { cancel: () => { cancelled += 1 } } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const at = this.parentElement?.matches(".cmp-heads") ? [...this.parentElement.children].indexOf(this) : 0
		return new DOMRect(at * 100, 0, this.matches(".cmp-heads") ? 900 : 100, 20)
	}
})
afterEach(() => {
	for (const key of ["animate", "getBoundingClientRect"]) Reflect.deleteProperty(Element.prototype, key)
	document.body.innerHTML = ""
})

const draw = (...cards: string[]) => {
	document.body.innerHTML = `<div class="enc-page"><div class="cmp-heads"><i></i>${cards.map((card) => `<b>${card}</b>`).join("")}</div></div>`
	return document.querySelector<HTMLElement>(".enc-page")!
}
const heads = () => document.querySelector(".cmp-heads")!

it("slides what comes after a copy over, and brings the copy out from behind its card", async () => {
	const page = draw("A", "B")
	const play = beforeColumns(page)
	heads().children[1].insertAdjacentHTML("afterend", "<b>Copy of A</b>")
	play([0, null, 1])
	// The frame that answers shows them where they were, and makes nothing move yet.
	expect(runs).toEqual([])
	expect([...heads().children].map((cell) => (cell as HTMLElement).style.transform)).toEqual(["", "", "translateX(-100px)", "translateX(-100px)"])
	await vi.waitFor(() => expect(runs).toEqual([{ name: "Copy of A", from: "translateX(-100px)" }, { name: "B", from: "translateX(-100px)" }]))
	expect((heads().children[3] as HTMLElement).style.transform).toBe("")
	// The next change ends it: everything is measured from where it belongs.
	beforeColumns(page)([0, 1, 2])
	expect(cancelled).toBe(2)
})
