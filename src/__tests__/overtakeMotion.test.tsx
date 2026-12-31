/** When a Rankings list opens in its week-old order (motion/pvp/overtake.ts): once a session, on Full, once it is seen. */
import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { OvertakeContext, useOvertakeCode } from "../components/rankings/kit/useOvertake"
import { RankedList } from "../components/rankings/kit/RankedList"
import { RankRow } from "../components/rankings/kit/RankRow"
import type { MovementValue } from "../components/rankings/kit/Movement"
import { setMotionMode } from "../services/motionStore"

let runs: Element[] = []
const delays = new Map<Element, number | undefined>()
let see: () => void = () => {}

/** The test page lays nothing out: every row is 50 tall, one under another. */
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	runs = []
	Element.prototype.animate = function (_, timing) {
		runs.push(this)
		delays.set(this, (timing as KeyframeAnimationOptions).delay)
		let cancel = () => {}
		const finished = new Promise<Animation>((_, reject) => { cancel = () => reject(new Error("cancelled")) })
		// Nobody listening is not a failure of the test's.
		finished.catch(() => {})
		return { cancel, finished } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = function () {
		const row = this.closest("li")
		return new DOMRect(0, [...(row?.parentElement?.children ?? [])].indexOf(row as Element) * 50, 300, 50)
	}
	vi.stubGlobal("IntersectionObserver", class {
		constructor(seen: (entries: Array<{ isIntersecting: boolean }>) => void) { see = () => seen([{ isIntersecting: true }]) }
		observe() {}
		disconnect() {}
	})
})
afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
	localStorage.clear()
	sessionStorage.clear()
	act(() => setMotionMode("some"))
})

const MOVES = new Map<string | number, MovementValue>([["King Halo", 1], ["Sakura Bakushin O", -1], ["Curren Chan", "new"]])

function Page({ label = "Most Run in Sprint", moves = MOVES }: { label?: string | null; moves?: typeof MOVES }) {
	return (
		<OvertakeContext.Provider value={useOvertakeCode()}>
			{label && <RankedList
				label={label}
				items={["King Halo", "Sakura Bakushin O", "Air Groove", "Curren Chan"]}
				itemKey={(name) => name}
				empty=""
				moves={moves}
				render={(name, index) => <RankRow place={index + 1} art={null} name={name} movement={moves.get(name)} count="30%" />}
			/>}
		</OvertakeContext.Provider>
	)
}

async function open(mode: "none" | "some" | "full") {
	setMotionMode(mode)
	const page = render(<Page label={null} />)
	await act(async () => { await import("../motion/pvp/overtake") })
	return page
}
const row = (name: string) => screen.getByText(name).closest("li")!.firstElementChild as HTMLElement
/** The lists of one press are put in their old order together, once React is done with it. */
const show = async (page: ReturnType<typeof render>, list = <Page />) => { await act(async () => page.rerender(list)) }
const seen = () => act(() => { vi.advanceTimersByTime(100); see() })

describe("a list that knows its order a week ago", () => {
	it("opens in it, and sets off once it is on screen", async () => {
		const page = await open("full")
		await show(page)
		expect(row("King Halo").style.translate).toBe("0 50px")
		expect(row("Sakura Bakushin O").style.translate).toBe("0 -50px")
		expect(row("Air Groove").style.translate).toBe("")
		expect(runs).toEqual([])
		seen()
		expect(runs).toContain(row("King Halo"))
		expect(runs).toContain(row("Sakura Bakushin O"))
		expect(runs).not.toContain(row("Air Groove"))
	})

	it("plays once a session, and each list has its own turn", async () => {
		const page = await open("full")
		await show(page)
		seen()
		await show(page, <Page label="Most Run in Mile" />)
		expect(row("King Halo").style.translate).toBe("0 50px")
		await show(page)
		expect(row("King Halo").style.translate).toBe("")
	})

	it("doesn't end the next list as the one before it, cut off, is over", async () => {
		const page = await open("full")
		await show(page)
		seen()
		await show(page, <Page label="Most Run in Mile" />)
		await act(async () => {})
		expect(row("King Halo").style.translate).toBe("0 50px")
		expect(document.querySelectorAll("[data-overtake]")).toHaveLength(4)
	})

	it("is in today's order at once when a row is pressed", async () => {
		const page = await open("full")
		await show(page)
		act(() => row("Air Groove").click())
		expect(row("King Halo").style.translate).toBe("")
		expect(document.querySelector(".overtake-plate")).toBeNull()
	})

	it("starts with the first row that moved, and the rows she passes go with her", async () => {
		const page = await open("full")
		await show(page)
		seen()
		expect(delays.get(row("King Halo"))).toBe(0)
		expect(delays.get(row("Sakura Bakushin O"))).toBe(0)
	})

	it("stays in today's order when a row is pressed before the old one is drawn", async () => {
		const page = await open("full")
		page.rerender(<Page />)
		act(() => row("Air Groove").click())
		await act(async () => {})
		expect(row("King Halo").style.translate).toBe("")
	})

	it("never goes back to an older order once it was read in today's", async () => {
		const page = await open("some")
		await show(page)
		// The code gets here with the list already on the page.
		await act(async () => { setMotionMode("full"); await import("../motion/pvp/overtake") })
		expect(row("King Halo").style.translate).toBe("")
	})

	it.each(["none", "some"] as const)("is in today's order on %s", async (mode) => {
		const page = await open(mode)
		await show(page)
		expect(row("King Halo").style.translate).toBe("")
		expect(runs).toEqual([])
	})
})
