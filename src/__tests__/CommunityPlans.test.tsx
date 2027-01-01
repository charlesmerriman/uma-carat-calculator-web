/**
 * Community plans (/app/plans): the list, its sort and filters in the
 * address, a row as a link, a plan's own page (/app/plans/<id>) and the way back
 * from it, "Add to my plan", the posted income, the copy's two paths, and the
 * early access gate.
 *
 * The routes are mocked; their rules are tested in the API
 * (test_plan_gallery.py, test_gallery_plan_posts.py). The copy itself is the
 * provider's (sharedPlanProvider.test.tsx covers the shared body); here only
 * what the page decides.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { REMEMBER_KEY } from "../utils/planFeedView"
import { CommunityPlansPage } from "../components/community-plans/CommunityPlansPage"
import { PlanPostPage } from "../components/community-plans/PlanPostPage"
import { useScrollReset } from "../hooks/useScrollReset"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { CalculatorContext } from "../services/CalculatorContext"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import {
	galleryCommentsFetch,
	galleryPostFetch,
	galleryPostSave,
	galleryPostSetLevel,
	galleryPostSetSticker,
	galleryPostTakeDown,
	galleryView,
	galleryVote,
	planFeedFetch,
	planPostCopy,
} from "../services/galleryFetchCalls"
import { toast } from "sonner"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { readView, writeView } from "../utils/planFeedView"
import { cardHref, umaHref } from "../utils/encyclopediaRoutes"
import type { AnniversaryEvent, BannerStepUp, BannerSupport, BannerUma, CalculatorContextType, Plan, UserPlannedBanner } from "../types"
import type { PlanFeed, PlanPost, PlanPostRow } from "../types/gallery"

vi.mock("../services/galleryFetchCalls", async () => {
	const actual = await vi.importActual<typeof import("../services/galleryFetchCalls")>("../services/galleryFetchCalls")
	return {
		...actual,
		planFeedFetch: vi.fn(),
		planPostCopy: vi.fn(),
		galleryPostFetch: vi.fn(),
		galleryPostSave: vi.fn(),
		galleryPostSetLevel: vi.fn(),
		galleryPostSetSticker: vi.fn(),
		galleryPostTakeDown: vi.fn(),
		galleryVote: vi.fn(),
		galleryView: vi.fn(),
		galleryCommentsFetch: vi.fn(),
	}
})
// The projection has its own tests; here it only has to reach the rows.
vi.mock("../hooks/useBannerResources", async () => {
	const { EMPTY_BANNER_RESOURCES } = await import("../hooks/bannerResources")
	return {
		useBannerProjection: ({ userPlannedBannerData }: { userPlannedBannerData: unknown[] }) => ({
			rows: userPlannedBannerData.map(() => ({ ...EMPTY_BANNER_RESOURCES, maxPossiblePulls: 300 })),
			pullSources: { tickets: true, paid: true },
			now: new Date(),
		}),
	}
})
// A stand-in engine whose answer depends on the stats it is handed, so a
// test can tell the author's posted ranks from the viewer's own.
const engine = vi.hoisted(() => vi.fn())
vi.mock("../hooks/useAverageMonthlyIncome", () => ({ useAverageMonthlyIncome: engine }))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

// Midday UTC, so the calendar dates hold in any test time zone. "Today" is
// 2026-10-18: the uma and support banners are ahead, ENDED has closed.
const timeline = (start: string, end: string) => ({ start_date: `${start}T12:00:00Z`, end_date: `${end}T12:00:00Z` })
const UMA_BANNER = {
	id: 100, name: "Kitasan Black banner", banner_timeline: timeline("2026-10-14", "2026-10-30"),
	umas: [{ id: 41, name: "Kitasan Black", image: "/k.png", portrait: "/kp.png", game_id: 106801 }],
} as unknown as BannerUma
const ENDED = {
	id: 101, name: "Old banner", banner_timeline: timeline("2026-09-01", "2026-09-10"),
	umas: [{ id: 42, name: "Old Uma", image: "/o.png", portrait: "/op.png" }],
} as unknown as BannerUma
const SUPPORT_BANNER = {
	id: 300, name: "Satono support banner", banner_timeline: timeline("2026-10-20", "2026-11-01"),
	support_cards: [{ id: 7, name: "Satono Diamond", image: "/s.png", game_id: 30028 }],
} as unknown as BannerSupport

const FILTERS: PlanFeed["filters"] = {
	spend_stops: [0, 100, 1000, 10000],
	sweat: [{ value: "casual", label: "Casual" }, { value: "comp", label: "Comp" }],
	stickers: [{ value: "advice", label: "Advice Wanted" }, { value: "plan_guide", label: "Guide" }, { value: "oshi", label: "Oshi Player" }],
	strategies: [
		{ value: "front", label: "Front" }, { value: "pace", label: "Pace" },
		{ value: "late", label: "Late" }, { value: "end", label: "End" },
	],
	ranges: [{ value: 7, label: "Grand Masters" }],
}

const poster = (style: "ssr" | null = null, tier: string | null = null) => ({
	display_name: style ? "MooncakeMile" : "NightRacer", portrait: null, portrait_layers: null, tier_name: tier, gallery_style: style,
})

function row(publicId: string, extra: Partial<PlanPostRow> = {}): PlanPostRow {
	return {
		public_id: publicId,
		kind: "plan",
		caption: `Plan ${publicId}`,
		published_at: "2026-10-12T00:00:00Z",
		content_updated_at: "2026-10-12T00:00:00Z",
		is_mine: false,
		stats: { views: 310, score: 41, comments: 12, copies: 48 },
		my_vote: "none",
		poster: poster(),
		plan: {
			row_count: 3, pull_count: 1200, step_count: 0, has_notes: true, has_income: false,
			lead: [{ banner_uma: 100, banner_support: null, banner_step_up: null }],
		},
		yearly_spend: 1200,
		sweat: "casual",
		strategies: ["pace"],
		range: { id: 7, label: "Grand Masters" },
		...extra,
	}
}

function full(publicId: string, extra: Partial<PlanPost> = {}): PlanPost {
	return {
		...row(publicId),
		strategy: "Free carats only.",
		hidden: false,
		rows: [
			{ banner_uma: 100, banner_support: null, banner_step_up: null, number_of_pulls: 1000, reserved_copies: 0, note: "Spark her" },
			{ banner_uma: null, banner_support: 300, banner_step_up: null, number_of_pulls: 200, reserved_copies: 0 },
			{ banner_uma: 101, banner_support: null, banner_step_up: null, number_of_pulls: 0, reserved_copies: 0 },
		],
		income: null,
		...extra,
	}
}

const feed = (results: PlanPostRow[], extra: Partial<PlanFeed> = {}): PlanFeed => ({
	count: results.length, sort: "top", window: "week", limit: 20, has_more: false, results, filters: FILTERS, ...extra,
})

const plan = (id: number): Plan => ({ id, public_id: `Plan${id}xx`, name: `Plan ${id}`, is_active: id === 1, updated_at: "2026-10-01T00:00:00Z" })

function authValue(earlyAccess = true): AuthContextType {
	return {
		isLoggedIn: true,
		status: "ready",
		account: { display_name: "Me", early_access: earlyAccess, oshis: [], oshi_slots: 1, oshi_uma_ids: [], highest_limits: { plans: 60 } } as unknown as AuthContextType["account"],
		isSupporter: earlyAccess,
		refresh: vi.fn(),
		signOut: vi.fn(),
	}
}

/** Where the router is, so a test can see what the page wrote to the address, with the browser's Back beside it. */
function Address() {
	const location = useLocation()
	const navigate = useNavigate()
	// As App has it: the scroll comes back with the list.
	useScrollReset()
	return (
		<>
			<output data-testid="address">{`${location.pathname}${location.search}`}</output>
			<button type="button" onClick={() => void navigate(-1)}>Browser back</button>
		</>
	)
}

