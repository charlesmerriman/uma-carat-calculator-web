/**
 * The PvP gallery: the feed (sorts, filters, longer lists, rows by look,
 * votes, your post), the post panel (deep link, view, copy, share, missing
 * post, closing and stepping), copying one deck onto a spot, the comment thread's states, the dialogs
 * (posting, reporting over a post), and the release filter a copied team goes
 * through.
 *
 * The routes are mocked; their rules are tested in the API
 * (test_gallery.py, test_pvp_gallery.py).
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { Link, MemoryRouter, useLocation } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { GalleryView } from "../components/pvp/gallery/GalleryView"
import { PublishDialog } from "../components/pvp/gallery/PublishDialog"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { PvpTeamsContext, type PvpTeamsContextType } from "../services/PvpTeamsContext"
import {
	galleryCommentsFetch,
	galleryCommentVote,
	galleryCopy,
	galleryFeedFetch,
	galleryMyPosts,
	galleryPostFetch,
	galleryPostShowResults,
	galleryReport,
	galleryView,
	galleryVote,
	pvpTeamPublish,
} from "../services/galleryFetchCalls"
import { pvpRunPut, pvpRunsFetch } from "../services/pvpRunFetchCalls"
import { useSaveRun } from "../services/pvpRunQueries"
import { resetRankingsPinForTests } from "../services/rankingsPinStore"
import { hasParents, withinRelease } from "../utils/pvpTeams"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { RaceEvent } from "../types"
import { NO_GALLERY_FILTERS, type GalleryComment, type GalleryFeed, type GalleryFilters, type GalleryPost, type GalleryRow, type GalleryTeamMember } from "../types/gallery"
import type { PvpRun } from "../types/pvpRun"
import type { PvpTeam, PvpTeamMember } from "../types/pvpTeam"

const LIBRA = {
	id: 19, event_type: "champions_meeting", cm_number: 19, name: "Libra Cup", start_date: "2020-01-01T00:00:00Z",
	end_date: "2030-01-01T00:00:00Z", is_predicted: false, surface_type: "Turf", distance: "Mile", length: "",
} as unknown as RaceEvent

// Card 303 first appears after Libra Cup ends, so a copied team loses it.
const SUPPORT_BANNERS = [{ banner_timeline: { start_date: "2040-01-01T12:00:00Z" }, support_cards: [{ id: 303 }] }]

vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ umaBannerData: [], supportBannerData: SUPPORT_BANNERS, calculationConstants: DEFAULT_CONSTANTS }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		catalogue: { umas: [], support_cards: [], skills: [] },
		umasById: new Map([
			[41, { id: 41, name: "Maruzensky", image: null, portrait: "m.png", character_id: 1004 }],
			[12, { id: 12, name: "Oguri Cap", image: null, portrait: "o.png", character_id: 1006 }],
			[77, { id: 77, name: "Gold Ship", image: null, portrait: "g.png", character_id: 1007 }],
		]),
		cardsById: new Map([
			[302, { id: 302, name: "Kitasan Black", image: "k.png" }],
			[303, { id: 303, name: "Future Card", image: "f.png" }],
		]),
		skillsById: new Map(),
	}),
}))

const auth = vi.hoisted(() => ({ isLoggedIn: true, account: { display_name: "Rhondal" } as { display_name: string } | null }))
// The real module, so AuthContext itself exists (useOshiIds reads it); only
// useAccount is replaced. No provider is mounted, so nobody's favorites.
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => auth,
}))

vi.mock("../services/galleryFetchCalls", async () => {
	const actual = await vi.importActual<typeof import("../services/galleryFetchCalls")>("../services/galleryFetchCalls")
	return {
		...actual,
		galleryFeedFetch: vi.fn(),
		galleryPostFetch: vi.fn(),
		galleryPostShowResults: vi.fn(),
		galleryMyPosts: vi.fn(),
		galleryVote: vi.fn(),
		galleryView: vi.fn(),
		galleryCopy: vi.fn(),
		galleryCommentsFetch: vi.fn(),
		galleryCommentVote: vi.fn(),
		galleryPostTakeDown: vi.fn(),
		galleryReport: vi.fn(),
		pvpTeamPublish: vi.fn(),
	}
})
vi.mock("../services/pvpRunFetchCalls", async () => ({
	...(await vi.importActual<typeof import("../services/pvpRunFetchCalls")>("../services/pvpRunFetchCalls")),
	pvpRunsFetch: vi.fn(),
	pvpRunPut: vi.fn(),
}))
// A posted parent's sparks are ids; the game's list names them.
vi.mock("../services/teamTrialsFetchCalls", async () => ({
	...(await vi.importActual<typeof import("../services/teamTrialsFetchCalls")>("../services/teamTrialsFetchCalls")),
	teamTrialsSparksFetch: () => json({ sparks: [{ id: 103, kind: "stat", name: "Speed", stars: 3 }] }),
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

const poster = (style: "ssr" | "sr" | "rose" | null, tier: string | null = null) => ({
	display_name: `Poster ${style ?? "free"}`, portrait: null, tier_name: tier, gallery_style: style,
})

function row(publicId: string, extra: Partial<GalleryRow> = {}): GalleryRow {
	return {
		public_id: publicId,
		caption: `Caption ${publicId}`,
		published_at: "2026-10-10T00:00:00Z",
		content_updated_at: "2026-10-10T00:00:00Z",
		is_mine: false,
		umas: [{ uma: 41, style: "front" }, { uma: 12, style: "pace" }, { uma: 77, style: "late" }],
		stats: { views: 212, score: 14, comments: 5 },
		my_vote: "none",
		poster: poster(null),
		...extra,
	}
}

const TEAM: PvpTeamMember[] = [
	{ position: 0, uma: 41, style: "front", cards: [{ slot: 1, support_card: 302 }, { slot: 2, support_card: 303 }] },
]

function fullPost(publicId: string, extra: Partial<GalleryPost> = {}): GalleryPost {
	return {
		...row(publicId),
		strategy: "",
		team: TEAM,
		event: { kind: "cm", id: 19, label: "Libra Cup" },
		hidden: false,
		stats: { views: 212, score: 14, comments: 5, copies: 3 },
		...extra,
	}
}

function teamsValue(extra: Partial<PvpTeamsContextType> = {}): PvpTeamsContextType {
	return {
		status: "ready", mode: "account", teams: [], saveState: "idle",
		ensureLoaded: vi.fn(), createTeam: vi.fn(() => "new-key"), editTeam: vi.fn(), renameTeam: vi.fn(),
		pinTeam: vi.fn(), deleteTeam: vi.fn(), setTeamPost: vi.fn(),
		...extra,
	}
}

/** Where the router is, so a test can see what closing a post did to the address. */
function Address() {
	const location = useLocation()
	return <output data-testid="address">{`${location.pathname}${location.search}`}</output>
}

/** Saves a CM run from elsewhere, as the umadump watch does with any page open. */
function SaveARun() {
	const { save } = useSaveRun({ kind: "cm", id: 19 }, vi.fn())
	return <button onClick={() => save({ stage: "day", day: 2, ticket: 1 }, (current) => current)}>Save a run</button>
}

function renderGallery(url = "/app/pvp?event=cm-19&view=gallery", teams = teamsValue(), onOpenMyTeam = vi.fn(), event = LIBRA) {
	const { unmount } = render(
		<MemoryRouter initialEntries={[url]}>
			<TestQueryProvider>
				<PvpTeamsContext.Provider value={teams}>
					<GalleryView event={event} onOpenMyTeam={onOpenMyTeam} />
					<Address />
					{/* The bell's row, standing in: the same address again. */}
					<Link to={url}>The bell's row</Link>
				</PvpTeamsContext.Provider>
				<SaveARun />
			</TestQueryProvider>
		</MemoryRouter>
	)
	return { teams, onOpenMyTeam, unmount }
}

function feed(results: GalleryRow[], extra: Partial<GalleryFeed> = {}): Promise<Response> {
	return json({
		count: results.length, sort: "hot", limit: 20, has_more: false, results,
		umas: [{ uma: 41, count: 3 }, { uma: 12, count: 2 }],
		...extra,
	})
}

/** Three umas and their styles, as a post and as the Finals that Maruzensky won. */
const WINNERS: PvpTeamMember[] = [
	{ position: 0, uma: 41, style: "front", cards: [{ slot: 1, support_card: 302 }] },
	{ position: 1, uma: 12, style: "pace", cards: [] },
	{ position: 2, uma: 77, style: "late", cards: [] },
]
const FINALS_WON: PvpRun = {
	kind: "cm", event: 19, stage: "final", day: null, ticket: null, updated_at: "",
	runners: WINNERS.map(({ position, uma, style }) => ({ position, uma, style })),
	races: [{ race: 1, winner: 0 }], finals_group: "A", placement: 1, note: "", skipped: false, team: null,
}
const UMAS = row("x").umas
/** The same post with Maruzensky's win on show. */
const withWin = (post: GalleryPost): GalleryPost => ({
	...post,
	win: { group: "A" },
	umas: UMAS.map((member) => (member.uma === 41 ? { ...member, won: true } : member)),
	team: WINNERS.map((member) => (member.uma === 41 ? { ...member, won: true } : member)),
})

/** A ticket the same three ran, one win and one loss. No Finals: rates don't wait for them. */
const TICKET: PvpRun = { ...FINALS_WON, stage: "day", day: 1, ticket: 1, races: [{ race: 1, winner: 0 }, { race: 2, winner: null }], finals_group: "", placement: null }
const RATES = { races: 20, umas: [{ uma: 41, wins: 12 }, { uma: 12, wins: 5 }, { uma: 77, wins: 0 }] }

/** The open post's panel, named by its title. */
const panel = (name = "Poster free's team") => screen.findByRole("region", { name })

