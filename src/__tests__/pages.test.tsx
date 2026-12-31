// Pages that load on their own (views/lazyPage.ts, views/pages.ts): which address needs
// which, and what a reader sees while one is on its way or when it never comes.
import { Suspense, startTransition } from "react"
import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Link, MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import appSource from "../App.tsx?raw"
import viewsSource from "../views/ApplicationViews.tsx?raw"
import { useLinkedPages } from "../hooks/usePagesAhead"
import { PRERENDER_ROUTES } from "../prerenderRoutes"
import { PageErrorBoundary } from "../views/PageErrorBoundary"
import { latePiece, lazyPage } from "../views/lazyPage"
import * as pages from "../views/pages"

/** A page whose code arrives, or fails, when the test says. */
function controlled(words: string) {
	const answers: Array<{ arrive: () => void; fail: () => void }> = []
	const fetchCode = vi.fn(
		() =>
			new Promise<() => React.ReactElement>((resolve, reject) => {
				answers.push({ arrive: () => resolve(() => <p>{words}</p>), fail: () => reject(new Error("404")) })
			}),
	)
	return { fetchCode, last: () => answers[answers.length - 1] }
}

afterEach(() => vi.restoreAllMocks())

describe("lazyPage", () => {
	it("draws on the first render once its code is here, as hydration needs", async () => {
		const Page = lazyPage("x", async () => () => <p>Here</p>)
		await Page.load()
		// No Suspense above it: a page that still suspended would draw nothing.
		render(<Page />)
		expect(screen.getByText("Here")).toBeInTheDocument()
	})

	it("fetches once however often it is asked", async () => {
		const { fetchCode, last } = controlled("Page")
		const Page = lazyPage("x", fetchCode)
		const first = Page.load()
		void Page.load()
		last().arrive()
		await first
		await Page.load()
		expect(fetchCode).toHaveBeenCalledTimes(1)
	})

	it("fails without retrying in a loop, and fetches again when asked", async () => {
		const { fetchCode, last } = controlled("Page")
		const Page = lazyPage("x", fetchCode)
		const first = Page.load()
		last().fail()
		await expect(first).rejects.toThrow("didn't load")

		vi.spyOn(console, "error").mockImplementation(() => {})
		await act(async () => {
			render(
				<MemoryRouter>
					<PageErrorBoundary>
						<Suspense fallback="Waiting">
							<Page />
						</Suspense>
					</PageErrorBoundary>
				</MemoryRouter>,
			)
		})
		expect(screen.getByRole("heading", { name: "This page didn't load" })).toBeInTheDocument()
		expect(fetchCode).toHaveBeenCalledTimes(1)

		const again = Page.load()
		last().arrive()
		await again
		expect(fetchCode).toHaveBeenCalledTimes(2)
	})
})

describe("moving to a page whose code isn't here", () => {
	function Shell({ Next }: { Next: React.ComponentType }) {
		return (
			<MemoryRouter>
				<Link to="/next">Go</Link>
				<Link to="/">Back</Link>
				<PageErrorBoundary>
					<Suspense fallback="Waiting">
						<Routes>
							<Route path="/" element={<p>First</p>} />
							<Route path="/next" element={<Next />} />
						</Routes>
					</Suspense>
				</PageErrorBoundary>
			</MemoryRouter>
		)
	}
	const go = async (name: string) => {
		await act(async () => {
			startTransition(() => screen.getByRole("link", { name }).click())
		})
	}

	it("keeps the last page up until it is, with no spinner between", async () => {
		// React's own complaints about a wait gone wrong come here.
		const complaints = vi.spyOn(console, "error").mockImplementation(() => {})
		const { fetchCode, last } = controlled("Second")
		render(<Shell Next={lazyPage("x", fetchCode)} />)
		await go("Go")
		expect(screen.getByText("First")).toBeVisible()
		expect(screen.queryByText("Waiting")).toBeNull()
		await act(async () => last().arrive())
		expect(screen.getByText("Second")).toBeInTheDocument()
		expect(screen.queryByText("First")).toBeNull()
		expect(complaints).not.toHaveBeenCalled()
	})

	it("says so in the page's place when it never comes, and the next page still opens", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {})
		const { fetchCode, last } = controlled("Second")
		render(<Shell Next={lazyPage("x", fetchCode)} />)
		await go("Go")
		await act(async () => last().fail())
		expect(screen.getByRole("button", { name: "Reload page" })).toBeInTheDocument()
		await go("Back")
		expect(screen.getByText("First")).toBeInTheDocument()
	})
})