function renderPage({ url = "/app/plans", context = {}, earlyAccess = true }: {
	url?: string
	context?: Partial<CalculatorContextType>
	earlyAccess?: boolean
} = {}) {
	const value = {
		umaBannerData: [UMA_BANNER, ENDED],
		supportBannerData: [SUPPORT_BANNER],
		stepUpBannerData: [],
		scenarioData: [],
		anniversaryEventData: [],
		plans: [plan(1)],
		activePlanId: 1,
		isPlanBusy: false,
		userPlannedBannerData: [],
		userPlannedPurchaseData: [],
		stagedBanners: [],
		setStagedBanners: vi.fn(),
		userStatsData: { ...DEFAULT_GUEST_STATS, club_rank: 9 },
		clubRankData: [{ id: 3, name: "A", income_amount: 0 }, { id: 9, name: "SS", income_amount: 0 }],
		teamTrialsRankData: [],
		championsMeetingRankData: [],
		leagueOfHeroesRankData: [],
		incomeLedger: [],
		fullIncomeLedger: [],
		careerPeriods: [],
		calculationConstants: {
			misc_earnings_monthly: 1500, monthly_shop_uma_tickets: 4, monthly_shop_uma_tickets_max: 5,
			monthly_shop_support_tickets: 4, monthly_shop_support_tickets_max: 5,
		},
		copyPostedPlan: vi.fn().mockResolvedValue(true),
		deletePlan: vi.fn().mockResolvedValue(true),
		notePlanPostLevel: vi.fn(),
		...context,
	} as unknown as CalculatorContextType
	render(
		<AuthContext.Provider value={authValue(earlyAccess)}>
			<CalculatorContext.Provider value={value}>
				<TestQueryProvider>
					<MemoryRouter initialEntries={[url]}>
						<Routes>
							<Route path="/app/plans" element={<CommunityPlansPage />} />
							<Route path="/app/plans/:publicId" element={<PlanPostPage />} />
							<Route path="/app" element={<p>The calculator</p>} />
						</Routes>
						<Address />
					</MemoryRouter>
				</TestQueryProvider>
			</CalculatorContext.Provider>
		</AuthContext.Provider>
	)
	return value
}

const rowOf = (caption: string) => screen.getByRole("link", { name: caption }).closest("li") as HTMLElement
/** The plan's own page, once the plan is on it. */
const planPage = () => screen.findByRole("article")
const lastFeedCall = () => vi.mocked(planFeedFetch).mock.calls.at(-1)?.[0]

beforeEach(() => {
	vi.clearAllMocks()
	window.localStorage.clear()
	vi.useFakeTimers({ toFake: ["Date"] })
	vi.setSystemTime(new Date("2026-10-18T12:00:00Z"))
	vi.mocked(planFeedFetch).mockImplementation(() => json(feed([row("P1"), row("P2", { poster: poster("ssr", "Senior Class") })])))
	vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id)))
	vi.mocked(galleryCommentsFetch).mockImplementation(() => json({ page: 1, has_more: false, results: [] }))
	engine.mockImplementation(({ userStatsData }: { userStatsData: { club_rank: number } | null }) => ({
		carats: (userStatsData?.club_rank ?? 0) * 1000, umaTickets: 1, supportTickets: 2, ssrShards: 3, srShards: 4,
	}))
})

afterEach(() => {
	vi.useRealTimers()
})

describe("a link to one comment (the bell's rows)", () => {
	it.each([
		["the plan's page", "/app/plans/P2?comment=9"],
		["the address from before it, which the bell's rows still use", "/app/plans?post=P2&comment=9"],
	])("opens the plan at the comment from %s, then drops it from the address", async (_name, url) => {
		// The list puts the last view back in its address, and none of that may reach the plan's.
		window.localStorage.setItem(REMEMBER_KEY, "sort=new")
		vi.mocked(galleryCommentsFetch).mockImplementation(() =>
			json({
				count: 1, page: 1, has_more: false,
				results: [{
					id: 9, state: "visible", body: "Linked here", created_at: "2026-10-11T00:00:00Z", edited: false,
					earlier_version: false, is_author: false, is_mine: false, poster: poster(), score: 0, my_vote: "none", replies: [],
				}],
			})
		)
		renderPage({ url })
		const comment = (await screen.findByText("Linked here")).closest("[data-comment-id]")
		await waitFor(() => expect(comment).toHaveFocus())
		expect(comment).toHaveClass("comment-item--marked")
		// Waited for: the address is cleaned in its own step, which can land after the focus.
		await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/app/plans/P2"))
	})
})

