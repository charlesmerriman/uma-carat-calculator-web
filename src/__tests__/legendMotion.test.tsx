/** When Legend Races moves (motion/legend/): a mark put on, two umas trading places, never on None, and what a press halfway leaves. */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { flushSync } from "react-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { markInPlace } from "../components/legend-races/markInPlace"
import { useGoalMotion, useMarkMotion, useOrderMotion } from "../components/legend-races/useLegendMotion"
import { setMotionMode, type MotionMode } from "../services/motionStore"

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
	act(() => setMotionMode("none"))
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

async function open(mode: MotionMode) {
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
		await open("normal")
		await press("Mark 3")
		// Her picture and, over it, her flag.
		expect(copies()).toHaveLength(2)
		expect(moved).toContain(copies()[1])
		expect(faceOf(3).style.opacity).toBe("0")
	})

	it("only waves the flag when her place is behind the site's bars", async () => {
		await open("normal")
		covered = true
		await press("Mark 3")
		expect(copies()).toHaveLength(0)
		expect(moved).toEqual([document.querySelector('[data-flag="3"]')])
		expect(styled()).toHaveLength(0)
	})

	it("lands the first at once when another is marked, and plays nothing when a mark comes off", async () => {
		await open("normal")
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

describe("Another goal for a marked uma", () => {
	function Goals() {
		const [days, setDays] = useState(DAYS)
		const beforeGoal = useGoalMotion()
		return (
			<section>
				<ol>{days.map((day, at) => <li key={at} data-marked={at}><b data-figure="">{day}{null}</b></li>)}</ol>
				<ol>{days.map((_, at) => <li key={at} data-marked={at}>{at === 1 && (
					<button onClick={(event) => {
						const play = beforeGoal(event.currentTarget)
						flushSync(() => setDays(["2027/2/7", "2027/6/2", "2027/8/19"]))
						play?.()
					}}>Goal</button>
				)}</li>)}</ol>
			</section>
		)
	}

	it("turns her day and then the one behind her, and nobody trades places", async () => {
		/** When each part of a day sets off. */
		const delays: number[] = []
		const began = performance.now()
		const animate = Element.prototype.animate
		Element.prototype.animate = function (keyframes, options) {
			delays.push(performance.now() - began + Number((options as KeyframeAnimationOptions).delay))
			return animate.call(this, keyframes, options)
		}
		setMotionMode("normal")
		render(<Goals />)
		await act(async () => { await import("../motion/legend/orderUmas") })
		await press("Goal")
		const turned = [...document.querySelectorAll("[data-rolling]")].map((figure) => figure.firstChild?.nodeValue)
		expect(turned).toEqual(["2027/6/2", "2027/8/19"])
		// Hers, and 40 ms later the next one's, which is built a frame after hers.
		expect(delays[1] - delays[0]).toBeGreaterThan(30)
		expect(delays[1] - delays[0]).toBeLessThan(50)
		expect(document.querySelector("[data-passes]")).toBeNull()
	})
})

describe("Two marked umas trading places", () => {
	it("slides both, the moved one on top, and turns only the parts of a day that changed", async () => {
		await open("normal")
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
		await open("normal")
		await press("Move 2")
		covered = true
		await press("Mark 3")
		expect(document.querySelectorAll(".roll, [data-passes], [data-rolling]")).toHaveLength(0)
		expect(styled()).toHaveLength(0)
	})
})

it("changes at once on None", async () => {
	await open("none")
	await press("Mark 3")
	await press("Move 2")
	expect(moved).toEqual([])
	expect(copies()).toHaveLength(0)
	expect([...document.querySelectorAll<HTMLElement>("[data-marked]")].map((row) => row.dataset.marked)).toEqual(["2", "1", "3"])
})
