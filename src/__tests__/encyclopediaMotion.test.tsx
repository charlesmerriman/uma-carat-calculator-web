/**
 * When an Encyclopedia tile flies into its page and home again, and when an uma
 * comes up into her frame (motion/library/). The test DOM can't animate, lay out
 * or navigate, so all three are stand-ins; what is pinned is which plays, and that
 * the page is whole without it.
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Link, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { useTilesDrawn, useUmaArrival } from "../hooks/useEncyclopediaMotion"
import { forgetMotionMode, setMotionMode, type MotionMode } from "../services/motionStore"

interface Run {
	element: Element
	end: () => void
}
let runs: Run[] = []
let navigation: EventTarget
const HER = "/app/umas/100101"

// The code comes with the first Encyclopedia page that is opened, and stays.
beforeAll(async () => {
	setMotionMode("full")
	const { unmount } = render(<MemoryRouter><List /></MemoryRouter>)
	await act(async () => { await import("../motion/library/pages") })
	unmount()
})

beforeEach(() => {
	runs = []
	pictures = true
	navigation = new EventTarget()
	vi.stubGlobal("navigation", navigation)
	Element.prototype.animate = function () {
		let settle: { resolve: () => void; reject: (reason: Error) => void }
		const finished = new Promise<void>((resolve, reject) => { settle = { resolve, reject } })
		finished.catch(() => {})
		runs.push({ element: this, end: () => settle.resolve() })
		return { finished, cancel: () => settle.reject(new Error("cancelled")) } as unknown as Animation
	}
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 100))
	HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(HTMLImageElement.prototype, "decode")
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	localStorage.clear()
	sessionStorage.clear()
	history.replaceState(null, "", "/")
	forgetMotionMode()
})

/** The browser's address and its `navigate`, which the test's router has neither of. */
function Address() {
	history.replaceState(null, "", useLocation().pathname)
	return null
}
const going = (path: string) => () => {
	navigation.dispatchEvent(Object.assign(new Event("navigate"), { navigationType: "push", destination: { url: new URL(path, location.origin).href } }))
}

function List() {
	useTilesDrawn()
	return (
		<div className="enc-listwrap"><ul className="enc-grid">
			<li><Link to={HER} onClick={going(HER)} className="enc-tile"><span className="uma-frame enc-tile__art"><img alt="" /></span><span className="enc-tile__silk" />Her tile</Link></li>
		</ul></div>
	)
}
/** Not every uma has a picture yet: her frame is drawn empty. */
let pictures = true
function Page() {
	useUmaArrival(1)
	return (
		<article className="enc-page">
			<Link to="/app/umas" onClick={going("/app/umas")}>Umas</Link>
			<Link to="/app" onClick={going("/app")}>Calculator</Link>
			<Link to="/" onClick={going("/")}>Home</Link>
			<header className="enc-hero">
				<span className="enc-hero__field"><i /><i /></span>
				<div className="enc-hero__artbox"><span data-testid="her" className="uma-frame">{pictures && <><img alt="Her" /><img alt="" /></>}</span></div>
				<div className="enc-hero__tags"><span className="enc-stars">★★★</span></div>
			</header>
		</article>
	)
}
/** Past the frame a landing waits for, and the on-demand import. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))

async function open(at: string, mode: MotionMode = "full") {
	setMotionMode(mode)
	render(
		<MemoryRouter initialEntries={[at]}>
			<Address />
			<Routes>
				<Route path="/app/umas" element={<List />} />
				<Route path={HER} element={<Page />} />
				<Route path="/app?" element={<p>Another page</p>} />
				<Route path="/app/rankings" element={<Link to={HER} onClick={going(HER)}>Her rank</Link>} />
			</Routes>
		</MemoryRouter>
	)
	await settled()
}
/** Everything has played, and the frames after it in which the copies go. */
const ended = async () => {
	await act(async () => runs.forEach((run) => run.end()))
	await settled()
}
/** A finger's or a mouse's focus, which the test DOM can't tell from a keyboard's. */
const letItLookLikeAMouse = (link: HTMLElement) => vi.spyOn(link, "matches").mockReturnValue(false)
/** What lies over the page. */
const copies = () => [...document.body.querySelectorAll("[aria-hidden=true]")].map((copy) => copy.className)