beforeEach(() => {
	auth.isLoggedIn = true
	auth.account = { display_name: "Rhondal" }
	vi.mocked(galleryFeedFetch).mockImplementation((_ref, { sort }) =>
		feed(
			[
				row("aaaaaaa1", { poster: poster("ssr", "Senior Class") }),
				row("bbbbbbb2", { poster: poster("sr", "Classic Class") }),
				row("ccccccc3", { poster: poster("rose", "Junior Class"), stats: { views: 1, score: 2, comments: 1 } }),
			],
			{ sort }
		)
	)
	vi.mocked(galleryPostFetch).mockImplementation((id) => json(fullPost(id)))
	vi.mocked(galleryCommentsFetch).mockImplementation(() => json({ count: 0, page: 1, has_more: false, results: [] }))
	vi.mocked(galleryMyPosts).mockImplementation(() => json([]))
	vi.mocked(pvpRunsFetch).mockImplementation(() => json([]))
})

afterEach(() => vi.clearAllMocks())

describe("the feed", () => {
	it("draws each supporter look by its key, the SSR one quiet, with the tier name as text", async () => {
		renderGallery()
		const rows = await screen.findAllByRole("article")
		expect(rows[0]).toHaveClass("ssr-panel", "ssr-panel--quiet")
		expect(rows[1]).toHaveAttribute("data-gallery-style", "sr")
		expect(rows[2]).toHaveAttribute("data-gallery-style", "rose")
		expect(within(rows[0]).getByText("Senior Class")).toBeInTheDocument()
		expect(within(rows[1]).getByText("212 views")).toBeInTheDocument()
		expect(within(rows[0]).getByText("Oguri Cap")).toBeInTheDocument()
		expect(screen.getByText("3 teams")).toBeInTheDocument()
	})

	it("counts one as one", async () => {
		renderGallery()
		const rows = await screen.findAllByRole("article")
		expect(within(rows[2]).getByText("1 view")).toBeInTheDocument()
		expect(within(rows[2]).getByText("1 comment")).toBeInTheDocument()
	})

	it("makes every row a link to its post", async () => {
		renderGallery()
		const [first] = await screen.findAllByRole("article")
		expect(within(first).getByRole("link", { name: "Open Poster ssr's team" })).toHaveAttribute(
			"href", "/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1"
		)
	})

	it("asks the API for the sort the tabs choose, and says what it means", async () => {
		renderGallery()
		await screen.findAllByRole("article")
		fireEvent.click(screen.getByRole("button", { name: "Top" }))
		await waitFor(() =>
			expect(galleryFeedFetch).toHaveBeenLastCalledWith({ kind: "cm", id: 19 }, { sort: "top", filters: NO_GALLERY_FILTERS, limit: 20 })
		)
		expect(screen.getByRole("button", { name: "Top" })).toHaveAttribute("aria-pressed", "true")
		expect(screen.getByText(/a downvoted team still sinks/)).toBeInTheDocument()
	})

	it("filters by an uma the event's posts use", async () => {
		renderGallery()
		await screen.findAllByRole("article")
		fireEvent.click(screen.getByRole("button", { name: "Filter by uma: any uma" }))
		const picker = screen.getByRole("dialog", { name: "Filter by uma" })
		expect(within(picker).getByRole("button", { name: /Maruzensky\s*3 teams/ })).toBeInTheDocument()
		// The search narrows the tiles by name.
		fireEvent.change(within(picker).getByRole("searchbox", { name: "Search umas" }), { target: { value: "oguri" } })
		expect(within(picker).queryByRole("button", { name: /Maruzensky/ })).not.toBeInTheDocument()
		fireEvent.click(within(picker).getByRole("button", { name: /Oguri Cap\s*2 teams/ }))
		await waitFor(() =>
			expect(galleryFeedFetch).toHaveBeenLastCalledWith({ kind: "cm", id: 19 }, { sort: "hot", filters: { ...NO_GALLERY_FILTERS, uma: 12 }, limit: 20 })
		)
		expect(screen.getByTestId("address").textContent).toContain("uma=12")
		expect(screen.queryByRole("dialog", { name: "Filter by uma" })).not.toBeInTheDocument()

		// The field's X clears it.
		fireEvent.click(await screen.findByRole("button", { name: "Show every uma" }))
		await waitFor(() =>
			expect(galleryFeedFetch).toHaveBeenLastCalledWith({ kind: "cm", id: 19 }, { sort: "hot", filters: NO_GALLERY_FILTERS, limit: 20 })
		)
		expect(screen.getByTestId("address").textContent).not.toContain("uma=")
	})

	it("loads more by asking for a longer list from the top", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation((_ref, { limit }) =>
			feed([row("aaaaaaa1")], { count: 30, limit, has_more: limit < 30 })
		)
		renderGallery()
		fireEvent.click(await screen.findByRole("button", { name: "Load more" }))
		await waitFor(() =>
			expect(galleryFeedFetch).toHaveBeenLastCalledWith({ kind: "cm", id: 19 }, { sort: "hot", filters: NO_GALLERY_FILTERS, limit: 40 })
		)
		await waitFor(() => expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument())
	})

	it("moves the vote at once and puts it back when the server says no", async () => {
		// The answer is held back so the vote can be seen before it arrives.
		let answer: (response: Response) => void = () => undefined
		vi.mocked(galleryVote).mockImplementation(() => new Promise((resolve) => (answer = resolve)))
		renderGallery()
		const [first] = await screen.findAllByRole("article")
		fireEvent.click(within(first).getByRole("button", { name: /^Upvote/ }))
		expect(await within(first).findByRole("button", { name: /Take back your upvote \(score 15/ })).toBeInTheDocument()
		answer(new Response(JSON.stringify({ error: "Your account can't vote in the gallery." }), { status: 403 }))
		await waitFor(() => expect(within(first).getByRole("button", { name: /^Upvote \(score 14/ })).toBeInTheDocument())
		expect(toast.error).toHaveBeenCalledWith("Your account can't vote in the gallery.")
	})

	it("downvotes a post, then takes it back with the same arrow", async () => {
		vi.mocked(galleryVote).mockImplementation((_id, choice) =>
			json(choice === "down" ? { score: 13, my_vote: "down" } : { score: 14, my_vote: "none" })
		)
		renderGallery()
		const [first] = await screen.findAllByRole("article")
		fireEvent.click(within(first).getByRole("button", { name: /^Downvote/ }))
		const pressed = await within(first).findByRole("button", { name: /Take back your downvote \(score 13/ })
		expect(vi.mocked(galleryVote)).toHaveBeenCalledWith("aaaaaaa1", "down")
		fireEvent.click(pressed)
		await waitFor(() => expect(vi.mocked(galleryVote)).toHaveBeenLastCalledWith("aaaaaaa1", "none"))
		expect(await within(first).findByRole("button", { name: /^Downvote \(score 14/ })).toBeInTheDocument()
	})

	it("asks a guest to sign in instead of voting, with a way to do it", async () => {
		auth.isLoggedIn = false
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("aaaaaaa1", { my_vote: null })]))
		renderGallery()
		const [first] = await screen.findAllByRole("article")
		fireEvent.click(within(first).getByRole("button", { name: /^Upvote/ }))
		expect(toast).toHaveBeenCalledWith(
			"Sign in to vote on teams.",
			expect.objectContaining({ action: expect.objectContaining({ label: "Sign in" }) })
		)
		expect(galleryVote).not.toHaveBeenCalled()
		expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login")
	})

	it("marks your own post and shows it above the list", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() =>
			feed([row("mine0001", { is_mine: true, my_vote: "none" }), row("bbbbbbb2")])
		)
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(fullPost(id, { is_mine: true })))
		renderGallery(undefined, teamsValue({
			teams: [{ key: "t1", id: 7, kind: "cm", event: 19, name: "", members: [], notes: [], is_focus: false, post: "mine0001" }] as unknown as PvpTeamsContextType["teams"],
		}))
		const [mine] = await screen.findAllByRole("article")
		expect(within(mine).getByText("You")).toBeInTheDocument()
		expect(within(mine).queryByRole("button", { name: /vote/i })).not.toBeInTheDocument()
		expect(await screen.findByText("Your post")).toBeInTheDocument()
		expect(screen.getByText("Score 14")).toBeInTheDocument()
	})

	it("offers to post when you have not", async () => {
		const { onOpenMyTeam } = renderGallery()
		fireEvent.click(await screen.findByRole("button", { name: "Post a team" }))
		expect(onOpenMyTeam).toHaveBeenCalled()
	})

	it("says so when nobody has posted", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([], { umas: [] }))
		const { onOpenMyTeam } = renderGallery()
		expect(await screen.findByText("Nobody has posted a team for Libra Cup yet.")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Build yours on My team" }))
		expect(onOpenMyTeam).toHaveBeenCalled()
	})

	it("offers to try again when the feed fails", async () => {
		vi.mocked(galleryFeedFetch).mockImplementationOnce(() => json({}, 500))
		renderGallery()
		fireEvent.click(await screen.findByRole("button", { name: "Try again" }))
		expect(await screen.findAllByRole("article")).toHaveLength(3)
	})
})

