/**
 * The line under the bar while a pressed page is on its way (navbar/PageLine.tsx),
 * on the site's own router (views/SiteRouter.tsx).
 */
import { act, render, screen } from "@testing-library/react"
import { Suspense } from "react"
import { Link, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { OguriLoading } from "../components/OguriLoading"
import { PAGE_LINE_AFTER_MS, PageLine } from "../components/navbar/PageLine"
import { watchPageWait } from "../services/pageWait"
import { PageErrorBoundary } from "../views/PageErrorBoundary"
import { SiteRouter } from "../views/SiteRouter"
import { lazyPage } from "../views/lazyPage"

/** A page whose code comes, or doesn't, when the test says. */
function heldPage(name: string) {
	let arrive = () => {}
	let fail = () => {}
	const Page = lazyPage(name, () => new Promise<React.ComponentType>((resolve, reject) => {
		arrive = () => resolve(() => <p>{name}</p>)
		fail = () => reject(new Error("no such file"))
	}))
	return { Page, arrive: () => arrive(), fail: () => fail() }
}

function open(pages: Record<string, React.ComponentType>) {
	return render(
		<SiteRouter>
			<PageLine />
			<Link to="/">first link</Link>
			{Object.keys(pages).map((path) => <Link key={path} to={path}>{path}</Link>)}
			<PageErrorBoundary>
				<Suspense fallback="Waiting">
					<Routes>
						<Route path="/" element={<p>first</p>} />
						{Object.entries(pages).map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
					</Routes>
				</Suspense>
			</PageErrorBoundary>
		</SiteRouter>,
	)
}

/** The sign, or null: hidden, it isn't there for anybody. */
const line = () => screen.queryByRole("status")
const press = (name: string) => act(async () => screen.getByRole("link", { name }).click())
const after = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
	vi.useFakeTimers()
	window.history.replaceState(null, "", "/")
})
afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
	window.history.replaceState(null, "", "/")
})

describe("a page on its way", () => {
	it("gets a line after half a second, which goes with the page's arrival", async () => {
		const held = heldPage("second")
		open({ "/second": held.Page })
		expect(line()).toBeNull()
		await press("/second")
		await after(PAGE_LINE_AFTER_MS - 1)
		expect(line()).toBeNull()
		await after(1)
		expect(line()).toHaveTextContent("Loading the page")
		expect(screen.getByText("first")).toBeInTheDocument()
		await act(async () => held.arrive())
		expect(screen.getByText("second")).toBeInTheDocument()
		expect(line()).toBeNull()
		// And nothing is left running.
		await after(PAGE_LINE_AFTER_MS * 2)
		expect(line()).toBeNull()
	})

	it("gets none when it is there sooner", async () => {
		const held = heldPage("second")
		open({ "/second": held.Page })
		await press("/second")
		await after(PAGE_LINE_AFTER_MS - 100)
		await act(async () => held.arrive())
		expect(screen.getByText("second")).toBeInTheDocument()
		await after(PAGE_LINE_AFTER_MS)
		expect(line()).toBeNull()
	})

	it("counts from the first press when another one follows", async () => {
		const [second, third] = [heldPage("second"), heldPage("third")]
		open({ "/second": second.Page, "/third": third.Page })
		await press("/second")
		await after(PAGE_LINE_AFTER_MS - 100)
		await press("/third")
		await after(100)
		expect(line()).not.toBeNull()
		// The page nobody waits for any more.
		await act(async () => second.arrive())
		expect(line()).not.toBeNull()
		await act(async () => third.arrive())
		expect(screen.getByText("third")).toBeInTheDocument()
		expect(line()).toBeNull()
	})

	it("loses it when the reader goes back to where they are", async () => {
		open({ "/second": heldPage("second").Page })
		await press("/second")
		await after(PAGE_LINE_AFTER_MS)
		expect(line()).not.toBeNull()
		await press("first link")
		expect(line()).toBeNull()
		expect(screen.getByText("first")).toBeInTheDocument()
	})

	it("loses it when the page's code never comes", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {})
		const held = heldPage("second")
		open({ "/second": held.Page })
		await press("/second")
		await after(PAGE_LINE_AFTER_MS)
		await act(async () => held.fail())
		expect(screen.getByRole("button", { name: "Reload page" })).toBeInTheDocument()
		expect(line()).toBeNull()
	})
})

describe("beside a page's loader", () => {
	/** The sign alone: the loader is a status too. */
	const line = () => screen.queryByText("Loading the page", { ignore: "[aria-hidden] *" })
	const Site = ({ isLoading, Page }: { isLoading: boolean; Page: React.ComponentType }) => (
		<SiteRouter>
			<PageLine />
			<Link to="/second">/second</Link>
			<Suspense>
				<Routes>
					<Route path="/" element={isLoading ? <OguriLoading in="page">Loading her</OguriLoading> : <p>first</p>} />
					<Route path="/second" element={<Page />} />
				</Routes>
			</Suspense>
		</SiteRouter>
	)

	it("there is no line until she is gone from the page being left", async () => {
		const held = heldPage("second")
		const site = render(<Site isLoading Page={held.Page} />)
		await press("/second")
		await after(PAGE_LINE_AFTER_MS * 2)
		expect(line()).toBeNull()
		await act(async () => site.rerender(<Site isLoading={false} Page={held.Page} />))
		expect(line()).not.toBeNull()
		await act(async () => held.arrive())
		expect(screen.getByText("second")).toBeInTheDocument()
		expect(line()).toBeNull()
	})

	it("the line gives way to the new page's own", async () => {
		const held = heldPage("second")
		const Loads = () => <><held.Page /><OguriLoading in="page">Loading her</OguriLoading></>
		render(<Site isLoading={false} Page={Loads} />)
		await press("/second")
		await after(PAGE_LINE_AFTER_MS)
		expect(line()).not.toBeNull()
		await act(async () => held.arrive())
		expect(screen.getByText("Loading her")).toBeInTheDocument()
		expect(line()).toBeNull()
	})
})

it("a change of the address on the same page is no wait", async () => {
	const waits: boolean[] = []
	const stop = watchPageWait(({ isWaiting }) => waits.push(isWaiting))
	render(<SiteRouter><Link to="/?view=other">other view</Link></SiteRouter>)
	await press("other view")
	expect(window.location.search).toBe("?view=other")
	expect(waits).toEqual([false])
	stop()
})
