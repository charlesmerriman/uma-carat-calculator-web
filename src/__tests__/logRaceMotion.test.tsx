/** When a logged race plays (motion/pvp/logRace.ts): one race, just logged, on Full. */
import { act, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useLogRaceMotion } from "../components/pvp/useLogRaceMotion"
import { setMotionMode } from "../services/motionStore"
import type { PvpRun } from "../types/pvpRun"

let moved: Element[] = []
/** What is over the squares: themselves, or the page's tabs. */
let covered = false

beforeEach(() => {
	moved = []
	covered = false
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	Element.prototype.animate = function () {
		moved.push(this)
		return { cancel: () => {}, finished: Promise.resolve() } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		return this.closest("[data-pips]") ? new DOMRect(10, 20, 26, 26) : new DOMRect(200, 300, 100, 44)
	}
	document.elementFromPoint = () => (covered ? document.body : document.querySelector("[data-pips]")!.lastElementChild)
})
afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	Reflect.deleteProperty(document, "elementFromPoint")
	localStorage.clear()
	act(() => setMotionMode("some"))
})

const ticket = (winners: Array<number | null>, day = 1) => ({ stage: "day", day, ticket: 1, races: winners.map((winner, index) => ({ race: index + 1, winner })) }) as unknown as PvpRun

/** Two races to a ticket. */
function Runs({ event = "cm 1", runs }: { event?: string; runs: PvpRun[] }) {
	const page = useLogRaceMotion(event, runs)
	const [run] = runs
	return (
		<div ref={page}>
			<section data-run={`${run.day}-${run.ticket}`}>
				<span data-pips="">{[1, 2].map((race) => <i key={race} id={`square-${race}`} />)}</span>
				{run.races.map(({ race }) => <p key={race} data-race={race}><button aria-pressed><b id={`cell-${race}`}>Won</b></button></p>)}
			</section>
		</div>
	)
}

async function open(mode: "none" | "some" | "full", runs: PvpRun[]) {
	setMotionMode(mode)
	const view = render(<Runs runs={runs} />)
	await act(async () => { await import("../motion/pvp/logRace") })
	return view
}
/** Past the frame that answers, and a flight landed. */
const later = () => act(async () => {
	vi.advanceTimersByTime(40)
	await Promise.resolve()
	await new Promise((resolve) => setTimeout(resolve, 0))
})
const squares = () => moved.filter((element) => element.id === "square-2").length
const faces = () => moved.filter((element) => element.hasAttribute("aria-hidden")).length

describe("Logging a race", () => {
	it("sends the winner's face to the race's square", async () => {
		const { rerender } = await open("full", [ticket([null])])
		expect(moved).toHaveLength(0)
		rerender(<Runs runs={[ticket([null, 1])]} />)
		// Her square waits for her, out of sight.
		const square = document.querySelector<HTMLElement>("#square-2")!
		expect(square.style.opacity).toBe("0")
		await later()
		expect(square.style.opacity).toBe("")
		expect(faces()).toBe(1)
		expect(document.querySelector(".log-gleam")).toBeNull()
	})

	it("passes a light over a ticket won all the way", async () => {
		const { rerender } = await open("full", [ticket([0])])
		const light = vi.spyOn(HTMLElement.prototype, "append")
		rerender(<Runs runs={[ticket([0, 1])]} />)
		await later()
		expect(light.mock.contexts).toContain(document.querySelector("[data-pips]"))
		light.mockRestore()
	})

	it("pops a loss, and nothing flies", async () => {
		const { rerender } = await open("full", [ticket([0])])
		rerender(<Runs runs={[ticket([0, null])]} />)
		await later()
		expect([squares(), faces()]).toEqual([1, 0])
	})

	it("answers in the cell while the squares are behind the page's tabs", async () => {
		const { rerender } = await open("full", [ticket([0])])
		covered = true
		rerender(<Runs runs={[ticket([0, 1])]} />)
		await later()
		expect(moved.map((element) => element.id)).toEqual(["cell-2"])
	})

	it("doesn't play for a cleared race, a whole ticket arriving, or another event's runs", async () => {
		const { rerender } = await open("full", [ticket([0, 1])])
		rerender(<Runs runs={[ticket([0])]} />)
		rerender(<Runs runs={[ticket([])]} />)
		rerender(<Runs runs={[ticket([0, 1])]} />)
		rerender(<Runs event="cm 2" runs={[ticket([0])]} />)
		await later()
		expect(moved).toHaveLength(0)
	})

	it.each(["none", "some"] as const)("doesn't play on %s", async (mode) => {
		const { rerender } = await open(mode, [ticket([0])])
		rerender(<Runs runs={[ticket([0, 1])]} />)
		await later()
		expect(moved).toHaveLength(0)
	})
})