describe("the feed's filters", () => {
	/** What an API with every filter sends beside the uma choices. */
	const CHOICES: Partial<GalleryFeed> = {
		cards: [{ support_card: 302, count: 2 }, { support_card: 303, count: 1 }],
		styles: [
			{ style: "front", at_least: 1, count: 3 },
			{ style: "front", at_least: 2, count: 1 },
			{ style: "late", at_least: 1, count: 2 },
		],
		supporters: {
			count: 3,
			tiers: [
				{ tier_name: "Junior Class", gallery_style: "rose", count: 2 },
				{ tier_name: "Senior Class", gallery_style: "ssr", count: 1 },
			],
		},
	}
	const asked = (filters: Partial<GalleryFilters>) =>
		waitFor(() =>
			expect(galleryFeedFetch).toHaveBeenLastCalledWith(
				{ kind: "cm", id: 19 },
				{ sort: "hot", filters: { ...NO_GALLERY_FILTERS, ...filters }, limit: 20 }
			)
		)
	const address = () => new URLSearchParams(screen.getByTestId("address").textContent!.split("?")[1])

	beforeEach(() => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("aaaaaaa1")], CHOICES))
	})

	it("finds teams with a support card, offering only the cards the API counted", async () => {
		renderGallery()
		fireEvent.click(await screen.findByRole("button", { name: "Filter by support card: any card" }))
		const picker = screen.getByRole("dialog", { name: "Filter by support card" })
		expect(within(picker).getByRole("button", { name: /Future Card\s*1 team$/ })).toBeInTheDocument()
		fireEvent.change(within(picker).getByRole("searchbox", { name: "Search cards" }), { target: { value: "kitasan" } })
		expect(within(picker).queryByRole("button", { name: /Future Card/ })).not.toBeInTheDocument()
		fireEvent.click(within(picker).getByRole("button", { name: /Kitasan Black\s*2 teams/ }))
		await asked({ card: 302 })
		expect(address().get("card")).toBe("302")
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		expect(await screen.findByRole("button", { name: "Filter by support card: Kitasan Black" })).toHaveFocus()
	})

	it("builds a style mix without closing, and takes a count off when it is pressed again", async () => {
		renderGallery()
		fireEvent.click(await screen.findByRole("button", { name: "Filter by styles: any styles" }))
		const picker = screen.getByRole("dialog", { name: "Filter by styles" })
		// A count no team has is not offered.
		expect(within(picker).queryByRole("button", { name: /^3 Front/ })).not.toBeInTheDocument()
		// Nor is a style nobody ran.
		expect(within(picker).getAllByRole("listitem").map((item) => item.getAttribute("aria-label"))).toEqual(["Front", "Late"])
		fireEvent.click(within(picker).getByRole("button", { name: "1+ Late, 2 teams" }))
		await asked({ styles: ["late"] })
		fireEvent.click(await within(picker).findByRole("button", { name: "2+ Front, 1 team" }))
		await asked({ styles: ["front", "front", "late"] })
		expect(address().get("styles")).toBe("front,front,late")
		expect(screen.getByRole("button", { name: "Filter by styles: 2 Front, 1 Late" })).toBeInTheDocument()
		const chosen = await within(picker).findByRole("button", { name: "1+ Late, 2 teams" })
		expect(chosen).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(chosen)
		await asked({ styles: ["front", "front"] })
		fireEvent.keyDown(window, { key: "Escape" })
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
	})

	it("shows supporters' teams, or one tier's", async () => {
		renderGallery()
		fireEvent.click(await screen.findByRole("button", { name: "Filter by supporters: everyone" }))
		fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Supporters\s*3 teams/ }))
		await asked({ supporters: "all" })
		expect(address().get("supporters")).toBe("all")
		fireEvent.click(await screen.findByRole("button", { name: "Filter by supporters: Supporters" }))
		fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Senior Class\s*1 team/ }))
		await asked({ supporters: "Senior Class" })
		fireEvent.click(await screen.findByRole("button", { name: "Show everyone" }))
		await asked({ supporters: null })
	})

	it("opens a link with every filter on, and one press shows every team again", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation((_ref, { filters }) =>
			filters.card ? feed([], { ...CHOICES, umas: [], cards: [] }) : feed([row("aaaaaaa1")], CHOICES)
		)
		renderGallery("/app/pvp?event=cm-19&view=gallery&uma=12&card=302&styles=late,front&supporters=all")
		await asked({ uma: 12, card: 302, styles: ["front", "late"], supporters: "all" })
		expect(await screen.findByText("No teams match.")).toBeInTheDocument()
		expect(screen.queryByText(/Nobody has posted/)).not.toBeInTheDocument()
		// Each filter still shows, so each can be taken off alone.
		expect(screen.getByRole("button", { name: "Filter by uma: Oguri Cap" })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Filter by support card: Kitasan Black" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Show every team" }))
		await asked({})
		expect(address().toString()).toBe("event=cm-19&view=gallery")
	})

	it("keeps the filters when a post opens", async () => {
		renderGallery("/app/pvp?event=cm-19&view=gallery&card=302&styles=late")
		const [first] = await screen.findAllByRole("article")
		fireEvent.click(within(first).getByRole("link", { name: /^Open/ }))
		await panel()
		expect(address().get("card")).toBe("302")
		expect(address().get("styles")).toBe("late")
	})

	it("draws only the uma filter for an API that sends no other choices", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("aaaaaaa1")]))
		renderGallery()
		expect(await screen.findByRole("button", { name: "Filter by uma: any uma" })).toBeInTheDocument()
		expect(screen.getAllByRole("button", { name: /^Filter by/ })).toHaveLength(1)
	})

	// By role: the trophy on a winner's card is labelled "Won the Finals" too.
	const wonSwitch = () => screen.queryByRole("switch", { name: "Won the Finals" })

	it("shows only the teams that won the Finals, and turns off again", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("aaaaaaa1")], { ...CHOICES, won: 2 }))
		renderGallery("/app/pvp?event=cm-19&view=gallery&sort=top&uma=41")
		const lastAsked = (won: boolean) =>
			waitFor(() =>
				expect(galleryFeedFetch).toHaveBeenLastCalledWith(
					{ kind: "cm", id: 19 }, { sort: "top", filters: { ...NO_GALLERY_FILTERS, uma: 41, won }, limit: 20 }
				)
			)
		expect(await screen.findByRole("switch", { name: "Won the Finals" })).toHaveAttribute("aria-checked", "false")
		fireEvent.click(wonSwitch()!)
		await lastAsked(true)
		expect(wonSwitch()).toHaveAttribute("aria-checked", "true")
		expect(address().toString()).toBe("event=cm-19&view=gallery&sort=top&uma=41&won=1")
		fireEvent.click(wonSwitch()!)
		// The list without it is still in the cache, so nothing new is asked.
		await waitFor(() => expect(wonSwitch()).toHaveAttribute("aria-checked", "false"))
		expect(address().has("won")).toBe(false)
	})

	it("offers no win switch when no team won, or when the API doesn't know wins", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("aaaaaaa1")], { ...CHOICES, won: 0 }))
		const { unmount } = renderGallery()
		await screen.findAllByRole("article")
		expect(wonSwitch()).not.toBeInTheDocument()
		unmount()
		// An older API ignores the parameter, so a link with it shows no switch either.
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("aaaaaaa1")], CHOICES))
		renderGallery("/app/pvp?event=cm-19&view=gallery&won=1")
		await screen.findAllByRole("article")
		expect(wonSwitch()).not.toBeInTheDocument()
	})

	it("ignores a win filter carried over to a League of Heroes, which has no Finals", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("aaaaaaa1")], { ...CHOICES, won: 0 }))
		const loh = { ...LIBRA, event_type: "league_of_heroes", loh_number: 1 } as unknown as RaceEvent
		renderGallery("/app/pvp?event=loh-19&view=gallery&won=1", teamsValue(), vi.fn(), loh)
		await screen.findAllByRole("article")
		expect(wonSwitch()).not.toBeInTheDocument()
		expect(galleryFeedFetch).toHaveBeenLastCalledWith({ kind: "loh", id: 19 }, { sort: "hot", filters: NO_GALLERY_FILTERS, limit: 20 })
	})

	it("keeps the switch and the picked uma when she never won, so either can be taken off", async () => {
		// The API's choices while the filter is on: winners only, and she isn't one.
		vi.mocked(galleryFeedFetch).mockImplementation((_ref, { filters }) =>
			filters.won && filters.uma === 12
				? feed([], { ...CHOICES, umas: [{ uma: 41, count: 1 }], won: 0 })
				: feed([row("aaaaaaa1")], { ...CHOICES, won: filters.uma === 12 ? 0 : 1 })
		)
		renderGallery("/app/pvp?event=cm-19&view=gallery&uma=12&won=1")
		expect(await screen.findByText("No winning Oguri Cap yet.")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Filter by uma: Oguri Cap" }))
		const picker = screen.getByRole("dialog", { name: "Filter by uma" })
		expect(within(picker).getByRole("button", { name: /Oguri Cap\s*0 teams/ })).toHaveAttribute("aria-pressed", "true")
		expect(within(picker).getByRole("button", { name: /Maruzensky\s*1 team$/ })).toBeInTheDocument()
		fireEvent.keyDown(window, { key: "Escape" })
		fireEvent.click(wonSwitch()!)
		await asked({ uma: 12 })
		await screen.findAllByRole("article")
		// Off, with nothing for it to find: gone.
		expect(wonSwitch()).not.toBeInTheDocument()
		expect(address().get("uma")).toBe("12")
	})

	it.each([
		["won=1", "No winning teams yet."],
		["won=1&card=302", "No winning teams match."],
		["won=1&uma=12&styles=late", "No winning teams match."],
		// Not in the catalogue, so there is no name to say.
		["won=1&uma=999", "No winning teams match."],
		["won=yes&uma=12", "No teams match."],
	])("says why nothing shows for %s, and one press shows every team", async (query, text) => {
		vi.mocked(galleryFeedFetch).mockImplementation((_ref, { filters }) =>
			filters.uma || filters.card || filters.won ? feed([], { ...CHOICES, umas: [], won: 0 }) : feed([row("aaaaaaa1")], { ...CHOICES, won: 0 })
		)
		renderGallery(`/app/pvp?event=cm-19&view=gallery&${query}`)
		expect(await screen.findByText(text)).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Show every team" }))
		await asked({})
		await screen.findAllByRole("article")
		expect(address().toString()).toBe("event=cm-19&view=gallery")
	})

	it("sends won=1 only while the filter is on", async () => {
		// The real request, which every other test here replaces.
		const { galleryFeedFetch: request } = await vi.importActual<typeof import("../services/galleryFetchCalls")>("../services/galleryFetchCalls")
		const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(() => json({}))
		const sent = async (won: boolean) => {
			await request({ kind: "cm", id: 19 }, { sort: "hot", filters: { ...NO_GALLERY_FILTERS, uma: 12, won }, limit: 20 })
			return new URL(String(fetched.mock.lastCall![0]), "http://api.test").search
		}
		expect(await sent(true)).toBe("?sort=hot&limit=20&uma=12&won=1")
		expect(await sent(false)).toBe("?sort=hot&limit=20&uma=12")
		fetched.mockRestore()
	})
})

