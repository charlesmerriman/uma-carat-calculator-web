/** When Legend Races moves (motion/legend/): a mark put on, two umas trading places, on Full alone, and what a press halfway leaves. */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { flushSync } from "react-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { markInPlace } from "../components/legend-races/markInPlace"
import { useMarkMotion, useOrderMotion } from "../components/legend-races/useLegendMotion"
import { setMotionMode } from "../services/motionStore"

let moved: Element[] = []
/** What is over the marked umas: themselves, or the site's bars. */
let covered = false

/** The test page lays nothing out: the marked umas stand at the top, one under the other, the tiles far below. */
beforeEach(() => {
	moved = []
	covered = false
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	Element.prototype.animate = function () {
		moved.push(this)
		let cancel = () => {}
		const finished = new Promise((_, reject) => { cancel = () => reject(new Error("cancelled")) })
		finished.catch(() => {})
		return { cancel: () => cancel(), finished } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const row = this.closest("[data-marked]")
		return row ? new DOMRect(10, 10 + 40 * [...row.parentElement!.children].indexOf(row), 32, 32) : new DOMRect(200, 500, 52, 52)
	}
	Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 7, 16)
	document.elementFromPoint = (_, y) => (covered ? document.body : document.querySelector("ol")!.children[Math.floor((y - 10) / 40)])
	window.scrollBy = () => {}
})
afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	Reflect.deleteProperty(Range.prototype, "getBoundingClientRect")
	Reflect.deleteProperty(document, "elementFromPoint")
	Reflect.deleteProperty(window, "scrollBy")
	localStorage.clear()
	act(() => setMotionMode("some"))
})

const DAYS = ["2027/2/7", "2027/4/2", "2027/4/19"]

function Arrow({ uma, onMove }: { uma: number; onMove: () => void }) {
	const beforeOrder = useOrderMotion()
	return (
		<button onClick={(event) => {
			const play = beforeOrder(event.currentTarget)
			flushSync(onMove)
			play?.()
		}}>{`Move ${uma}`}</button>
	)
}

function Page() {
	const [marked, setMarked] = useState([1, 2])
	const beforeMark = useMarkMotion()
	return (
		<>
			<section>
				<ol>
					{marked.map((uma, at) => (
						<li key={uma} data-marked={uma}>
							<span className="uma-frame" />
							<span>{uma}</span>
							<b data-figure="">{DAYS[at]}{null}</b>
							<Arrow uma={uma} onMove={() => setMarked(([first, second, ...rest]) => [second, first, ...rest])} />
						</li>
					))}
				</ol>
			</section>
			{[3, 4].map((uma) => (
				<span key={uma}>
					<span className="uma-frame" />
					<button onClick={(event) => markInPlace(event.currentTarget, () => setMarked((was) => (was.includes(uma) ? was.filter((one) => one !== uma) : [...was, uma])), (button) => beforeMark(button, uma))}>
						Mark {uma}<span><svg data-flag={uma} /></span>
					</button>
				</span>
			))}
		</>
	)
}

async function open(mode: "none" | "some" | "full") {
	setMotionMode(mode)
	render(<Page />)
	await act(async () => { await Promise.all([import("../motion/legend/markUma"), import("../motion/legend/orderUmas")]) })
}
const press = async (name: string) => {
	fireEvent.click(screen.getByRole("button", { name }))
	// Past the frame that answers, and what was cut off has gone.
	await act(async () => { vi.advanceTimersByTime(100) })
}
const copies = () => document.querySelectorAll("body > [aria-hidden]")
const faceOf = (uma: number) => document.querySelector<HTMLElement>(`[data-marked="${uma}"] .uma-frame`)!
const styled = () => [...document.querySelectorAll<HTMLElement>("section *")].filter((element) => element.getAttribute("style"))

describe("Marking an uma", () => {
	it("sends her picture to her place, where she is out of sight until it lands", async () => {
		await open("full")
		await press("Mark 3")
		// Her picture and, over it, her flag.
		expect(copies()).toHaveLength(2)
		expect(moved).toContain(copies()[1])
		expect(faceOf(3).style.opacity).toBe("0")
	})

	it("only waves the flag when her place is behind the site's bars", async () => {
		await open("full")
		covered = true
		await press("Mark 3")
		expect(copies()).toHaveLength(0)
		expect(moved).toEqual([document.querySelector('[data-flag="3"]')])
		expect(styled()).toHaveLength(0)
	})

	it("lands the first at once when another is marked, and plays nothing when a mark comes off", async () => {
		await open("full")
		await press("Mark 3")
		await press("Mark 4")
		expect(copies()).toHaveLength(2)
		expect([faceOf(3).style.opacity, faceOf(4).style.opacity]).toEqual(["", "0"])
		moved = []
		await press("Mark 4")
		expect(copies()).toHaveLength(0)
		expect(moved).toHaveLength(0)
		expect(styled()).toHaveLength(0)
	})
})

describe("Two marked umas trading places", () => {
	it("slides both, the moved one on top, and turns only the parts of a day that changed", async () => {
		await open("full")
		await press("Move 2")
		const [first, second] = document.querySelectorAll<HTMLElement>("[data-marked]")
		expect([first.dataset.marked, first.dataset.passes, second.dataset.passes]).toEqual(["2", "over", "under"])
		expect(moved).toEqual(expect.arrayContaining([first, second]))
		// 2027/4/2 to 2027/2/7: the month and the day, down to an earlier one.
		expect([...first.querySelectorAll(".roll b")].map((strip) => strip.textContent)).toEqual(["2\n4", "7\n2"])
		// The date itself is there all along.
		expect(first.querySelector("[data-figure]")!.firstChild!.nodeValue).toBe("2027/2/7")
	})

	it("leaves nothing of the first press behind when a mark cuts it off", async () => {
		await open("full")
		await press("Move 2")
		covered = true
		await press("Mark 3")
		expect(document.querySelectorAll(".roll, [data-passes], [data-rolling]")).toHaveLength(0)
		expect(styled()).toHaveLength(0)
	})
})

it.each(["none", "some"] as const)("changes at once on %s", async (mode) => {
	await open(mode)
	await press("Mark 3")
	await press("Move 2")
	expect(moved).toEqual([])
	expect(copies()).toHaveLength(0)
	expect([...document.querySelectorAll<HTMLElement>("[data-marked]")].map((row) => row.dataset.marked)).toEqual(["2", "1", "3"])
})