describe("the header", () => {
	it("links your posts and your saved ones", async () => {
		renderPage()
		expect(await screen.findByRole("link", { name: "Your Posts" })).toHaveAttribute("href", "/app/posts")
		expect(screen.getByRole("link", { name: "Saved" })).toHaveAttribute("href", "/app/posts?tab=saved")
	})
})

describe("open to everyone", () => {
	it("lists the plans without early access (the opening release, 2026-11-30)", async () => {
		renderPage({ earlyAccess: false })
		expect(await waitFor(() => rowOf("Plan P1"))).toBeInTheDocument()
		expect(planFeedFetch).toHaveBeenCalled()
		expect(screen.queryByText(/Patreon supporters/i)).toBeNull()
	})
})

describe("the list", () => {
	it("draws each row from the feed and the catalogue", async () => {
		renderPage()
		const first = await waitFor(() => rowOf("Plan P1"))
		expect(within(first).getByText("NightRacer")).toBeInTheDocument()
		// Chips, worded by the feed's filter block.
		for (const chip of ["$1,200 a year", "Casual", "Pace", "Up to Grand Masters", "Notes"]) {
			expect(within(first).getByText(chip)).toBeInTheDocument()
		}
		expect(within(first).queryByText("Income")).toBeNull()
		// The lead banner's uma, from the catalogue by id.
		expect(within(first).getByAltText("Kitasan Black")).toBeInTheDocument()
		// The phone's folded line carries every number.
		expect(within(first).getByText("1,200 pulls · 310 views · 48 copies · 12 comments")).toBeInTheDocument()
		// The number is an element of its own, which rolls.
		expect(screen.getByText((_, element) => element?.tagName === "SPAN" && element.textContent === "2 plans")).toBeInTheDocument()
	})

	it("gives a supporter's row their look from gallery_style alone", async () => {
		renderPage()
		const supporter = await waitFor(() => rowOf("Plan P2"))
		expect(supporter).toHaveAttribute("data-gallery-style", "ssr")
		expect(supporter.className).toContain("ssr-panel")
		expect(within(supporter).getByText("Senior Class")).toBeInTheDocument()
		const plain = rowOf("Plan P1")
		expect(plain).not.toHaveAttribute("data-gallery-style")
		expect(plain.className).toContain("card-panel")
	})

	it("says when the filters leave nothing, and clears them", async () => {
		vi.mocked(planFeedFetch).mockImplementation(({ filters }) => json(feed(filters.sweat ? [] : [row("P1")])))
		renderPage({ url: "/app/plans?sweat=casual" })
		expect(await screen.findByText("No plans match these filters.")).toBeInTheDocument()
		fireEvent.click(screen.getAllByRole("button", { name: "Clear filters" }).at(-1) as HTMLElement)
		expect(await screen.findByRole("link", { name: "Plan P1" })).toBeInTheDocument()
		expect(screen.getByTestId("address")).toHaveTextContent(/^\/app\/plans$/)
	})
})

describe("the address holds the view", () => {
	it("writes the sort, the window and each filter, and asks the server for them", async () => {
		renderPage()
		await screen.findByRole("link", { name: "Plan P1" })
		expect(lastFeedCall()).toMatchObject({ sort: "top", window: "week" })

		fireEvent.click(screen.getByRole("button", { name: "This month" }))
		await waitFor(() => expect(lastFeedCall()).toMatchObject({ sort: "top", window: "month" }))
		expect(screen.getByTestId("address")).toHaveTextContent("window=month")

		const sidebar = screen.getByRole("complementary", { name: "Filters" })
		fireEvent.click(within(sidebar).getByLabelText("Late"))
		fireEvent.click(within(sidebar).getByLabelText("Front"))
		await waitFor(() => expect(lastFeedCall()?.filters.strategies).toEqual(["front", "late"]))
		fireEvent.change(within(sidebar).getByLabelText("Range"), { target: { value: "7" } })
		fireEvent.change(within(sidebar).getByLabelText("Sweat level"), { target: { value: "comp" } })
		await waitFor(() => expect(lastFeedCall()?.filters).toEqual({ range: 7, strategies: ["front", "late"], spendMin: null, spendMax: null, sweat: "comp", sticker: null }))
		expect(screen.getByTestId("address")).toHaveTextContent("strategy=front%2Clate")

		fireEvent.click(screen.getByRole("button", { name: "New" }))
		await waitFor(() => expect(lastFeedCall()?.sort).toBe("new"))
		expect(screen.getByTestId("address")).toHaveTextContent("sort=new")
	})

	it("reads the view from the address on arrival, ignoring what it doesn't know", async () => {
		renderPage({ url: "/app/plans?window=month&strategy=pace,front,sideways&spend_max=bogus&range=x" })
		await screen.findByRole("link", { name: "Plan P1" })
		expect(lastFeedCall()).toMatchObject({
			sort: "top",
			window: "month",
			filters: { range: null, strategies: ["front", "pace"], spendMin: null, spendMax: null, sweat: null, sticker: null },
		})
	})

	it("draws a row's sticker above its title, and filters by it from the first box", async () => {
		vi.mocked(planFeedFetch).mockImplementation(() => json(feed([row("P1", { sticker: "oshi" }), row("P2")])))
		renderPage()
		const first = await waitFor(() => rowOf("Plan P1"))
		expect(within(first).getByText("Oshi Player")).toBeInTheDocument()
		expect(within(rowOf("Plan P2")).queryByText("Oshi Player")).toBeNull()

		const sidebar = screen.getByRole("complementary", { name: "Filters" })
		// Sticker is the sidebar's first filter.
		expect(within(sidebar).getAllByRole("combobox")[0]).toHaveAccessibleName("Sticker")
		fireEvent.change(within(sidebar).getByLabelText("Sticker"), { target: { value: "oshi" } })
		await waitFor(() => expect(lastFeedCall()?.filters.sticker).toBe("oshi"))
		expect(screen.getByTestId("address")).toHaveTextContent("sticker=oshi")
	})

	it("filters by yearly spend once the thumb rests, not at every step", async () => {
		renderPage()
		await screen.findByRole("link", { name: "Plan P1" })
		const range = within(screen.getByRole("complementary", { name: "Filters" })).getByRole("group", { name: "Yearly spend" })
		const low = within(range).getByRole("slider", { name: "Lowest yearly spend" })
		const high = within(range).getByRole("slider", { name: "Highest yearly spend" })
		expect(within(range).getByText("Any")).toBeInTheDocument()
		expect(high).toHaveAttribute("aria-valuetext", "$10,000 or more")

		const asked = vi.mocked(planFeedFetch).mock.calls.length
		fireEvent.change(low, { target: { value: "1" } })
		fireEvent.change(high, { target: { value: "2" } })
		// The words follow every step; the list hasn't been asked for.
		expect(within(range).getByText("$100 to $1,000")).toBeInTheDocument()
		expect(planFeedFetch).toHaveBeenCalledTimes(asked)
		fireEvent.pointerUp(high)
		await waitFor(() => expect(lastFeedCall()?.filters).toMatchObject({ spendMin: 100, spendMax: 1000 }))
		expect(screen.getByTestId("address")).toHaveTextContent("spend_min=100&spend_max=1000")

		// Arrow keys release nothing: a short rest is enough.
		fireEvent.change(high, { target: { value: "0" } })
		expect(high).toHaveValue("1")
		await waitFor(() => expect(lastFeedCall()?.filters).toMatchObject({ spendMin: 100, spendMax: 100 }))

		fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
		expect(await within(range).findByText("Any")).toBeInTheDocument()
		expect([low, high].map((thumb) => (thumb as HTMLInputElement).value)).toEqual(["0", "3"])
	})

	it("shows no slider while no plan has an amount, and no tag on a plan without one", async () => {
		vi.mocked(planFeedFetch).mockImplementation(() =>
			json(feed([row("P1", { yearly_spend: null }), row("P2", { yearly_spend: 0 })], { filters: { ...FILTERS, spend_stops: [] } })))
		renderPage()
		expect(within(await waitFor(() => rowOf("Plan P1"))).queryByText(/a year/)).toBeNull()
		expect(within(rowOf("Plan P2")).getByText("$0 a year")).toBeInTheDocument()
		expect(screen.queryByRole("slider")).toBeNull()
	})

	it("leaves the defaults out of the address", () => {
		const plain = readView(new URLSearchParams())
		expect(writeView(new URLSearchParams("comment=1"), plain).toString()).toBe("comment=1")
	})

	it("puts the last view back on a plain visit", async () => {
		window.localStorage.setItem("community-plans-view", "sort=new&spend_max=100")
		renderPage()
		await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("sort=new&spend_max=100"))
	})

	it("opens the filters in a sheet below the sidebar's width", async () => {
		renderPage({ url: "/app/plans?sweat=casual" })
		await screen.findByRole("link", { name: "Plan P1" })
		fireEvent.click(screen.getByRole("button", { name: "Filters (1)" }))
		const sheet = screen.getByRole("dialog", { name: "Filters" })
		expect(within(sheet).getByLabelText("Sweat level")).toHaveValue("casual")
	})
})