describe("copying one deck", () => {
	const OPEN = "/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1"
	const myTeam = (members: PvpTeamMember[], extra: Partial<PvpTeam> = {}) =>
		({ key: "t1", id: 7, kind: "cm", event: 19, name: "", members, notes: [], is_focus: false, post: null, ...extra }) as unknown as PvpTeam
	const OGURI: PvpTeamMember = {
		position: 1, uma: 12, style: "pace", is_debuffer: true, cards: [{ slot: 1, support_card: 303 }],
	}

	async function openDeck(teams: PvpTeam[]) {
		const rendered = renderGallery(OPEN, teamsValue({ teams }))
		fireEvent.click(await screen.findByRole("button", { name: "Copy Maruzensky's deck" }))
		return { ...rendered, dialog: await screen.findByRole("dialog", { name: "Copy Maruzensky's deck" }) }
	}

	beforeEach(() => {
		vi.mocked(galleryCopy).mockImplementation(() => json({ kind: "cm", event: 19, members: TEAM }))
	})

	it("asks before it replaces cards, and changes nothing on no", async () => {
		const { teams, dialog } = await openDeck([myTeam([OGURI])])
		fireEvent.click(within(dialog).getByRole("button", { name: /Spot 2.*Oguri Cap.*1 card/ }))
		expect(within(dialog).getByText("Replace Oguri Cap's 1 card?")).toBeInTheDocument()
		fireEvent.click(within(dialog).getByRole("button", { name: "Keep them" }))
		expect(within(dialog).getByRole("button", { name: /Spot 2/ })).toBeInTheDocument()
		expect(galleryCopy).not.toHaveBeenCalled()
		expect(teams.editTeam).not.toHaveBeenCalled()
	})

	it("puts the cards on the chosen spot, keeps who is there, and names a card left out", async () => {
		const { teams, dialog } = await openDeck([myTeam([OGURI])])
		fireEvent.click(within(dialog).getByRole("button", { name: /Spot 2/ }))
		fireEvent.click(within(dialog).getByRole("button", { name: "Replace" }))
		// Card 303 is not out by the event, so the deck arrives without it.
		await waitFor(() =>
			expect(teams.editTeam).toHaveBeenCalledWith("t1", { members: [{ ...OGURI, cards: [{ slot: 1, support_card: 302 }] }] })
		)
		// Counted once, like a copy of the whole team.
		expect(galleryCopy).toHaveBeenCalledTimes(1)
		expect(galleryCopy).toHaveBeenCalledWith("aaaaaaa1")
		expect(toast.success).toHaveBeenCalledWith(
			"Deck copied to Team 1, spot 2.",
			expect.objectContaining({ description: expect.stringContaining("Left out Future Card") })
		)
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
	})

	it("fills a spot with no cards without asking", async () => {
		const { teams, dialog } = await openDeck([myTeam([{ ...OGURI, cards: [] }])])
		fireEvent.click(within(dialog).getByRole("button", { name: /Spot 2.*No cards/ }))
		await waitFor(() => expect(teams.editTeam).toHaveBeenCalled())
	})

	it("adds the post's uma to an empty spot, unless she is on the team already", async () => {
		const { teams, dialog } = await openDeck([myTeam([OGURI], { name: "Mine" }), myTeam([{ ...TEAM[0], position: 2 }], { key: "t2" })])
		const second = within(dialog).getByRole("region", { name: "Team 2" })
		expect(within(second).getAllByRole("button")).toHaveLength(1)
		fireEvent.click(within(within(dialog).getByRole("region", { name: "Mine" })).getByRole("button", { name: /Spot 1.*Add Maruzensky/ }))
		await waitFor(() =>
			expect(teams.editTeam).toHaveBeenCalledWith("t1", {
				members: [{ position: 0, uma: 41, style: "front", cards: [{ slot: 1, support_card: 302 }], parents: [] }, OGURI],
			})
		)
	})

	it("starts a team for a guest with none", async () => {
		auth.isLoggedIn = false
		auth.account = null
		const { teams, dialog } = await openDeck([])
		fireEvent.click(within(dialog).getByRole("button", { name: "New team" }))
		await waitFor(() =>
			expect(teams.createTeam).toHaveBeenCalledWith({ kind: "cm", id: 19 }, {
				members: [{ position: 0, uma: 41, style: "front", cards: [{ slot: 1, support_card: 302 }], parents: [] }],
			})
		)
	})

	it("offers no new team at the limit for the event", async () => {
		const full = Array.from({ length: 5 }, (_, at) => myTeam([], { key: `t${at}` }))
		const { dialog } = await openDeck(full)
		expect(within(dialog).queryByRole("button", { name: "New team" })).not.toBeInTheDocument()
	})

	it("shows a refused copy inside the dialog and leaves the team alone", async () => {
		vi.mocked(galleryCopy).mockImplementation(() => json({ error: "This team isn't available any more." }, 404))
		const { teams, dialog } = await openDeck([myTeam([{ ...OGURI, cards: [] }])])
		fireEvent.click(within(dialog).getByRole("button", { name: /Spot 2/ }))
		expect(await within(dialog).findByRole("alert")).toHaveTextContent("This team isn't available any more.")
		expect(teams.editTeam).not.toHaveBeenCalled()
	})
})

