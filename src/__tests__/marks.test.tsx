/**
 * The mark of the open tab (motion/marks.ts), on a tray and on PageTabs. The test
 * DOM can't animate or lay out, so both are stand-ins; what is pinned is which
 * changes slide, from where, and that nothing of it stays behind.
 */
import { useState } from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PageTabs } from "../components/PageTabs"
import Segmented from "../components/course/Segmented"
import { useMarks } from "../hooks/useMarks"
import { setMotionMode } from "../services/motionStore"

let runs: Array<{ element: Element; from: unknown; progress: number; end: () => void }> = []

beforeAll(() => import("../motion/marks"))
beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let settle: { resolve: () => void; reject: (reason: Error) => void }
		const finished = new Promise<void>((resolve, reject) => { settle = { resolve, reject } })
		finished.catch(() => {})
		const run = { element: this, from: (keyframes as Keyframe[])[0]?.transform, progress: 0, end: () => settle.resolve() }
		runs.push(run)
		return { finished, cancel: () => settle.reject(new Error("cancelled")), effect: { getComputedTiming: () => ({ progress: run.progress }) } } as unknown as Animation
	}
	// Each choice 100px wide, three to a line.
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
		if (this.tagName !== "BUTTON") return new DOMRect(0, 0, 300, 60)
		const at = [...(this.parentElement?.children ?? [])].indexOf(this)
		return new DOMRect((at % 3) * 100, Math.floor(at / 3) * 30, 100, 30)
	})
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	vi.restoreAllMocks()
	act(() => setMotionMode("none"))
})

const CHOICES = ["One", "Two", "Three", "Four"]
function Page({ tray }: { tray: boolean }) {
	useMarks()
	const [open, setOpen] = useState("One")
	return (
		<>
			{tray
				? <Segmented label="Tray" value={open} options={CHOICES.map((value) => ({ value, label: value }))} onChange={setOpen} />
				: <PageTabs idBase="test" label="Tabs" tabs={CHOICES.map((id) => ({ id, label: id }))} open={open} onOpen={setOpen} />}
			<input type="button" value="From elsewhere" onClick={() => setOpen("Three")} />
		</>
	)
}
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))
async function open(tray = true) {
	render(<Page tray={tray} />)
	await settled()
}
const press = async (name: string) => {
	fireEvent.click(screen.getByRole(/^(Tray|From)/.test(name) || document.querySelector(".switch-tray") ? "button" : "tab", { name }))
	await settled()
}
const marks = () => document.querySelectorAll(".mark")
const slides = () => runs.filter(({ element }) => element.classList.contains("mark"))

describe("the mark of the open one", () => {
	it("slides to the one pressed, and is gone once it lands", async () => {
		setMotionMode("normal")
		await open()
		await press("Three")
		expect(slides().map(({ from }) => from)).toEqual(["translateX(-200px) scaleX(1)"])
		expect(marks()).toHaveLength(1)
		// Their own marks are out of sight meanwhile.
		const away = () => [...document.querySelectorAll("[data-mark-away]")].map((tab) => tab.textContent)
		expect(away()).toEqual(["One", "Three"])
		await act(async () => slides()[0].end())
		expect(marks()).toHaveLength(0)
		expect(away()).toEqual([])
	})

	it("sets off from where it is when another is pressed halfway", async () => {
		setMotionMode("normal")
		await open()
		await press("Three")
		slides()[0].progress = 0.5
		await press("Two")
		expect(slides()[1].from).toBe("translateX(0px) scaleX(1)")
		expect(marks()).toHaveLength(1)
	})

	it("slides for the arrow keys, on a row of tabs, out of a screen reader's way", async () => {
		setMotionMode("normal")
		await open(false)
		fireEvent.keyDown(screen.getByRole("tab", { name: "One" }), { key: "ArrowRight" })
		await settled()
		expect(slides()).toHaveLength(1)
		expect(marks()[0]).toHaveAttribute("aria-hidden", "true")
		expect(screen.getAllByRole("tab")).toHaveLength(4)
	})

	it("is there at once on another line, for a change nobody pressed in the row, and on None", async () => {
		setMotionMode("normal")
		await open()
		await press("Four")
		await press("From elsewhere")
		expect(slides()).toHaveLength(0)
		act(() => setMotionMode("none"))
		await press("One")
		expect(slides()).toHaveLength(0)
		expect(marks()).toHaveLength(0)
	})

	it("slides on a phone only on Max, in a row whose press builds a whole view", async () => {
		const wide = window.matchMedia
		window.matchMedia = ((query: string) => ({ matches: query === "(max-width: 39.99rem)" })) as typeof window.matchMedia
		try {
			setMotionMode("normal")
			await open()
			screen.getByRole("button", { name: "One" }).parentElement!.dataset.markHeavy = ""
			await press("Three")
			expect(slides()).toHaveLength(0)
			act(() => setMotionMode("max"))
			await settled()
			await press("Two")
			expect(slides()).toHaveLength(1)
		} finally {
			window.matchMedia = wide
		}
	})
})