describe("a row is a link to the plan's page", () => {
	it("opens the plan, and counts one view once it has loaded", async () => {
		renderPage()
		const link = await screen.findByRole("link", { name: "Plan P1" })
		expect(link).toHaveAttribute("href", "/app/plans/P1")
		expect(galleryPostFetch).not.toHaveBeenCalled()
		expect(galleryView).not.toHaveBeenCalled()

		fireEvent.click(link)
		expect(await within(await planPage()).findByText("About This Plan")).toBeInTheDocument()
		expect(screen.getByRole("heading", { level: 1, name: "Plan P1" })).toBeInTheDocument()
		expect(screen.getByTestId("address")).toHaveTextContent(/^\/app\/plans\/P1$/)
		expect(screen.queryByRole("list", { name: "Plans" })).toBeNull()
		expect(vi.mocked(galleryView).mock.calls).toEqual([["P1"]])
	})

	it("stays on the list for a vote, which patches the row", async () => {
		vi.mocked(galleryVote).mockImplementation(() => json({ score: 42, my_vote: "up" }))
		renderPage()
		const first = await waitFor(() => rowOf("Plan P1"))
		fireEvent.click(within(first).getByRole("button", { name: "Upvote (score 41)" }))
		await waitFor(() => expect(galleryVote).toHaveBeenCalledWith("P1", "up"))
		expect(await within(first).findByRole("button", { name: "Take back your upvote (score 42)" })).toBeInTheDocument()
		expect(screen.getByTestId("address")).toHaveTextContent(/^\/app\/plans$/)
		expect(galleryPostFetch).not.toHaveBeenCalled()
	})

	it("stays on the list for the poster's name, which opens their card", async () => {
		renderPage()
		const first = await waitFor(() => rowOf("Plan P1"))
		fireEvent.click(within(first).getByRole("button", { name: "NightRacer" }))
		expect(screen.getByRole("dialog", { name: "NightRacer" })).toBeInTheDocument()
		expect(screen.getByTestId("address")).toHaveTextContent(/^\/app\/plans$/)
	})

	it("links each uma and card to its Encyclopedia page, in the row and on the plan's page", async () => {
		renderPage()
		const first = await waitFor(() => rowOf("Plan P1"))
		// The lead tile (its z-index over the title link is CSS, which jsdom can't hit-test).
		expect(within(first).getByRole("link", { name: "Kitasan Black" })).toHaveAttribute("href", umaHref(106801))

		fireEvent.click(screen.getByRole("link", { name: "Plan P1" }))
		const page = await planPage()
		expect(within(page).getByRole("link", { name: "Kitasan Black" })).toHaveAttribute("href", umaHref(106801))
		expect(within(page).getByRole("link", { name: "Satono Diamond" })).toHaveAttribute("href", cardHref(30028))
		// No game id yet: plain art, no link.
		expect(within(page).getByAltText("Old Uma")).toBeInTheDocument()
		expect(within(page).queryByRole("link", { name: "Old Uma" })).toBeNull()
	})
})