describe("a tile and its page", () => {
	it("flies in from the tile that was pressed, and home again, and clears up", async () => {
		await open("/app/umas")
		expect(runs).toEqual([])
		fireEvent.click(screen.getByText("Her tile"))
		expect(copies()).toEqual(["uma-frame enc-tile__art"])
		await settled()
		expect(copies()).toEqual(["uma-frame enc-tile__art", "enc-hero"])
		// The page is whole under it, and she doesn't also come up in her frame.
		expect(screen.getByAltText("Her")).toBeTruthy()
		expect(document.querySelector(".uma-peek")).toBeNull()
		await ended()
		expect(copies()).toEqual([])

		fireEvent.click(screen.getByText("Umas"))
		expect(copies()).toEqual(["uma-frame", "enc-hero"])
		await settled()
		expect(copies()).toEqual(["uma-frame", "enc-hero"])
		await ended()
		expect(copies()).toEqual([])
	})

	it("measures nothing once React is changing the page", async () => {
		await open("/app/umas")
		const link = screen.getByText("Her tile")
		link.focus()
		letItLookLikeAMouse(link)
		const asked: string[] = []
		const height = window.innerHeight
		// So that it is put back afterwards.
		vi.stubGlobal("innerHeight", height)
		Object.defineProperty(window, "innerHeight", { configurable: true, get: () => (asked.push(link.isConnected ? "before" : "during"), height) })
		const lifted = vi.spyOn(document.body, "append").mockImplementationOnce((...pieces) => {
			asked.push("lifted")
			document.body.appendChild(pieces[0] as Node)
		})
		fireEvent.click(link)
		expect(lifted).toHaveBeenCalled()
		expect(asked).toEqual(["before", "lifted"])
		await settled()
		await ended()
	})

	it.each(["none", "some", "full"] as const)("lets go of the pressed link before its page goes on %s", async (mode) => {
		await open("/app/umas", mode)
		const link = screen.getByText("Her tile")
		letItLookLikeAMouse(link)
		link.focus()
		const blur = vi.spyOn(link, "blur")
		fireEvent.click(link)
		expect(blur).toHaveBeenCalledOnce()
		expect(document.activeElement).toBe(document.body)
		// What flies on Full, or it would still be in the air for the next test.
		await settled()
		await ended()
	})

	it("leaves a keyboard's focus where it shows", async () => {
		await open("/app/umas", "some")
		const link = screen.getByText("Her tile")
		link.focus()
		vi.spyOn(link, "matches").mockImplementation((css) => css === ":focus-visible")
		const blur = vi.spyOn(link, "blur")
		fireEvent.click(link)
		expect(blur).not.toHaveBeenCalled()
	})

	it.each(["Calculator", "Home"])("leaves the focus alone on the way to %s", async (place) => {
		await open(HER, "some")
		const link = screen.getByText(place)
		letItLookLikeAMouse(link)
		link.focus()
		const blur = vi.spyOn(link, "blur")
		fireEvent.click(link)
		expect(blur).not.toHaveBeenCalled()
	})

	it("stays out of it when the tile isn't in the window", async () => {
		vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(new DOMRect(10, 5000, 100, 100))
		await open("/app/umas")
		fireEvent.click(screen.getByText("Her tile"))
		await settled()
		expect(copies()).toEqual([])
	})

	it("lands at once for the next press", async () => {
		await open("/app/umas")
		fireEvent.click(screen.getByText("Her tile"))
		await settled()
		fireEvent.pointerDown(document.body)
		expect(copies()).toEqual([])
	})

	// Their addresses are the start of hers, as her list's is.
	it.each(["Calculator", "Home"])("leaves nothing of her over %s", async (place) => {
		await open("/app/umas")
		fireEvent.click(screen.getByText("Her tile"))
		await settled()
		await ended()
		fireEvent.click(screen.getByText(place))
		expect(screen.getByText("Another page")).toBeTruthy()
		expect(copies()).toEqual([])
	})

	it.each(["none", "some"] as const)("changes at once on %s", async (mode) => {
		await open("/app/umas", mode)
		fireEvent.click(screen.getByText("Her tile"))
		await settled()
		expect(copies()).toEqual([])
		expect(runs).toEqual([])
	})
})

describe("an uma's own page", () => {
	const rises = () => document.querySelectorAll(".uma-peek")

	it("has her in place when it was opened by its address", async () => {
		await open(HER)
		expect(runs).toEqual([])
		expect(rises()).toHaveLength(0)
	})

	it("brings her up when a link opened it and there was no tile, once a session", async () => {
		await open("/app/rankings")
		fireEvent.click(screen.getByText("Her rank"))
		await settled()
		expect(rises()).toHaveLength(2)
		await ended()
		expect(rises()).toHaveLength(0)
		expect(sessionStorage.getItem(`uma-rose:${HER}`)).toBe("1")
	})

	it("has her duck for a press on her", async () => {
		await open(HER)
		fireEvent.click(screen.getByTestId("her"))
		await settled()
		expect(rises()).toHaveLength(2)
		await ended()
		expect(rises()).toHaveLength(0)
	})

	it("leaves her frame and her stars alone when she has no picture", async () => {
		pictures = false
		await open("/app/rankings")
		fireEvent.click(screen.getByText("Her rank"))
		await settled()
		fireEvent.click(screen.getByTestId("her"))
		await settled()
		expect(runs).toEqual([])
		expect(copies()).toEqual([])
	})
})
