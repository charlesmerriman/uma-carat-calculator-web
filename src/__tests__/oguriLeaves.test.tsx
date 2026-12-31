/**
 * The loader leaving (motion/oguriLeaves.ts). The test DOM can't animate or lay
 * out, so both are stand-ins; what is pinned is when she goes, and that the page
 * is right without her.
 */
import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { OguriSpinner } from "../components/OguriSpinner"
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

// Fetched on demand in the app; here first, so a busy machine can't be late with one.
beforeAll(() => import("../motion/oguriLeaves"))

beforeEach(() => {
	runs = []
	Element.prototype.animate = function (keyframes) {
		let settle: { resolve: () => void; reject: (reason: Error) => void }
		const finished = new Promise<void>((resolve, reject) => { settle = { resolve, reject } })
		finished.catch(() => {})
		const run: Run = { element: this, keyframes: keyframes as Keyframe[], progress: 0, end: () => settle.resolve() }
		runs.push(run)
		return { finished, cancel: () => settle.reject(new Error("cancelled")), effect: { getComputedTiming: () => ({ progress: run.progress }) } } as unknown as Animation
	}
	Element.prototype.getAnimations = () => []
})
afterEach(() => {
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
	/** `loading` draws the loader; `ready` is whether this is a page she leaves for. */
	const Page = ({ loading, ready, code = true }: { loading: boolean; ready: boolean; code?: boolean }) => {
		const oguri = useOguriLeaves(ready)
		if (loading) return <div><OguriSpinner ref={oguri.loader} /></div>
		return code ? <p>The page</p> : <p><OguriSpinner ref={oguri.next} /></p>
	}
	const leaving = () => document.querySelectorAll(".oguri-leaves")
	beforeEach(() => {
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 80, 80))
	})
	const load = async () => {
		const page = render(<Page loading ready={false} />)
		await settled()
		return page
	}

	it("hops off once a session, over a page that is there, and clears up after herself", async () => {
		setMotionMode("full")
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
	})

	it("doesn't for an error, nor for the page after one the reader left while it loaded", async () => {
		setMotionMode("full")
		const page = await load()
		page.rerender(<Page loading={false} ready={false} />)
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
		// And the session's one hop is still to come.
		expect(mayLeave()).toBe(true)
	})

	it("doesn't when the page's code is still on its way, with a second loader up", async () => {
		setMotionMode("full")
		const page = await load()
		page.rerender(<Page loading={false} ready code={false} />)
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
	})

	it("vanishes as she always did on Some", async () => {
		const page = await load()
		page.rerender(<Page loading={false} ready />)
		expect(leaving()).toHaveLength(0)
	})
})