it("PageErrorBoundary leaves any other error to the site's own", () => {
	vi.spyOn(console, "error").mockImplementation(() => {})
	const Broken = () => {
		throw new Error("a bug")
	}
	expect(() =>
		render(
			<MemoryRouter>
				<PageErrorBoundary>
					<Broken />
				</PageErrorBoundary>
			</MemoryRouter>,
		),
	).toThrow("a bug")
})

describe("latePiece", () => {
	it("draws nothing until its code is here, and says when it never comes", async () => {
		const { fetchCode, last } = controlled("Window")
		const Piece = latePiece(fetchCode)
		const onLoadError = vi.fn()
		const { container, unmount } = render(<Piece onLoadError={onLoadError} />)
		expect(container).toBeEmptyDOMElement()
		await act(async () => last().fail())
		expect(container).toBeEmptyDOMElement()
		expect(onLoadError).toHaveBeenCalledTimes(1)
		unmount()

		// Opened again, it asks again.
		render(<Piece onLoadError={onLoadError} />)
		await act(async () => last().arrive())
		expect(screen.getByText("Window")).toBeInTheDocument()
	})
})

describe("the table of pages", () => {
	/** Every `<Route path="…" element={<Page />}>` in the two files, as a full address. */
	const routesIn = (source: string, base: string) =>
		[...source.matchAll(/<Route (?:path="([^"]*)"|index) element=\{<(\w+) \/>\}/g)].map(([, path, name]) => ({
			path: path === undefined ? base : path.startsWith("/") ? path : `${base}/${path}`,
			name,
		}))
	const routes = [...routesIn(appSource, ""), ...routesIn(viewsSource, "/app")].filter(
		({ name }) => !["AppShell", "AppArea", "NotFound", "SharedPlanRoute"].includes(name),
	)

	it("reads every route there is", () => {
		expect(routes).toHaveLength(30)
	})

	it.each(routes)("$path needs $name", ({ path, name }) => {
		const address = path.replace(":gameId", "100101").replace(":publicId", "AbCd1234").replace("/*", "/library")
		const page = pages[name as keyof typeof pages]
		expect(page).toBeDefined()
		expect(pages.pagesFor(address)).toEqual(path.startsWith("/app") ? [pages.AppArea, page] : [page])
	})

	it("knows a shared plan's link, and gives every built page one", () => {
		expect(pages.pagesFor("/app/AbCd1234")).toEqual([pages.AppArea, pages.SharedPlanLanding])
		for (const route of PRERENDER_ROUTES) expect(pages.pagesFor(route)).toHaveLength(route.startsWith("/app") ? 2 : 1)
	})

	it("waits for the page itself only where the first render draws it", () => {
		expect(pages.firstPagesFor("/app/timeline")).toEqual([pages.AppArea])
		expect(pages.firstPagesFor("/app/umas/100101")).toEqual([pages.AppArea, pages.UmaPage])
		expect(pages.firstPagesFor("/faq")).toEqual([pages.Faq])
	})

	it("fetches ahead the open place's pages first, and never the staff's", () => {
		const after = pages.pagesAfter("/app/pvp")
		expect(after.slice(0, 2)).toEqual([pages.PvpGuidePage, pages.TeamTrialsPage])
		expect(after).toContain(pages.Timeline)
		expect(after).not.toContain(pages.AdminPanel)
		expect(pages.pagesAfter("/faq")).toEqual([pages.AppArea, pages.CaratCalculator, pages.Timeline])
	})
})

describe("useLinkedPages", () => {
	function Links() {
		useLinkedPages()
		return (
			<>
				<a href="/app/rankings">
					<span>Rankings</span>
				</a>
				<a href="https://elsewhere.example/app/pvp">Elsewhere</a>
			</>
		)
	}

	it("fetches the page behind a link of ours that is pointed at", async () => {
		const ours = vi.spyOn(pages.RankingsPage, "load").mockResolvedValue()
		const frame = vi.spyOn(pages.AppArea, "load").mockResolvedValue()
		const theirs = vi.spyOn(pages.PvpGuidePage, "load").mockResolvedValue()
		render(<Links />)
		await userEvent.hover(screen.getByText("Rankings"))
		await userEvent.hover(screen.getByText("Elsewhere"))
		expect(ours).toHaveBeenCalled()
		expect(frame).toHaveBeenCalled()
		expect(theirs).not.toHaveBeenCalled()
	})
})