describe("the post panel", () => {
	it("opens from its link, counts one view and draws the team with its caption in full", async () => {
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const open = await panel()
		expect(await within(open).findByText("Maruzensky")).toBeInTheDocument()
		expect(within(open).getByText("Kitasan Black")).toBeInTheDocument()
		expect(within(open).getByText("Caption aaaaaaa1")).toBeInTheDocument()
		expect(within(open).getByText("3 copies")).toBeInTheDocument()
		expect(galleryView).toHaveBeenCalledTimes(1)
		expect(galleryView).toHaveBeenCalledWith("aaaaaaa1")
	})

	it("shows the strategy under the team, and no section without one", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) =>
			json(fullPost(id, { strategy: id === "aaaaaaa1" ? "Pace in front.\nEnd closes." : "" }))
		)
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const open = await panel()
		const strategy = await within(open).findByRole("region", { name: "Strategy" })
		expect(strategy).toHaveTextContent("Pace in front. End closes.")
		fireEvent.click(screen.getByRole("button", { name: "Next team" }))
		await waitFor(() => expect(screen.getByTestId("address").textContent).toContain("post=bbbbbbb2"))
		await within(await panel()).findByText("Caption bbbbbbb2")
		expect(screen.queryByRole("region", { name: "Strategy" })).not.toBeInTheDocument()
	})

	it("opens from the list and closes back to it", async () => {
		renderGallery()
		const [first] = await screen.findAllByRole("article")
		fireEvent.click(within(first).getByRole("link", { name: /^Open/ }))
		await panel()
		expect(screen.getByTestId("address").textContent).toContain("post=aaaaaaa1")
		fireEvent.click(screen.getByRole("button", { name: "Close" }))
		await waitFor(() => expect(screen.getByTestId("address").textContent).not.toContain("post="))
		// The post slides out before it leaves the page.
		await waitFor(() => expect(screen.queryByRole("region", { name: "Poster free's team" })).not.toBeInTheDocument())
	})

	it("steps to the next team in the list", async () => {
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		await panel()
		await screen.findAllByRole("article")
		expect(screen.getByRole("button", { name: "Previous team" })).toBeDisabled()
		fireEvent.click(screen.getByRole("button", { name: "Next team" }))
		await waitFor(() => expect(screen.getByTestId("address").textContent).toContain("post=bbbbbbb2"))
	})

	it("copies the team into My team, minus what is not out by the event", async () => {
		vi.mocked(galleryCopy).mockImplementation(() => json({ kind: "cm", event: 19, members: TEAM }))
		const { teams } = renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		fireEvent.click(await screen.findByRole("button", { name: "Copy to My team" }))
		await waitFor(() => expect(teams.createTeam).toHaveBeenCalled())
		expect(teams.createTeam).toHaveBeenCalledWith({ kind: "cm", id: 19 }, {
			members: [{ position: 0, uma: 41, style: "front", cards: [{ slot: 1, support_card: 302 }], parents: [] }],
		})
		expect(toast.success).toHaveBeenCalledWith("Copied to My team.", expect.anything())
	})

	it("marks a debuffer with the guides' D in the feed and the post, her empty slots drawn, and a copy keeps her mark", async () => {
		const debuffer: PvpTeamMember = { position: 1, uma: 12, style: "end", cards: [], is_debuffer: true }
		vi.mocked(galleryFeedFetch).mockImplementation(() =>
			feed([row("aaaaaaa1", { umas: [{ uma: 41, style: "front" }, { uma: 12, style: "end", is_debuffer: true }] })])
		)
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(fullPost(id, { team: [...TEAM, debuffer] })))
		vi.mocked(galleryCopy).mockImplementation(() => json({ kind: "cm", event: 19, members: [...TEAM, debuffer] }))
		const { teams } = renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const open = await panel()
		await within(open).findByText("Maruzensky")
		const decks = within(open).getAllByRole("list", { name: /deck$/ })
		expect(within(decks[1]).getAllByText("Empty")).toHaveLength(6)
		expect(within(open).getAllByRole("img", { name: "Debuffer" })).toHaveLength(1)
		const [article] = await screen.findAllByRole("article")
		expect(within(article).getAllByRole("img", { name: "Debuffer" })).toHaveLength(1)
		fireEvent.click(await screen.findByRole("button", { name: "Copy to My team" }))
		await waitFor(() => expect(teams.createTeam).toHaveBeenCalled())
		const [, content] = vi.mocked(teams.createTeam).mock.calls[0]
		expect(content?.members?.[1]).toEqual({ ...debuffer, parents: [] })
	})

	it("copies the permanent /post link", async () => {
		const writeText = vi.fn(() => Promise.resolve())
		Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		fireEvent.click(await screen.findByRole("button", { name: "Copy link" }))
		await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/post/aaaaaaa1`))
	})

	it("shows the viewer's own save on the open team, before Copy link", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(fullPost(id, { my_save: true })))
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const saved = await screen.findByRole("button", { name: "Saved" })
		expect(saved).toHaveAttribute("aria-pressed", "true")
		const copy = screen.getByRole("button", { name: "Copy link" })
		expect(saved.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
	})

	it("says when a post is not available", async () => {
		vi.mocked(galleryPostFetch).mockImplementation(() => json({ error: "This team isn't available any more." }, 404))
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=gone0000")
		expect(await screen.findByText("This team isn't available any more.")).toBeInTheDocument()
		expect(galleryView).not.toHaveBeenCalled()
	})

	it("keeps the post open when Escape closes a report over it", async () => {
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		fireEvent.click(await screen.findByRole("button", { name: "Report" }))
		const report = await screen.findByRole("dialog", { name: "Report this team" })
		fireEvent.keyDown(within(report).getAllByRole("radio")[0], { key: "Escape" })
		// The browser's answer to Escape on a modal dialog, which jsdom does not send.
		fireEvent(report, new Event("cancel", { cancelable: true }))
		await waitFor(() => expect(screen.queryByRole("dialog", { name: "Report this team" })).not.toBeInTheDocument())
		expect(screen.getByRole("region", { name: "Poster free's team" })).toBeInTheDocument()
		expect(screen.getByTestId("address").textContent).toContain("post=aaaaaaa1")
	})

	it("shows a refused report inside the dialog", async () => {
		vi.mocked(galleryReport).mockImplementation(() => json({ error: "You already reported this." }, 409))
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		fireEvent.click(await screen.findByRole("button", { name: "Report" }))
		const report = await screen.findByRole("dialog", { name: "Report this team" })
		fireEvent.click(within(report).getAllByRole("radio")[0])
		fireEvent.click(within(report).getByRole("button", { name: "Send report" }))
		expect(await within(report).findByRole("alert")).toHaveTextContent("You already reported this.")
	})

	it("draws each comment state", async () => {
		const comment = (id: number, extra: Partial<GalleryComment>): GalleryComment => ({
			id, state: "visible", body: `Body ${id}`, created_at: "2026-10-11T00:00:00Z", edited: false,
			earlier_version: false, is_author: false, is_mine: false, poster: poster(null), score: 0, my_vote: "none", replies: [], ...extra,
		})
		vi.mocked(galleryCommentsFetch).mockImplementation(() =>
			json({
				count: 2, page: 1, has_more: false,
				results: [
					comment(1, { earlier_version: true, edited: true, replies: [comment(2, { is_author: true })] }),
					comment(3, { state: "deleted", body: "", poster: null, replies: [comment(4, {})] }),
				],
			})
		)
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		expect(await screen.findByText("On an earlier version of this team")).toBeInTheDocument()
		expect(screen.getByText("(edited)")).toBeInTheDocument()
		expect(screen.getByText("Author")).toBeInTheDocument()
		expect(screen.getByText("[deleted]")).toBeInTheDocument()
		expect(screen.getByText("Body 4")).toBeInTheDocument()
		expect(screen.getAllByRole("button", { name: "Reply" }).length).toBeGreaterThan(0)
	})

	it("tapes only the comment the API says to, which is ordinary in every other way", async () => {
		const comment = (id: number, extra: Partial<GalleryComment>): GalleryComment => ({
			id, state: "visible", body: `Body ${id}`, created_at: "2026-10-11T00:00:00Z", edited: false,
			earlier_version: false, is_author: false, is_mine: false, poster: poster(null), score: 0, my_vote: "none", replies: [], ...extra,
		})
		vi.mocked(galleryCommentsFetch).mockImplementation(() =>
			json({
				count: 2, page: 1, has_more: false,
				// The first is from an API older than flair, which sends no key at all.
				results: [comment(1, { is_mine: true }), comment(2, { is_mine: true, flair: { title: "Web Developer", look: "hazard_tape" } })],
			})
		)
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const body = await screen.findByText("Body 2")
		const plain = screen.getByText("Body 1")
		expect(body.closest(".comment-tape")).not.toBeNull()
		expect(plain.closest(".comment-tape")).toBeNull()
		// The same words in the same place and style as the comment beside it.
		expect(body.className).toBe(plain.className)
		const names = screen.getAllByText("Poster free").filter((name) => name.closest("section[aria-label=Comments]"))
		expect(names).toHaveLength(2)
		expect(names[0].className).toBe(names[1].className)
		// The strip is CSS alone, so there is nothing extra to read out.
		expect(body.closest(".comment-tape")!.children).toHaveLength(plain.parentElement!.children.length)
		fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1])
		expect(screen.getByRole("textbox", { name: "Edit your comment" })).toHaveValue("Body 2")
	})

	it("puts a title beside a name as it was typed, in the tier chip's lettering", async () => {
		vi.mocked(galleryCommentsFetch).mockImplementation(() =>
			json({
				count: 1, page: 1, has_more: false,
				results: [{
					id: 1, state: "visible", body: "Nice", created_at: "2026-10-11T00:00:00Z", edited: false,
					earlier_version: false, is_author: false, is_mine: false, poster: poster(null), score: 0, my_vote: "none", replies: [],
					flair: { title: "PvP Advisor", look: null },
				}],
			})
		)
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const title = await screen.findByText("PvP Advisor")
		expect(title).toHaveClass("gallery-chip", "gallery-chip--title")
		// Never one of the paid tiers' looks.
		expect(title).not.toHaveAttribute("data-gallery-style")
		expect(screen.getByText("Nice").closest(".comment-tape")).toBeNull()
	})

	it("offers no Reply without a display name, and says what to set", async () => {
		auth.account = { display_name: "" }
		vi.mocked(galleryCommentsFetch).mockImplementation(() =>
			json({
				count: 1, page: 1, has_more: false,
				results: [{
					id: 1, state: "visible", body: "Nice", created_at: "2026-10-11T00:00:00Z", edited: false,
					earlier_version: false, is_author: false, is_mine: false, poster: poster(null), score: 0, my_vote: "none", replies: [],
				}],
			})
		)
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		expect(await screen.findByText("Nice")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Reply" })).not.toBeInTheDocument()
		expect(screen.getByRole("link", { name: "Set a display name" })).toHaveAttribute("href", "/account")
	})

	it("gives a comment a thumbs-up at once, then keeps the server's score", async () => {
		vi.mocked(galleryCommentsFetch).mockImplementation(() =>
			json({
				count: 1, page: 1, has_more: false,
				results: [{
					id: 7, state: "visible", body: "Strong pick", created_at: "2026-10-11T00:00:00Z", edited: false,
					earlier_version: false, is_author: false, is_mine: false, poster: poster(null), score: 1, my_vote: "none", replies: [],
				}],
			})
		)
		vi.mocked(galleryCommentVote).mockImplementation(() => json({ score: 5, my_vote: "up" }))
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		fireEvent.click(await screen.findByRole("button", { name: "Give a thumbs-up (score 1)" }))
		await waitFor(() => expect(vi.mocked(galleryCommentVote)).toHaveBeenCalledWith(7, "up"))
		const pressed = await screen.findByRole("button", { name: "Take back your thumbs-up (score 5)" })
		expect(pressed).toHaveAttribute("aria-pressed", "true")
	})

	it("switches a thumbs-up to a thumbs-down", async () => {
		vi.mocked(galleryCommentsFetch).mockImplementation(() =>
			json({
				count: 1, page: 1, has_more: false,
				results: [{
					id: 7, state: "visible", body: "Strong pick", created_at: "2026-10-11T00:00:00Z", edited: false,
					earlier_version: false, is_author: false, is_mine: false, poster: poster(null), score: 3, my_vote: "up", replies: [],
				}],
			})
		)
		vi.mocked(galleryCommentVote).mockImplementation(() => json({ score: 1, my_vote: "down" }))
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		fireEvent.click(await screen.findByRole("button", { name: "Give a thumbs-down (score 3)" }))
		await waitFor(() => expect(vi.mocked(galleryCommentVote)).toHaveBeenCalledWith(7, "down"))
		expect(await screen.findByRole("button", { name: "Take back your thumbs-down (score 1)" })).toHaveAttribute("aria-pressed", "true")
	})
})

describe("a link to one comment (the bell's rows)", () => {
	const POST = "/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1"
	const comment = (id: number, extra: Partial<GalleryComment> = {}): GalleryComment => ({
		id, state: "visible", body: `Body ${id}`, created_at: "2026-10-11T00:00:00Z", edited: false,
		earlier_version: false, is_author: false, is_mine: false, poster: poster(null), score: 0, my_vote: "none", replies: [], ...extra,
	})
	/** The thread as `pages` of top-level comments, read afresh on each request. */
	const thread = (pages: () => GalleryComment[][]) =>
		vi.mocked(galleryCommentsFetch).mockImplementation((_id, page = 1) =>
			json({ count: 0, page, has_more: page < pages().length, results: pages()[page - 1] ?? [] })
		)
	const item = (id: number) => screen.getByText(`Body ${id}`).closest<HTMLElement>("[data-comment-id]")!
	const address = () => screen.getByTestId("address").textContent
	/**
	 * The comment in view: focus on it, the mark on it alone, and the address
	 * without it. The address is waited for: it is cleaned in an effect of its
	 * own, which can run after the focus has moved.
	 */
	const arrivedAt = async (id: number) => {
		await waitFor(() => expect(item(id)).toHaveFocus())
		expect(item(id)).toHaveClass("comment-item--marked")
		expect(document.querySelectorAll(".comment-item--marked")).toHaveLength(1)
		await waitFor(() => expect(address()).toBe(POST))
	}

	it("goes to the comment and drops it from the address, keeping the post", async () => {
		thread(() => [[comment(1), comment(2)]])
		renderGallery(`${POST}&comment=2`)
		await screen.findByText("Body 2")
		await arrivedAt(2)
	})

	it("goes to a reply itself, on a later page of the thread", async () => {
		thread(() => [[comment(1)], [comment(2)], [comment(3, { replies: [comment(4), comment(5)] })], [comment(6)]])
		renderGallery(`${POST}&comment=5`)
		await screen.findByText("Body 5")
		await arrivedAt(5)
		// It stopped at the page the reply is on.
		expect(vi.mocked(galleryCommentsFetch).mock.calls.map(([, page]) => page)).toEqual([1, 2, 3])
	})

	it("answers the same row again, and asks a thread already open for what is new", async () => {
		let written = [comment(1)]
		thread(() => [written])
		renderGallery(`${POST}&comment=2`)
		await screen.findByText("Body 1")
		await waitFor(() => expect(address()).toBe(POST))
		// Not there: the thread itself has the focus, and nothing is marked or said.
		await waitFor(() => expect(screen.getByRole("region", { name: "Comments" })).toHaveFocus())
		expect(document.querySelector(".comment-item--marked")).toBeNull()

		written = [comment(1), comment(2)]
		fireEvent.click(screen.getByRole("link", { name: "The bell's row" }))
		await screen.findByText("Body 2")
		await arrivedAt(2)
		// A third time, with the comment already on screen: no request, the same landing.
		act(() => (document.activeElement as HTMLElement).blur())
		const asked = vi.mocked(galleryCommentsFetch).mock.calls.length
		fireEvent.click(screen.getByRole("link", { name: "The bell's row" }))
		await arrivedAt(2)
		expect(vi.mocked(galleryCommentsFetch).mock.calls).toHaveLength(asked)
	})

	it("shows the thread's own error, and stops, when it doesn't load", async () => {
		vi.mocked(galleryCommentsFetch).mockImplementation(() => json({}, 500))
		renderGallery(`${POST}&comment=2`)
		expect(await screen.findByText("The comments didn't load.")).toBeInTheDocument()
		await waitFor(() => expect(address()).toBe(POST))
	})

	it.each([
		{ where: "on top of the comment", left: 0, docked: "retracted" },
		{ where: "beside it", left: 500, docked: null },
	])("puts the pinned Rankings window away only when it is $where", async ({ left, docked }) => {
		localStorage.setItem("rankings-pin", "guides")
		resetRankingsPinForTests()
		const rankings = document.body.appendChild(document.createElement("aside"))
		rankings.id = "rankings-window"
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
			return new DOMRect(this === rankings ? left : 100, 100, 300, 300)
		})
		thread(() => [[comment(1), comment(2)]])
		renderGallery(`${POST}&comment=2`)
		await screen.findByText("Body 2")
		await arrivedAt(2)
		expect(localStorage.getItem("rankings-pin-docked")).toBe(docked)
		// Still pinned, whichever: one press of its edge tab brings it back.
		expect(localStorage.getItem("rankings-pin")).toBe("guides")
		vi.mocked(Element.prototype.getBoundingClientRect).mockRestore()
		rankings.remove()
		localStorage.clear()
		resetRankingsPinForTests()
	})

	it("leaves someone who is writing where they are", async () => {
		let next: (response: Response) => void = () => {}
		vi.mocked(galleryCommentsFetch).mockImplementation((_id, page) =>
			page === 1
				? json({ count: 2, page: 1, has_more: true, results: [comment(1)] })
				: new Promise((resolve) => { next = resolve })
		)
		renderGallery(`${POST}&comment=2`)
		const box = await screen.findByRole("textbox", { name: "Your comment" })
		await screen.findByText("Body 1")
		act(() => box.focus())
		await act(async () => next(await json({ count: 2, page: 2, has_more: false, results: [comment(2)] })))
		expect(await screen.findByText("Body 2")).toBeInTheDocument()
		await waitFor(() => expect(item(2)).toHaveClass("comment-item--marked"))
		expect(box).toHaveFocus()
	})

	it("ignores an address that names no comment", async () => {
		thread(() => [[comment(1)]])
		renderGallery(`${POST}&comment=1x`)
		await screen.findByText("Body 1")
		expect(document.querySelector(".comment-item--marked")).toBeNull()
	})
})

describe("a Finals win", () => {
	const OPEN = "/app/pvp?event=cm-19&view=gallery&post=mine0001"
	const minePost = (extra: Partial<GalleryPost> = {}) => fullPost("mine0001", { is_mine: true, team: WINNERS, win: null, ...extra })

	it("marks the winner on her card and names the group, and leaves the other cards alone", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => {
			const { umas, win } = withWin(fullPost("aaaaaaa1"))
			return feed([row("aaaaaaa1", { umas, win }), row("bbbbbbb2", { win: null }), row("ccccccc3", { umas, win: { group: null } })])
		})
		renderGallery()
		const [won, none, noGroup] = await screen.findAllByRole("article")
		expect(within(won).getByText("Won Group A")).toBeInTheDocument()
		const [winner, ...others] = within(won).getAllByRole("listitem")
		expect(within(winner).getByText("Maruzensky")).toBeInTheDocument()
		expect(within(winner).getByRole("img", { name: "Won the Finals" })).toBeInTheDocument()
		for (const other of others) expect(within(other).queryByRole("img", { name: "Won the Finals" })).not.toBeInTheDocument()
		expect(within(none).queryByText(/^Won /)).not.toBeInTheDocument()
		expect(within(noGroup).getByText("Won the Finals")).toBeInTheDocument()
	})

	it("shows the win from your own open post, on the feed's card too, then hides it", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("mine0001", { is_mine: true, win: null })]))
		vi.mocked(galleryPostFetch).mockImplementation(() => json(minePost()))
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([FINALS_WON]))
		vi.mocked(galleryPostShowResults).mockImplementation((_id, shown) => {
			const answer = shown.show_win ? withWin(minePost()) : minePost()
			// The feed's refetch answers with the same win.
			vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("mine0001", { is_mine: true, umas: answer.umas, win: answer.win })]))
			return json(answer)
		})
		renderGallery(OPEN)
		const open = await panel()
		fireEvent.click(await within(open).findByRole("button", { name: "Show the win" }))
		await waitFor(() => expect(galleryPostShowResults).toHaveBeenCalledWith("mine0001", { show_win: true }))
		expect(await within(open).findByText("Won Group A")).toBeInTheDocument()
		expect(await within(screen.getByRole("article")).findByText("Won Group A")).toBeInTheDocument()

		fireEvent.click(within(open).getByRole("button", { name: "Hide the win" }))
		await waitFor(() => expect(galleryPostShowResults).toHaveBeenLastCalledWith("mine0001", { show_win: false }))
		await waitFor(() => expect(within(open).queryByText("Won Group A")).not.toBeInTheDocument())
		expect(within(open).getByRole("button", { name: "Show the win" })).toBeInTheDocument()
	})

	it("shows the server's sentence when it says no", async () => {
		vi.mocked(galleryPostFetch).mockImplementation(() => json(minePost()))
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([FINALS_WON]))
		vi.mocked(galleryPostShowResults).mockImplementation(() => json({ error: "The Finals haven't started yet." }, 400))
		renderGallery(OPEN)
		fireEvent.click(await within(await panel()).findByRole("button", { name: "Show the win" }))
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("The Finals haven't started yet."))
	})

	it("offers nothing on someone else's post, for another team, or from an API without wins", async () => {
		const cases = [
			minePost({ is_mine: false }),
			minePost({ team: WINNERS.map((member) => ({ ...member, style: "end" as const })) }),
			minePost({ win: undefined }),
		]
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([FINALS_WON]))
		for (const post of cases) {
			vi.mocked(galleryPostFetch).mockImplementation(() => json(post))
			const { unmount } = renderGallery(OPEN)
			const open = await panel()
			await within(open).findByRole("button", { name: "Copy link" })
			await waitFor(() => expect(within(open).queryByRole("button", { name: /the win$/ })).not.toBeInTheDocument())
			unmount()
		}
		// A private log is asked for on your own post only, and the old API's not at all.
		expect(pvpRunsFetch).toHaveBeenCalledTimes(1)
	})

	it("never carries the mark into a copied team", async () => {
		vi.mocked(galleryPostFetch).mockImplementation(() => json(withWin(minePost({ is_mine: false }))))
		vi.mocked(galleryCopy).mockImplementation(() => json({ kind: "cm", event: 19, members: withWin(minePost()).team }))
		const { teams } = renderGallery(OPEN)
		const open = await panel()
		fireEvent.click(await within(open).findByRole("button", { name: "Copy to My team" }))
		await waitFor(() => expect(teams.createTeam).toHaveBeenCalledWith({ kind: "cm", id: 19 }, { members: WINNERS.map((member) => ({ ...member, parents: [] })) }))

		// Her deck alone, onto an empty spot: it takes her with it.
		fireEvent.click(within(open).getByRole("button", { name: "Copy Maruzensky's deck" }))
		fireEvent.click(await screen.findByRole("button", { name: "New team" }))
		await waitFor(() => expect(teams.createTeam).toHaveBeenLastCalledWith({ kind: "cm", id: 19 }, { members: [{ ...WINNERS[0], parents: [] }] }))
	})
})

describe("win rates", () => {
	const OPEN = "/app/pvp?event=cm-19&view=gallery&post=mine0001"
	const minePost = (extra: Partial<GalleryPost> = {}) =>
		fullPost("mine0001", { is_mine: true, team: WINNERS, win: null, win_rates: null, ...extra })
	const SHOW = { name: "Show win rates" }
	const HIDE = { name: "Hide win rates" }

	it("puts each uma's own numbers on her cell, and leaves the other cards alone", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() =>
			feed([
				// The API's order is not the row's: each is found by her id, and one may be missing.
				row("aaaaaaa1", { win: null, win_rates: { races: 20, umas: [RATES.umas[2], RATES.umas[0]] } }),
				row("bbbbbbb2", { win: null, win_rates: null }),
				row("ccccccc3"),
			])
		)
		renderGallery()
		const [shown, none, older] = await screen.findAllByRole("article")
		const [first, second, third] = within(shown).getAllByRole("listitem")
		expect(within(first).getByText("Won 12 of 20")).toBeInTheDocument()
		expect(within(second).queryByText(/^Won/)).not.toBeInTheDocument()
		expect(within(third).getByText("Won 0 of 20")).toBeInTheDocument()
		expect(shown.textContent).not.toContain("%")
		for (const card of [none, older]) expect(within(card).queryByText(/^Won/)).not.toBeInTheDocument()
	})

	it("shows them from your own open post, on the feed's card too, then hides them", async () => {
		vi.mocked(galleryFeedFetch).mockImplementation(() => feed([row("mine0001", { is_mine: true, win: null, win_rates: null })]))
		vi.mocked(galleryPostFetch).mockImplementation(() => json(minePost()))
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([TICKET]))
		vi.mocked(galleryPostShowResults).mockImplementation((_id, shown) => {
			// The feed's refetch never answers here, so its card can only have it from this.
			vi.mocked(galleryFeedFetch).mockImplementation(() => new Promise(() => {}))
			return json(minePost({ win_rates: shown.show_win_rates ? RATES : null }))
		})
		renderGallery(OPEN)
		const open = await panel()
		fireEvent.click(await within(open).findByRole("button", SHOW))
		// Only its own key goes out: naming the win too would hide it.
		await waitFor(() => expect(galleryPostShowResults).toHaveBeenCalledWith("mine0001", { show_win_rates: true }))
		expect(await within(open).findByText("Won 12 of 20")).toBeInTheDocument()
		expect(within(screen.getByRole("article")).getByText("Won 12 of 20")).toBeInTheDocument()
		// No Finals won: the win is not offered beside it.
		expect(within(open).queryByRole("button", { name: /the win$/ })).not.toBeInTheDocument()

		fireEvent.click(within(open).getByRole("button", HIDE))
		await waitFor(() => expect(galleryPostShowResults).toHaveBeenLastCalledWith("mine0001", { show_win_rates: false }))
		expect(await within(open).findByRole("button", SHOW)).toBeInTheDocument()
		expect(screen.queryByText(/^Won \d/)).not.toBeInTheDocument()
	})

	it("offers nothing on someone else's post, for a team with no race, or from an API without rates", async () => {
		const cases: Array<[GalleryPost, PvpRun]> = [
			[minePost({ is_mine: false }), TICKET],
			[minePost({ team: WINNERS.map((member) => ({ ...member, style: "end" as const })) }), TICKET],
			[minePost(), { ...TICKET, races: [] }],
			[minePost({ win_rates: undefined }), TICKET],
		]
		for (const [post, run] of cases) {
			vi.mocked(galleryPostFetch).mockImplementation(() => json(post))
			vi.mocked(pvpRunsFetch).mockClear().mockImplementation(() => json([run]))
			const { unmount } = renderGallery(OPEN)
			const open = await panel()
			await within(open).findByRole("button", { name: "Copy link" })
			if (post.is_mine) await waitFor(() => expect(pvpRunsFetch).toHaveBeenCalled())
			// Past the runs' answer, so an offer would have been drawn.
			await act(async () => {})
			expect(within(open).queryByRole("button", { name: /win rates$/ })).not.toBeInTheDocument()
			unmount()
		}
	})

	it("waits for a run that is still being saved, then reads the post again", async () => {
		vi.mocked(galleryPostFetch).mockImplementation(() => json(minePost()))
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([TICKET]))
		let saved: (response: Response) => void = () => {}
		vi.mocked(pvpRunPut).mockImplementation(() => new Promise((resolve) => (saved = resolve)))
		renderGallery(OPEN)
		const button = await within(await panel()).findByRole("button", SHOW)
		expect(button).toBeEnabled()
		fireEvent.click(screen.getByRole("button", { name: "Save a run" }))
		await waitFor(() => expect(button).toBeDisabled())
		const reads = vi.mocked(galleryPostFetch).mock.calls.length
		await waitFor(() => expect(pvpRunPut).toHaveBeenCalled())
		saved(new Response("{}", { status: 200 }))
		await waitFor(() => expect(button).toBeEnabled())
		// A ticket's save counts the rates again, so the open post does too.
		await waitFor(() => expect(galleryPostFetch).toHaveBeenCalledTimes(reads + 1))
	})
})

describe("the post dialog", () => {
	function renderDialog(displayName: string, onPosted = vi.fn(), ownPost: string | null = null, members = WINNERS, event = LIBRA) {
		render(
			<MemoryRouter>
				<TestQueryProvider>
					<PublishDialog
						teamId={5}
						event={event}
						members={members}
						parents={false}
						umasById={new Map([[41, { name: "Maruzensky (Summer)" }]])}
						displayName={displayName}
						replacing={ownPost !== null}
						ownPost={ownPost}
						onPosted={onPosted}
						onClose={vi.fn()}
					/>
				</TestQueryProvider>
			</MemoryRouter>
		)
		return onPosted
	}

	it("posts only once the box is ticked", async () => {
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(fullPost("aaaaaaa1"), 201))
		const onPosted = renderDialog("Rhondal")
		const post = await screen.findByRole("button", { name: "Post team" })
		expect(post).toBeDisabled()
		fireEvent.change(screen.getByRole("textbox", { name: /Caption/ }), { target: { value: "  Runaway blocker " } })
		fireEvent.change(screen.getByRole("textbox", { name: /Strategy/ }), { target: { value: "Pace in front.\n\nEnd closes. " } })
		fireEvent.click(screen.getByRole("checkbox"))
		fireEvent.click(post)
		await waitFor(() => expect(onPosted).toHaveBeenCalled())
		expect(pvpTeamPublish).toHaveBeenCalledWith(5, "Runaway blocker", "Pace in front.\n\nEnd closes.", { show_win: false, show_win_rates: false, show_parents: false })
	})

	const WIN_BOX = { name: "Show that Maruzensky won Group A" }
	const AGREE = { name: /Show my name/ }

	it("offers a Finals win unticked, and sends it once ticked", async () => {
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([FINALS_WON]))
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(fullPost("aaaaaaa1"), 201))
		renderDialog("Rhondal")
		const box = await screen.findByRole("checkbox", WIN_BOX)
		expect(box).not.toBeChecked()
		fireEvent.click(box)
		fireEvent.click(screen.getByRole("checkbox", AGREE))
		fireEvent.click(screen.getByRole("button", { name: "Post team" }))
		await waitFor(() => expect(pvpTeamPublish).toHaveBeenCalledWith(5, "", "", { show_win: true, show_win_rates: false, show_parents: false }))
	})

	it("starts it ticked when the event's post shows the win, whichever team that post came from", async () => {
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([FINALS_WON]))
		vi.mocked(galleryMyPosts).mockImplementation(() => json([withWin(fullPost("mine0001"))]))
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(fullPost("mine0001")))
		renderDialog("Rhondal")
		expect(await screen.findByRole("checkbox", WIN_BOX)).toBeChecked()
		fireEvent.click(screen.getByRole("checkbox", WIN_BOX))
		fireEvent.click(screen.getByRole("checkbox", AGREE))
		fireEvent.click(screen.getByRole("button", { name: "Post team" }))
		await waitFor(() => expect(pvpTeamPublish).toHaveBeenCalledWith(5, "", "", { show_win: false, show_win_rates: false, show_parents: false }))
	})

	it("keeps a shown win when the runs don't load", async () => {
		vi.mocked(pvpRunsFetch).mockImplementation(() => json({}, 500))
		vi.mocked(galleryMyPosts).mockImplementation(() => json([withWin(fullPost("mine0001"))]))
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(fullPost("mine0001")))
		renderDialog("Rhondal")
		expect(await screen.findByRole("checkbox", WIN_BOX)).toBeChecked()
		fireEvent.click(screen.getByRole("checkbox", AGREE))
		fireEvent.click(screen.getByRole("button", { name: "Post team" }))
		await waitFor(() => expect(pvpTeamPublish).toHaveBeenCalledWith(5, "", "", { show_win: true, show_win_rates: false, show_parents: false }))
	})

	it("reads the win off this team's own post when your posts don't load", async () => {
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([FINALS_WON]))
		vi.mocked(galleryMyPosts).mockImplementation(() => json({}, 500))
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(withWin(fullPost(id))))
		renderDialog("Rhondal", vi.fn(), "mine0001")
		expect(await screen.findByRole("checkbox", WIN_BOX)).toBeChecked()
	})

	it("has no win box for a team that didn't win it", async () => {
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([FINALS_WON]))
		vi.mocked(galleryMyPosts).mockImplementation(() => json([withWin(fullPost("mine0001"))]))
		renderDialog("Rhondal", vi.fn(), null, WINNERS.slice(0, 2))
		await screen.findByRole("checkbox", AGREE)
		await waitFor(() => expect(pvpRunsFetch).toHaveBeenCalled())
		expect(screen.queryByRole("checkbox", WIN_BOX)).not.toBeInTheDocument()
	})

	const RATES_BOX = { name: "Show win rates" }
	const send = () => {
		fireEvent.click(screen.getByRole("checkbox", AGREE))
		fireEvent.click(screen.getByRole("button", { name: "Post team" }))
	}
	const sent = (shown: { show_win: boolean; show_win_rates: boolean }) =>
		waitFor(() => expect(pvpTeamPublish).toHaveBeenCalledWith(5, "", "", { ...shown, show_parents: false }))
	const withRates = (extra: Partial<GalleryPost> = {}) => fullPost("mine0001", { team: WINNERS, win: null, win_rates: RATES, ...extra })

	it("offers win rates in a box of their own, unticked, before any Finals", async () => {
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([TICKET]))
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(fullPost("aaaaaaa1"), 201))
		renderDialog("Rhondal")
		const box = await screen.findByRole("checkbox", RATES_BOX)
		expect(box).not.toBeChecked()
		expect(screen.queryByRole("checkbox", WIN_BOX)).not.toBeInTheDocument()
		fireEvent.click(box)
		send()
		await sent({ show_win: false, show_win_rates: true })
	})

	it("ticks each box by its own state on the event's post", async () => {
		vi.mocked(pvpRunsFetch).mockImplementation(() => json([FINALS_WON, TICKET]))
		vi.mocked(galleryMyPosts).mockImplementation(() => json([withRates()]))
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(withRates()))
		renderDialog("Rhondal")
		// Offered once the runs are read; the rates' box was there already, from the post.
		expect(await screen.findByRole("checkbox", WIN_BOX)).not.toBeChecked()
		expect(screen.getByRole("checkbox", RATES_BOX)).toBeChecked()
		send()
		await sent({ show_win: false, show_win_rates: true })
	})

	it("keeps shown rates while the runs are loading or didn't load, for the same umas and styles only", async () => {
		vi.mocked(galleryMyPosts).mockImplementation(() => json([withRates()]))
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(withRates()))
		for (const answer of [() => new Promise<Response>(() => {}), () => json({}, 500)]) {
			vi.mocked(pvpRunsFetch).mockImplementation(answer)
			vi.mocked(pvpTeamPublish).mockClear()
			renderDialog("Rhondal")
			expect(await screen.findByRole("checkbox", RATES_BOX)).toBeChecked()
			send()
			await sent({ show_win: false, show_win_rates: true })
			cleanup()
		}
		renderDialog("Rhondal", vi.fn(), null, WINNERS.map((member) => ({ ...member, style: "end" as const })))
		await screen.findByRole("checkbox", AGREE)
		expect(screen.queryByRole("checkbox", RATES_BOX)).not.toBeInTheDocument()
	})

	it("never offers or sends them without a race, from an older API, or for a League of Heroes", async () => {
		const loh = { ...LIBRA, event_type: "league_of_heroes", loh_number: 1 } as unknown as typeof LIBRA
		const cases: Array<[PvpRun[], GalleryPost[], typeof LIBRA]> = [
			[[{ ...TICKET, races: [] }], [withRates()], LIBRA],
			[[TICKET], [withRates({ win_rates: undefined })], LIBRA],
			[[TICKET], [], loh],
		]
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(withRates()))
		for (const [runs, posts, event] of cases) {
			vi.mocked(pvpRunsFetch).mockClear().mockImplementation(() => json(runs))
			vi.mocked(galleryMyPosts).mockImplementation(() => json(posts))
			vi.mocked(pvpTeamPublish).mockClear()
			renderDialog("Rhondal", vi.fn(), null, WINNERS, event)
			await screen.findByRole("checkbox", AGREE)
			if (event === LIBRA) await waitFor(() => expect(pvpRunsFetch).toHaveBeenCalled())
			else expect(pvpRunsFetch).not.toHaveBeenCalled()
			await waitFor(() => expect(screen.queryByRole("checkbox", RATES_BOX)).not.toBeInTheDocument())
			send()
			await sent({ show_win: false, show_win_rates: false })
			cleanup()
		}
	})

	it("starts an update from the post's own words", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) =>
			json(fullPost(id, { caption: "Old caption", strategy: "Old strategy" }))
		)
		renderDialog("Rhondal", vi.fn(), "aaaaaaa1")
		expect(await screen.findByRole("textbox", { name: /Strategy/ })).toHaveValue("Old strategy")
		expect(screen.getByRole("textbox", { name: /Caption/ })).toHaveValue("Old caption")
		expect(screen.getByRole("button", { name: "Update post" })).toBeInTheDocument()
		// The API keeps the votes on every re-post, a changed team included.
		expect(screen.getByText(/The link, comments and votes stay\./)).toBeInTheDocument()
	})

	it("marks the box a refusal names", async () => {
		vi.mocked(pvpTeamPublish).mockImplementation(() =>
			json({ error: "Links can't be posted in the gallery.", field: "strategy" }, 400)
		)
		renderDialog("Rhondal")
		fireEvent.click(await screen.findByRole("checkbox"))
		fireEvent.click(screen.getByRole("button", { name: "Post team" }))
		expect(await screen.findByRole("alert")).toHaveTextContent("Links can't be posted in the gallery.")
		expect(screen.getByRole("textbox", { name: /Strategy/ })).toHaveAttribute("aria-invalid", "true")
		expect(screen.getByRole("textbox", { name: /Caption/ })).not.toHaveAttribute("aria-invalid")
	})

	it("shows a refusal next to the caption", async () => {
		vi.mocked(pvpTeamPublish).mockImplementation(() => json({ error: "That caption has a word we don't allow." }, 400))
		renderDialog("Rhondal")
		fireEvent.click(await screen.findByRole("checkbox"))
		fireEvent.click(screen.getByRole("button", { name: "Post team" }))
		expect(await screen.findByRole("alert")).toHaveTextContent("That caption has a word we don't allow.")
		expect(toast.error).not.toHaveBeenCalled()
	})

	it("sends someone with no display name to set one", () => {
		renderDialog("")
		expect(screen.getByRole("link", { name: "Set a display name" })).toHaveAttribute("href", "/account")
		expect(screen.queryByRole("button", { name: "Post team" })).not.toBeInTheDocument()
	})
})

describe("withinRelease", () => {
	it("drops what is not out by the event, an uma taking its deck with it", () => {
		const blocked = new Set(["support-303", "uma-12"])
		const releaseFor = (pool: "uma" | "support", id: number) =>
			blocked.has(`${pool}-${id}`) ? ({ kind: "after", date: "2040/1/1" } as const) : ({ kind: "available" } as const)
		const members: PvpTeamMember[] = [
			...TEAM,
			{ position: 1, uma: 12, style: "pace", cards: [{ slot: 1, support_card: 302 }] },
		]
		expect(withinRelease(members, releaseFor)).toEqual([
			{ position: 0, uma: 41, style: "front", cards: [{ slot: 1, support_card: 302 }] },
		])
	})

	it("drops a parent who isn't out yet, and the two under her", () => {
		const releaseFor = (_pool: "uma" | "support", id: number) => (id === 12 ? ({ kind: "after", date: "2040/1/1" } as const) : ({ kind: "available" } as const))
		const at = (position: 1 | 2 | 11 | 12 | 21, uma: number) => ({ position, uma, trained_uma: null, sparks: [] })
		const [member] = withinRelease([{ ...TEAM[0], parents: [at(1, 12), at(2, 13), at(11, 14), at(21, 12)] }], releaseFor)
		expect(member.parents).toEqual([at(2, 13)])
	})
})

describe("parents on a post", () => {
	const AGREE = { name: "Show my name, picture and tier with this team" }
	const BOX = { name: "Show parents" }
	/** What the API sends: her place, her outfit, her sparks. */
	const FAMILY = [
		{ position: 1 as const, uma: 12, sparks: [103] },
		{ position: 11 as const, uma: 77, sparks: [] },
	]
	const SHOWN: GalleryTeamMember[] = [{ ...TEAM[0], parents: FAMILY }]

	const renderDialog = (parents: boolean) =>
		render(
			<MemoryRouter>
				<TestQueryProvider>
					<PublishDialog
						teamId={5}
						event={LIBRA}
						members={WINNERS}
						parents={parents}
						umasById={new Map()}
						displayName="Rhondal"
						replacing={false}
						onPosted={vi.fn()}
						onClose={vi.fn()}
					/>
				</TestQueryProvider>
			</MemoryRouter>
		)
	const post = async () => {
		fireEvent.click(await screen.findByRole("checkbox", AGREE))
		fireEvent.click(screen.getByRole("button", { name: "Post team" }))
		await waitFor(() => expect(pvpTeamPublish).toHaveBeenCalled())
		return vi.mocked(pvpTeamPublish).mock.calls[0][3]
	}

	it("offers the box only with parents to show, and starts it unticked", async () => {
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(fullPost("mine0001"), 201))
		const { unmount } = renderDialog(false)
		await screen.findByRole("checkbox", AGREE)
		expect(screen.queryByRole("checkbox", BOX)).not.toBeInTheDocument()
		unmount()

		renderDialog(true)
		expect(await screen.findByRole("checkbox", BOX)).not.toBeChecked()
		expect(await post()).toMatchObject({ show_parents: false })
	})

	it("sends a yes, and nothing about who they are", async () => {
		vi.mocked(pvpTeamPublish).mockImplementation(() => json(fullPost("mine0001"), 201))
		renderDialog(true)
		fireEvent.click(await screen.findByRole("checkbox", BOX))
		expect(await post()).toEqual({ show_win: false, show_win_rates: false, show_parents: true })
	})

	it("starts it the way the event's post has it", async () => {
		vi.mocked(galleryMyPosts).mockImplementation(() => json([fullPost("mine0001", { team: SHOWN })]))
		renderDialog(true)
		expect(await screen.findByRole("checkbox", BOX)).toBeChecked()
	})

	it("draws them under her deck with nothing to change, and not on the feed's card", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(fullPost(id, { team: SHOWN })))
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const open = await panel()
		fireEvent.click(await within(open).findByRole("button", { name: "Parents of Maruzensky" }))
		expect(within(open).getByText("Oguri Cap")).toBeInTheDocument()
		expect(within(open).getByText("Gold Ship")).toBeInTheDocument()
		// Added up on the row, then on her card.
		await waitFor(() => expect(within(open).getAllByText("Speed")).toHaveLength(2))
		expect(within(open).queryByRole("button", { name: /^(Change|Add|Sparks of)/ })).not.toBeInTheDocument()
		for (const card of screen.getAllByRole("article")) {
			expect(within(card).queryByRole("button", { name: /^Parents/ })).not.toBeInTheDocument()
		}
	})

	it("draws nothing for a post that shows none", async () => {
		renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const open = await panel()
		await within(open).findByText("Maruzensky")
		expect(within(open).queryByText("Parents")).not.toBeInTheDocument()
	})

	it("copies them as outfits with typed sparks, and a deck without them", async () => {
		vi.mocked(galleryPostFetch).mockImplementation((id) => json(fullPost(id, { team: SHOWN })))
		vi.mocked(galleryCopy).mockImplementation(() => json({ kind: "cm", event: 19, members: SHOWN }))
		const { teams } = renderGallery("/app/pvp?event=cm-19&view=gallery&post=aaaaaaa1")
		const open = await panel()
		fireEvent.click(await within(open).findByRole("button", { name: "Copy to My team" }))
		await waitFor(() => expect(teams.createTeam).toHaveBeenCalled())
		const copied = () => vi.mocked(teams.createTeam).mock.lastCall![1]?.members?.[0].parents
		expect(copied()).toEqual([
			{ position: 1, uma: 12, trained_uma: null, sparks: [103] },
			{ position: 11, uma: 77, trained_uma: null, sparks: [] },
		])
		fireEvent.click(within(open).getByRole("button", { name: "Copy Maruzensky's deck" }))
		fireEvent.click(await screen.findByRole("button", { name: "New team" }))
		await waitFor(() => expect(teams.createTeam).toHaveBeenCalledTimes(2))
		expect(copied()).toEqual([])
	})

	it("counts a linked veteran's real parents, and none for one typed by hand", () => {
		const planned = [{ ...TEAM[0], parents: [{ position: 1 as const, uma: 12, trained_uma: null, sparks: [] }] }]
		const linked = [{ ...planned[0], trained_uma: 7 }]
		expect(hasParents(TEAM)).toBe(false)
		expect(hasParents(planned)).toBe(true)
		expect(hasParents(linked, [{ id: 7, has_game_data: true }])).toBe(true)
		expect(hasParents(linked, [{ id: 7, has_game_data: false }])).toBe(false)
	})
})