describe("back to the Library", () => {
	/** Forty-five plans, so the list needs "Load more", served as the API does: the first `limit`. */
	const MANY = Array.from({ length: 45 }, (_, index) => row(`Q${index + 1}`))
	const rowCount = () => screen.getAllByRole("listitem").filter((item) => item.hasAttribute("data-plan-row")).length

	beforeEach(() => {
		vi.mocked(planFeedFetch).mockImplementation(({ limit }) =>
			json(feed(MANY.slice(0, limit), { count: MANY.length, limit, has_more: limit < MANY.length })))
		Object.defineProperty(window, "scrollY", { value: 0, configurable: true })
		vi.stubGlobal("scrollTo", (_x: number, top: number) => Object.defineProperty(window, "scrollY", { value: top, configurable: true }))
	})
	afterEach(() => {
		vi.unstubAllGlobals()
	})

	/** A filtered list with a second page loaded, scrolled to 2,400, and plan Q31 opened from it. */
	async function openFromTheMiddle() {
		renderPage({ url: "/app/plans?sort=new&sweat=casual" })
		await screen.findByRole("link", { name: "Plan Q1" })
		fireEvent.click(screen.getByRole("button", { name: "Load more" }))
		const link = await screen.findByRole("link", { name: "Plan Q31" })
		window.scrollTo(0, 2400)
		window.dispatchEvent(new Event("scroll"))
		fireEvent.click(link)
		await planPage()
		expect(window.scrollY).toBe(0)
	}

	it.each([
		["the browser's Back", () => fireEvent.click(screen.getByRole("button", { name: "Browser back" }))],
		["the button", () => fireEvent.click(screen.getByRole("link", { name: "Back to the Library" }))],
	])("by %s is the same view, rows and place, with nothing asked for again", async (_name, goBack) => {
		await openFromTheMiddle()
		const asked = vi.mocked(planFeedFetch).mock.calls.length
		// Another tab's view since, which must not become this one's.
		window.localStorage.setItem(REMEMBER_KEY, "window=month")
		goBack()
		// At once: no spinner, or the page would be too short for the place.
		expect(screen.getByTestId("address")).toHaveTextContent(/^\/app\/plans\?sort=new&sweat=casual$/)
		expect(rowCount()).toBe(40)
		expect(window.scrollY).toBe(2400)
		expect(screen.getByRole("link", { name: "Plan Q31" })).toHaveFocus()
		expect(planFeedFetch).toHaveBeenCalledTimes(asked)
	})

	it("keeps the plain view plain when another tab has changed the remembered one", async () => {
		renderPage()
		fireEvent.click(await screen.findByRole("link", { name: "Plan Q1" }))
		await planPage()
		window.localStorage.setItem(REMEMBER_KEY, "sort=new")
		fireEvent.click(screen.getByRole("button", { name: "Browser back" }))
		await screen.findByRole("link", { name: "Plan Q1" })
		expect(screen.getByTestId("address")).toHaveTextContent(/^\/app\/plans$/)
	})

	it("shows a vote cast on the plan's page on its row", async () => {
		vi.mocked(galleryVote).mockImplementation(() => json({ score: 42, my_vote: "up" }))
		await openFromTheMiddle()
		fireEvent.click(within(await planPage()).getByRole("button", { name: "Upvote (score 41)" }))
		await screen.findByRole("button", { name: "Take back your upvote (score 42)" })
		fireEvent.click(screen.getByRole("button", { name: "Browser back" }))
		expect(within(rowOf("Plan Q31")).getByRole("button", { name: "Take back your upvote (score 42)" })).toBeInTheDocument()
	})

	it("starts a new sort on the first rows again", async () => {
		renderPage({ url: "/app/plans?sort=new" })
		await screen.findByRole("link", { name: "Plan Q1" })
		fireEvent.click(screen.getByRole("button", { name: "Load more" }))
		await screen.findByRole("link", { name: "Plan Q31" })
		fireEvent.click(screen.getByRole("button", { name: "This month" }))
		await waitFor(() => expect(lastFeedCall()).toMatchObject({ sort: "top", window: "month", limit: 20 }))
	})

	it("is the plain Library for a plan opened by its link", async () => {
		renderPage({ url: "/app/plans/Q1" })
		await planPage()
		const back = screen.getByRole("link", { name: "Back to the Library" })
		expect(back).toHaveAttribute("href", "/app/plans")
		fireEvent.click(back)
		await screen.findByRole("link", { name: "Plan Q1" })
		expect(screen.getByTestId("address")).toHaveTextContent(/^\/app\/plans$/)
		expect(rowCount()).toBe(20)
	})
})

