/**
 * The loader leaving (motion/oguriLeaves.ts). The test DOM can't animate or lay
 * out, so both are stand-ins; what is pinned is when she goes, and that the page
 * is right without her.
 */
import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { OguriLoading } from "../components/OguriLoading"
import { useOguriLeaves } from "../hooks/useOguriLeaves"
import { mayLeave } from "../motion/oguriLeaves"
import { forgetMotionMode, setMotionMode } from "../services/motionStore"

interface Run {
	element: Element
	keyframes: Keyframe[]
	progress: number
	end: () => void
}
let runs: Run[] = []
let up = 1000

// Fetched on demand in the app; here first, so a busy machine can't be late with one.
beforeAll(() => import("../motion/oguriLeaves"))

beforeEach(() => {
	runs = []
	up = 1000
	Element.prototype.animate = function (keyframes) {
		let settle: { resolve: () => void; reject: (reason: Error) => void }
		const finished = new Promise<void>((resolve, reject) => { settle = { resolve, reject } })
		finished.catch(() => {})
		const run: Run = { element: this, keyframes: keyframes as Keyframe[], progress: 0, end: () => settle.resolve() }
		runs.push(run)
		return { finished, cancel: () => settle.reject(new Error("cancelled")), effect: { getComputedTiming: () => ({ progress: run.progress }) } } as unknown as Animation
	}
	// Her spin: she has been up for `up` ms.
	Element.prototype.getAnimations = () => [{ startTime: performance.now() - up, effect: { getComputedTiming: () => ({ duration: 2000 }) } }] as unknown as Animation[]
})
afterEach(() => {
	// One still on her way when a test ended.
	document.querySelectorAll(".oguri-leaves").forEach((left) => left.remove())
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getAnimations")
	vi.restoreAllMocks()
	localStorage.clear()
	sessionStorage.clear()
	forgetMotionMode()
})

/** Past the on-demand import and the frame an animation waits for. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))

describe("the loader leaving", () => {
	/** `loading` draws the loader; `ready` is the content being there; `code` false is a page with a wait of its own. */
	const Page = ({ loading, ready, code = true, place = "planner" }: { loading: boolean; ready: boolean; code?: boolean; place?: string }) => {
		const oguri = useOguriLeaves(place, ready)
		if (loading) return <OguriLoading in="page" ref={oguri}>Loading</OguriLoading>
		return code ? <p>The page</p> : <div><OguriLoading in="page">Loading its own</OguriLoading></div>
	}
	const leaving = () => document.querySelectorAll(".oguri-leaves")
	beforeEach(() => {
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 80, 80))
	})
	const load = async (place?: string) => {
		const page = render(<Page loading ready={false} place={place} />)
		await settled()
		return page
	}

	it("hops off once a session for each place, over a page that is there, and clears up after herself", async () => {
		setMotionMode("normal")
		const first = await load()
		first.rerender(<Page loading={false} ready />)
		expect(screen.getByText("The page")).toBeTruthy()
		expect(leaving()).toHaveLength(1)
		expect((leaving()[0] as HTMLElement).inert).toBe(true)
		await act(async () => runs.forEach((run) => run.end()))
		expect(leaving()).toHaveLength(0)
		first.unmount()
		const second = await load()
		second.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
		second.unmount()
		const elsewhere = await load("timeline")
		elsewhere.rerender(<Page loading={false} ready place="timeline" />)
		expect(leaving()).toHaveLength(1)
	})

	it("doesn't when she was hardly seen, and keeps the place's hop for later", async () => {
		setMotionMode("normal")
		up = 390
		const page = await load()
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
		expect(mayLeave("planner")).toBe(true)
	})

	it("doesn't from under the screen, where PvP's part begins on a phone, and keeps the place's hop", async () => {
		setMotionMode("normal")
		vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(new DOMRect(100, window.innerHeight + 40, 80, 80))
		const page = await load()
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
		expect(mayLeave("planner")).toBe(true)
	})

	it("doesn't for an error, nor for the page after one the reader left while it loaded", async () => {
		setMotionMode("normal")
		const page = await load()
		page.rerender(<Page loading={false} ready={false} />)
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
		// And the session's one hop is still to come.
		expect(mayLeave("planner")).toBe(true)
	})

	it("doesn't when the page has a wait of its own, with a second loader up", async () => {
		setMotionMode("normal")
		const page = await load()
		page.rerender(<Page loading={false} ready code={false} />)
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
	})

	it("vanishes on None", async () => {
		const page = await load()
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
	})

	it("leaves the second loader of one wait the first one's turn", () => {
		const spin = { startTime: performance.now() - 700, effect: { getComputedTiming: () => ({ duration: 2000 }) } }
		const next = { startTime: null as number | null, effect: spin.effect }
		Element.prototype.getAnimations = function () {
			return [this.closest("div:has(> [data-oguri-page])")?.id === "second" ? next : spin] as unknown as Animation[]
		}
		const page = render(<div id="first" key="first"><OguriLoading in="page">One</OguriLoading></div>)
		page.rerender(<div id="second" key="second"><OguriLoading in="page">Two</OguriLoading></div>)
		expect(next.startTime).toBe(spin.startTime)
	})

	it("has a carrot after some seconds on Max only, and takes it along", async () => {
		up = 4200
		setMotionMode("max")
		await import("../motion/max/oguriEats")
		const page = await load()
		// The code is drawn with as that wait ends, and her own begins.
		await settled()
		expect(document.querySelector("[data-oguri-page] .oguri-eats")).toBeTruthy()
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(1)
		expect(document.querySelector(".oguri-leaves .oguri-eats")).toBeTruthy()
		page.unmount()

		setMotionMode("normal")
		await load()
		await settled()
		expect(document.querySelector("[data-oguri-page] .oguri-eats")).toBeNull()
	})
})
