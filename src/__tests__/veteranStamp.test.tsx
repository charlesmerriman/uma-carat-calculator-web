/** When a veteran's grade is stamped on her card (motion/library/useVeteranStamp.ts): for a press, once a session each. */
import { act, render, waitFor } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { useVeteranStamp } from "../motion/library/useVeteranStamp"
import { setMotionMode } from "../services/motionStore"

let played = 0
let isWide = false
beforeEach(() => {
	played = 0
	isWide = false
	vi.stubGlobal("matchMedia", () => ({ matches: isWide, addEventListener: () => {}, removeEventListener: () => {} }))
	Element.prototype.animate = function () {
		if ((this as HTMLElement).style.position === "absolute") played += 1
		return { cancel: () => {}, finished: new Promise(() => {}) } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 50, 20)
	Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 100 })
	setMotionMode("normal")
})
afterEach(() => {
	for (const key of ["animate", "getBoundingClientRect"]) Reflect.deleteProperty(Element.prototype, key)
	Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth")
	vi.unstubAllGlobals()
	sessionStorage.clear()
	localStorage.clear()
	act(() => setMotionMode("none"))
})

function Card({ chosen, open }: { chosen: number | null; open: number | undefined }) {
	const card = useRef<HTMLElement>(null)
	useVeteranStamp(card, chosen, open)
	return <article ref={card}><span className="grade-badge">A</span></article>
}
/** Longer than it waits for the page to be at rest. */
const aMoment = () => act(() => new Promise<void>((done) => { setTimeout(done, 150) }))
const copies = () => document.querySelectorAll("body > .grade-badge").length

async function page(chosen: number | null, open: number | undefined) {
	const { rerender } = render(<Card chosen={chosen} open={open} />)
	await act(async () => { await import("../motion/library/veteranStamp") })
	return (next: number | null, card: number) => rerender(<Card chosen={next} open={card} />)
}

it("plays for one that is pressed, once each", async () => {
	const show = await page(null, 1)
	show(2, 2)
	await waitFor(() => expect(played).toBe(1))
	show(3, 3)
	await waitFor(() => expect(played).toBe(2))
	// The one before is in its place at once: never two in the air.
	expect(copies()).toBe(1)
	show(2, 2)
	expect(copies()).toBe(0)
	await aMoment()
	expect(played).toBe(2)
})

it("plays nothing for the one a link opened, or the first one chosen where she is", async () => {
	const show = await page(2, undefined)
	show(2, 2)
	expect(played).toBe(0)
	const first = await page(null, 1)
	first(1, 1)
	await aMoment()
	expect(played).toBe(0)
})

it("takes Max where her card stands beside the list", async () => {
	isWide = true
	const show = await page(null, 1)
	show(2, 2)
	await aMoment()
	expect(played).toBe(0)
	act(() => setMotionMode("max"))
	show(3, 3)
	await waitFor(() => expect(played).toBe(1))
})