describe("a plan's own page", () => {
	it("opens the author's own post for editing, and offers it to nobody else", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { is_mine: true, can_edit: true, visibility: "public" })))
		renderPage({ url: "/app/plans/P1" })
		fireEvent.click(await within(await planPage()).findByRole("button", { name: "Edit" }))
		expect(await screen.findByRole("dialog", { name: "Edit Your Post" })).toBeInTheDocument()
	})

	it.each([
		["someone else's post", { is_mine: false, can_edit: false }],
		["an API that can't save an edit", { is_mine: true }],
	])("has no Edit on %s", async (_name, fields) => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, fields)))
		renderPage({ url: "/app/plans/P1" })
		const first = await planPage()
		await within(first).findByRole("button", { name: "Copy to my plans" })
		expect(within(first).queryByRole("button", { name: "Edit" })).toBeNull()
	})

	it("gives the author one level control on their own post, and moves it", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { is_mine: true, visibility: "public" })))
		vi.mocked(galleryPostSetLevel).mockImplementation((id, visibility) => json(full(id, { is_mine: true, visibility })))
		const value = renderPage({ url: "/app/plans/P1" })
		const first = await planPage()
		const level = await within(first).findByRole("combobox", { name: "Who can see it" })
		expect(level).toHaveValue("public")
		fireEvent.change(level, { target: { value: "link" } })
		// Out of the Library, not out of "Only me": nothing to confirm.
		await waitFor(() => expect(galleryPostSetLevel).toHaveBeenCalledWith("P1", "link", false))
		await waitFor(() => expect(level).toHaveValue("link"))
		// The plan menu's mark follows.
		expect(value.notePlanPostLevel).toHaveBeenCalledWith("P1", "link")
	})

	it("asks before a draft starts showing the author's name", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { is_mine: true, visibility: "private" })))
		vi.mocked(galleryPostSetLevel).mockImplementation((id, visibility) => json(full(id, { is_mine: true, visibility })))
		renderPage({ url: "/app/plans/P1" })
		const first = await planPage()
		const level = await within(first).findByRole("combobox", { name: "Who can see it" })
		fireEvent.change(level, { target: { value: "link" } })
		expect(galleryPostSetLevel).not.toHaveBeenCalled()
		fireEvent.click(within(first).getByRole("button", { name: "Show" }))
		await waitFor(() => expect(galleryPostSetLevel).toHaveBeenCalledWith("P1", "link", true))
	})

	it("leaves the yearly spend to Edit, with no button of its own", async () => {
		vi.mocked(planFeedFetch).mockImplementation(() => json(feed([row("P1", { is_mine: true, yearly_spend: 120 })])))
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { is_mine: true, can_edit: true, visibility: "public", yearly_spend: 120 })))
		renderPage({ url: "/app/plans/P1" })
		const first = await planPage()
		await within(first).findByRole("button", { name: "Edit" })
		expect(within(first).queryByRole("button", { name: /a year|yearly spend/i })).toBeNull()
		// The row's own tag.
		expect(within(first).getByText("$120 a year")).toBeInTheDocument()
	})

	it("lets the author change the sticker on their own post, and its pill follows", async () => {
		// The server's side: what it holds after each save, so a refetch agrees.
		let saved: PlanPostRow["sticker"] = "advice"
		vi.mocked(planFeedFetch).mockImplementation(() => json(feed([row("P1", { is_mine: true, sticker: saved })])))
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { is_mine: true, visibility: "public", sticker: saved })))
		vi.mocked(galleryPostSetSticker).mockImplementation((id, sticker) => {
			saved = sticker === "" ? null : sticker
			return json(full(id, { is_mine: true, visibility: "public", sticker: saved }))
		})
		renderPage({ url: "/app/plans/P1" })
		const first = await planPage()
		const control = await within(first).findByRole("combobox", { name: "Sticker" })
		expect(control).toHaveValue("advice")
		fireEvent.change(control, { target: { value: "plan_guide" } })
		await waitFor(() => expect(galleryPostSetSticker).toHaveBeenCalledWith("P1", "plan_guide"))
		await waitFor(() => expect(first.querySelector("[data-sticker]")).toHaveAttribute("data-sticker", "plan_guide"))
		fireEvent.change(control, { target: { value: "" } })
		await waitFor(() => expect(galleryPostSetSticker).toHaveBeenLastCalledWith("P1", ""))
		await waitFor(() => expect(first.querySelector("[data-sticker]")).toBeNull())
	})

	it("saves the open post from its action row, and the button says so", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { my_save: false })))
		vi.mocked(galleryPostSave).mockImplementation(() => json({ my_save: true }))
		renderPage({ url: "/app/plans/P1" })
		const first = await planPage()
		const save = await within(first).findByRole("button", { name: "Save" })
		expect(save).toHaveAttribute("aria-pressed", "false")
		fireEvent.click(save)
		await waitFor(() => expect(galleryPostSave).toHaveBeenCalledWith("P1", true))
		expect(await within(first).findByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true")
	})

	it("asks a guest to sign in to save", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { my_save: null })))
		renderPage({ url: "/app/plans/P1" })
		fireEvent.click(await within(await planPage()).findByRole("button", { name: "Save" }))
		expect(toast).toHaveBeenCalledWith("Sign in to save posts.", expect.anything())
		expect(galleryPostSave).not.toHaveBeenCalled()
	})

	it("shows no Save against an API from before saves", async () => {
		renderPage({ url: "/app/plans/P1" })
		expect(within(await planPage()).queryByRole("button", { name: "Save" })).toBeNull()
	})

	it("has no level control on someone else's post", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { visibility: "public" })))
		renderPage({ url: "/app/plans/P1" })
		const page = await planPage()
		expect(within(page).queryByRole("combobox", { name: "Who can see it" })).toBeNull()
		expect(within(page).queryByRole("combobox", { name: "Sticker" })).toBeNull()
	})

	it("takes over from the address a plan had before, and leaves the list's view behind", async () => {
		renderPage({ url: "/app/plans?sort=new&post=P2" })
		expect(within(await planPage()).getByRole("heading", { level: 1, name: "Plan P2" })).toBeInTheDocument()
		expect(screen.getByTestId("address")).toHaveTextContent(/^\/app\/plans\/P2$/)
		// Straight on: the list was never drawn, or asked for beyond its tags' words.
		expect(vi.mocked(planFeedFetch).mock.calls.map(([view]) => view.limit)).toEqual([1])
		expect(vi.mocked(galleryView).mock.calls).toEqual([["P2"]])
	})

	it("words its tags without a list behind it, and draws the look and the author's name", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { poster: poster("ssr", "Senior Class"), sticker: "advice" })))
		renderPage({ url: "/app/plans/P1" })
		const page = await planPage()
		expect(page).toHaveAttribute("data-gallery-style", "ssr")
		expect(within(page).getByRole("button", { name: "MooncakeMile" })).toBeInTheDocument()
		expect(within(page).getByText("Advice Wanted")).toBeInTheDocument()
		expect(await within(page).findByText("Casual")).toBeInTheDocument()
		expect(within(page).getByText("Up to Grand Masters")).toBeInTheDocument()
	})

	it("says so when the plan is gone, and counts no view", async () => {
		vi.mocked(galleryPostFetch).mockImplementation(() => json({ error: "Not found" }, 404))
		renderPage({ url: "/app/plans/P9" })
		expect(await screen.findByText("This plan isn't up any more.")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
		expect(screen.getByRole("link", { name: "Back to the Library" })).toBeInTheDocument()
		expect(galleryView).not.toHaveBeenCalled()
	})

	it("offers to try again when it didn't load", async () => {
		// A 4xx that isn't "gone", since anything else is tried twice before it shows.
		vi.mocked(galleryPostFetch).mockImplementationOnce(() => json({ error: "Slow down" }, 429))
		renderPage({ url: "/app/plans/P1" })
		fireEvent.click(await screen.findByRole("button", { name: "Try again" }))
		expect(await planPage()).toBeInTheDocument()
	})

	it.each([
		["from the list", "/app/plans?sort=new", /^\/app\/plans\?sort=new$/],
		["by its link", "/app/plans/P1", /^\/app\/plans$/],
	])("goes back to the Library when its author, there %s, takes it down", async (_name, url, address) => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { is_mine: true, visibility: "public" })))
		vi.mocked(galleryPostTakeDown).mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })))
		const value = renderPage({ url, context: { forgetPlanPost: vi.fn() } })
		if (url.includes("?")) fireEvent.click(await screen.findByRole("link", { name: "Plan P1" }))
		fireEvent.click(within(await planPage()).getByRole("button", { name: "Take down" }))
		fireEvent.click(screen.getByRole("button", { name: "Take down" }))
		await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent(address))
		expect(value.forgetPlanPost).toHaveBeenCalledWith("P1")
	})

	it("shows notes, and the income block only when the post has one", async () => {
		renderPage({ url: "/app/plans/P1" })
		expect(await screen.findByText("Spark her")).toBeInTheDocument()
		expect(screen.queryByText(/income, as set when this was posted/)).toBeNull()
	})
})

