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
/** Where the list starts, in a window 768 tall. */
let top = 0
/** Rows still drawn away from their place: let go by one list, and on their way home as the next one opens. */
let gliding = new Map<Element, number>()

/** The test page lays nothing out: every row is 50 tall, one under another. */
beforeEach(() => {
	top = 0
	gliding = new Map()
	delays.clear()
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
		if (this.tagName === "OL") return new DOMRect(0, top, 300, this.children.length * 50)
		const item = this.closest("li")
		const at = top + [...(item?.parentElement?.children ?? [])].indexOf(item as Element) * 50
		return new DOMRect(0, at + (gliding.get(this) ?? 0), 300, 50)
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

const UMAS = ["King Halo", "Sakura Bakushin O", "Air Groove", "Curren Chan"]

function Page({ label = "Most Run in Sprint", moves = MOVES, umas = UMAS }: { label?: string | null; moves?: typeof MOVES; umas?: string[] }) {
	return (
		<OvertakeContext.Provider value={useOvertakeCode()}>
			{label && <RankedList
				label={label}
				items={umas}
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
const play = () => act(() => { vi.advanceTimersByTime(100) })
/** The lane each row is drawn in, in the list's own order. */
const lanes = () => [...document.querySelectorAll("ol > li")].map((item, index) => index + (parseInt((item.firstElementChild as HTMLElement).style.translate.split(" ")[1] ?? "0") || 0) / 50)

describe("a list that knows its order a week ago", () => {
	it("opens in it, and sets off at once when it is on screen", async () => {
		const page = await open("full")
		await show(page)
		expect(row("King Halo").style.translate).toBe("0 50px")
		expect(row("Sakura Bakushin O").style.translate).toBe("0 -50px")
		expect(row("Air Groove").style.translate).toBe("")
		expect(runs).toEqual([])
		play()
		expect(runs).toContain(row("King Halo"))
		expect(runs).toContain(row("Sakura Bakushin O"))
		expect(runs).not.toContain(row("Air Groove"))
	})

	it("plays once a session, and each list has its own turn", async () => {
		const page = await open("full")
		await show(page)
		play()
		await show(page, <Page label="Most Run in Mile" />)
		expect(row("King Halo").style.translate).toBe("0 50px")
		await show(page)
		expect(row("King Halo").style.translate).toBe("")
	})

	it("doesn't end the next list as the one before it, cut off, is over", async () => {
		const page = await open("full")
		await show(page)
		play()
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
		play()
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

	it("isn't left in the old order low in the window", async () => {
		// Three rows of it are on screen, all in the window's last third.
		top = 610
		const page = await open("full")
		await show(page)
		play()
		expect(runs).toContain(row("King Halo"))
		expect(lanes()).toEqual([0, 1, 2, 3])
	})

	it("is in today's order when only a sliver of it is on screen, and keeps its turn", async () => {
		top = 740
		const page = await open("full")
		await show(page)
		play()
		expect(lanes()).toEqual([0, 1, 2, 3])
		expect(runs).toEqual([])
		await show(page, <Page label="Most Run in Mile" />)
		top = 0
		await show(page)
		play()
		expect(runs).toContain(row("King Halo"))
	})

	it("waits in the old order off screen, and plays as it comes in", async () => {
		top = 1000
		const page = await open("full")
		await show(page)
		play()
		expect(lanes()).toEqual([1, 0, 2, 3])
		expect(runs).toEqual([])
		top = 700
		act(() => see())
		expect(runs).toContain(row("King Halo"))
		expect(lanes()).toEqual([0, 1, 2, 3])
	})

	it("uses each lane once when the next list has some of the umas the last one was still holding", async () => {
		top = 1000
		const page = await open("full")
		await show(page)
		play()
		for (const name of ["King Halo", "Sakura Bakushin O"]) gliding.set(row(name), parseInt(row(name).style.translate.split(" ")[1]))
		const next = <Page label="Most Run in Mile" umas={["Vodka", "King Halo", "Air Groove", "Sakura Bakushin O"]} moves={new Map([["King Halo", 2], ["Air Groove", -1], ["Sakura Bakushin O", -1]])} />
		await show(page, next)
		play()
		expect(lanes()).toEqual([0, 3, 1, 2])
		top = 0
		await show(page)
		expect(lanes()).toEqual([1, 0, 2, 3])
	})

	it("never puts two rows in one lane when only one of them knows where she was", async () => {
		const page = await open("full")
		await show(page, <Page moves={new Map([["King Halo", 1]])} />)
		expect(lanes()).toEqual([0, 1, 2, 3])
		const [art, name] = [...row("King Halo").children].slice(1) as HTMLElement[]
		expect([art.style.opacity, name?.style.opacity ?? "0"]).toEqual(["0", "0"])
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