describe("the posted selectors and packs", () => {
	const product = (id: number, product_type: string, name: string, usd_cost: number) => ({ id, product_type, name, usd_cost, jp_cutoff_date: null })
	const NEW_YEAR = {
		id: 7, name: "New Years", event_type: "new_year", start_date: "2026-12-30T22:00:00Z", main_start_date: "2026-12-30T22:00:00Z", end_date: "2027-01-10T22:00:00Z",
		products: [product(32, "carat_pack", "7500 Carat Pack", 70), product(34, "uma_selector", "$21 Uma Selector", 21), product(35, "support_selector", "Free SSR Selector", 0)],
	} as unknown as AnniversaryEvent
	const EMPTY = { ...NEW_YEAR, id: 8, name: "Nothing Planned", products: [product(36, "carat_pack", "1500 Carat Pack", 14)] } as unknown as AnniversaryEvent
	const STEP_UP = { id: 1, name: "Select Step-Up", card_type: "uma", anniversary_event: 7 } as unknown as BannerStepUp
	const KITASAN = {
		...UMA_BANNER, umas: [{ ...UMA_BANNER.umas[0], rarity: 3, is_limited: false, first_jp_date: "2022-01-01" }],
	} as unknown as BannerUma
	const context = { anniversaryEventData: [NEW_YEAR, EMPTY], stepUpBannerData: [STEP_UP], umaBannerData: [KITASAN, ENDED] }
	const buy = (id: number, quantity = 1, uma: number | null = null) => ({ product: id, quantity, target_uma: uma, target_support: null })
	const open = async (extra: Partial<PlanPost>) => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, extra)))
		renderPage({ url: "/app/plans/P1", context })
		return within(await screen.findByRole("region", { name: "Banners" }))
	}

	it("sit under their campaign's line, with the picks, the guaranteed one named, and the note", async () => {
		const banners = await open({
			purchases: [buy(32, 2), buy(34, 1, 41), buy(35), buy(999)],
			step_up_picks: [
				{ banner_step_up: 1, uma: 41, support: null, slot: 1, is_target: true },
				{ banner_step_up: 999, uma: 41, support: null, slot: 1, is_target: false },
			],
			campaign_notes: [{ anniversary_event: 7, note: "Both SSRs" }, { anniversary_event: 999, note: "Unknown" }],
		})
		const line = banners.getByRole("link", { name: "New Years" }).closest("li") as HTMLElement
		const tiles = within(within(line).getByRole("list", { name: "Selectors" })).getAllByRole("listitem")
		expect(tiles.map((tile) => tile.textContent)).toEqual(["Uma$21Kitasan Black", "SSRFreeNot picked yet"])
		expect(within(line).getByRole("list", { name: "Packs" })).toHaveTextContent("2x 7500 Carat Pack")
		expect(within(line).getByText("Guaranteed: Kitasan Black")).toBeInTheDocument()
		expect(within(line).getByText("Both SSRs")).toBeInTheDocument()
		// No total, and nothing for a campaign with nothing on the post.
		expect(banners.queryByText(/\$1\d\d/)).toBeNull()
		expect(banners.queryByText("Nothing Planned")).toBeNull()
		expect(banners.queryByText("Unknown")).toBeNull()
	})

	it.each([
		["a post that shares none", { purchases: null, step_up_picks: null, campaign_notes: null }],
		["an API from before them", {}],
	])("add nothing to %s", async (_name, extra) => {
		const banners = await open(extra)
		expect(banners.getAllByRole("listitem")).toHaveLength(3)
		expect(banners.queryByText("New Years")).toBeNull()
	})

	it("are a tag on the row only when the post has them", async () => {
		vi.mocked(planFeedFetch).mockImplementation(() =>
			json(feed([row("P1", { plan: { ...row("P1").plan, has_purchases: true } }), row("P2")]))
		)
		renderPage()
		await screen.findByRole("link", { name: "Plan P1" })
		expect(within(rowOf("Plan P1")).getByText("Selectors")).toBeInTheDocument()
		expect(within(rowOf("Plan P2")).queryByText("Selectors")).toBeNull()
	})
})

describe("the posted income", () => {
	const INCOME = {
		club_rank: 3, team_trials_rank: null, champions_meeting_rank: null, league_of_heroes_rank: null,
		daily_carat: true, training_pass: false, misc_earnings: true, custom_misc_earnings_monthly: null,
		monthly_shop_tickets: true, shop_uma_tickets_bought: null, shop_support_tickets_bought: 2,
	}

	it("runs the engine on the author's posted fields, never the viewer's", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { income: INCOME })))
		renderPage({ url: "/app/plans/P1" })
		const block = await screen.findByRole("region", { name: "NightRacer's Income" })
		// The stand-in engine pays club_rank x 1000: the author's 3, not the viewer's 9.
		expect(within(block).getByText("3,000")).toBeInTheDocument()
		expect(within(block).queryByText("9,000")).toBeNull()
		expect(engine).toHaveBeenCalledWith(expect.objectContaining({ incomeLedger: [] }))
		// A post says nothing of careers, so the viewer's own must not reach the author's figures.
		expect(engine).toHaveBeenCalledWith(expect.objectContaining({ careerPeriods: null }))
		expect(within(block).getByText("Club: A")).toBeInTheDocument()
		expect(within(block).getByText("Daily Carat Pack: on")).toBeInTheDocument()
		expect(within(block).getByText("Misc earnings: 1,500 a month")).toBeInTheDocument()
		expect(within(block).getByText("Monthly shop tickets: 4 uma, 2 support")).toBeInTheDocument()
	})
})

describe("the posted resources", () => {
	const HELD = {
		current_carat: 12400, current_paid_carat: 1500, uma_ticket: 0, support_ticket: 7,
		ssr_crystals: 2, sr_crystals: 0, ssr_shards: 0, sr_shards: 30,
	}

	it("show each thing above zero by name, and no total", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, { resources: HELD })))
		renderPage({ url: "/app/plans/P1" })
		const block = await screen.findByRole("region", { name: "Resources When This Was Posted" })
		expect(within(block).getAllByRole("listitem").map((tile) => tile.textContent)).toEqual([
			"12,400Carats", "1,500Paid Carats", "7Support Tickets", "2SSR Crystals", "30SR Shards",
		])
		// Shown, and read by nothing: the income engine never ran on them.
		expect(engine).not.toHaveBeenCalled()
	})

	it.each([
		["a post that shares none", { resources: null }],
		["an API from before them", {}],
	])("add nothing to %s", async (_name, extra) => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(full(id, extra)))
		renderPage({ url: "/app/plans/P1" })
		await screen.findByRole("region", { name: "Banners" })
		expect(screen.queryByText("Resources When This Was Posted")).toBeNull()
	})

	it("are a tag on the row only when the post has them", async () => {
		vi.mocked(planFeedFetch).mockImplementation(() =>
			json(feed([row("P1", { plan: { ...row("P1").plan, has_resources: true } }), row("P2")]))
		)
		renderPage()
		await screen.findByRole("link", { name: "Plan P1" })
		expect(within(rowOf("Plan P1")).getByText("Resources")).toBeInTheDocument()
		expect(within(rowOf("Plan P2")).queryByText("Resources")).toBeNull()
	})
})

describe("Add to my plan", () => {
	it("stages that banner with the author's pulls, writes no plan, and has no button on an ended banner", async () => {
		const planned = { id: 5, number_of_pulls: 0, reserved_copies: 0, banner_support: SUPPORT_BANNER } as UserPlannedBanner
		const value = renderPage({ url: "/app/plans/P1", context: { userPlannedBannerData: [planned] } })
		const banners = await screen.findByRole("region", { name: "Banners" })
		const buttons = await within(banners).findAllByRole("button", { name: "Add to my plan" })
		// Kitasan's row only: Satono is already planned, and the old banner has ended.
		expect(buttons).toHaveLength(1)
		expect(within(banners).getByText("Already in calculator")).toBeInTheDocument()

		fireEvent.click(buttons[0])
		const updater = vi.mocked(value.setStagedBanners).mock.calls[0][0] as (prev: UserPlannedBanner[]) => UserPlannedBanner[]
		const [staged] = updater([])
		expect(staged).toMatchObject({ number_of_pulls: 1000, reserved_copies: 0, banner_uma: UMA_BANNER, initialBannerType: "Uma" })
		expect(staged.tempId).toBeGreaterThan(5)
		// Only the pulls: the author's note stays theirs.
		expect(staged.note).toBeUndefined()
		expect(planPostCopy).not.toHaveBeenCalled()
		expect(value.copyPostedPlan).not.toHaveBeenCalled()
	})

	it("says a banner is already staged", async () => {
		const staged = { tempId: 1, number_of_pulls: 0, reserved_copies: 0, banner_uma: UMA_BANNER } as UserPlannedBanner
		renderPage({ url: "/app/plans/P1", context: { stagedBanners: [staged] } })
		const banners = await screen.findByRole("region", { name: "Banners" })
		expect(await within(banners).findByText("Already staged")).toBeInTheDocument()
	})
})

describe("copying", () => {
	it("names an account's copy after the post and goes to the calculator", async () => {
		const value = renderPage({ url: "/app/plans/P1" })
		fireEvent.click(await screen.findByRole("button", { name: "Copy to my plans" }))
		expect(screen.getByLabelText("Name your copy")).toHaveValue("Plan P1")
		fireEvent.click(screen.getByRole("button", { name: "Copy as a new plan" }))
		await waitFor(() => expect(value.copyPostedPlan).toHaveBeenCalledWith("P1", "Plan P1"))
		expect(await screen.findByText("The calculator")).toBeInTheDocument()
	})

	it("asks a guest before replacing the plan on the device", async () => {
		const row1 = { tempId: 1, number_of_pulls: 0, reserved_copies: 0, banner_uma: UMA_BANNER } as UserPlannedBanner
		const value = renderPage({ url: "/app/plans/P1", context: { plans: [], activePlanId: null, userPlannedBannerData: [row1] } })
		fireEvent.click(await screen.findByRole("button", { name: "Copy to my plans" }))
		fireEvent.click(screen.getByRole("button", { name: "Copy to this device" }))
		expect(screen.getByText("Replace the plan on this device?")).toBeInTheDocument()
		expect(value.copyPostedPlan).not.toHaveBeenCalled()
		fireEvent.click(screen.getByRole("button", { name: "Replace it" }))
		await waitFor(() => expect(value.copyPostedPlan).toHaveBeenCalledWith("P1", undefined))
	})

	it("offers to make room at the plan cap", async () => {
		const plans = Array.from({ length: 5 }, (_, index) => plan(index + 1))
		renderPage({ url: "/app/plans/P1", context: { plans } })
		fireEvent.click(await screen.findByRole("button", { name: "Copy to my plans" }))
		expect(screen.getByText(/You have 5 of 5 plans\. Supporters can keep up to 60\./)).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Copy as a new plan" })).toBeDisabled()
	})
})
