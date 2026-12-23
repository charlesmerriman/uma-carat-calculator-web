/**
 * Writing a community guide (components/pvp/editor/CommunityGuideWriter.tsx and
 * community/MyGuides.tsx, notes/community-guides-plan.md PR 4): the writer
 * loads and saves through the writer's routes, leaves the staff fields out,
 * posts with the person's agreement, and offers what a posted guide allows.
 * "My guides" starts a guide and lists them. The site editor's own behaviour
 * (pickers, undo, the 409) is GuideEditor.test.tsx; the routes' rules are
 * the API's (test_guide_gallery.py).
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { PvpCatalogueIndex } from "../hooks/usePvpCatalogue"
import type { CommunityGuideDocument, MyGuideRow } from "../types/guideDocument"
import type { PvpGuide } from "../types/pvpGuide"
import type { RaceEvent } from "../types"
import { toast } from "sonner"

const INDEX: PvpCatalogueIndex = {
	catalogue: { umas: [], support_cards: [], skills: [] },
	umasById: new Map(),
	cardsById: new Map(),
	skillsById: new Map(),
}

const EVENT = {
	id: 10, name: "Aquarius Cup", event_type: "champions_meeting", cm_number: 10,
	start_date: "2099-03-06T00:00:00Z", end_date: "2099-03-10T00:00:00Z", is_predicted: false,
	track: "Tokyo", surface_type: "Turf", distance: "Mile", length: "1600m",
	track_condition: "Good", season: "Spring", weather: "Sunny", direction: "Right", has_guide: true,
	guide_visibility: "public",
} as unknown as RaceEvent

function document(extra: Partial<CommunityGuideDocument> = {}): CommunityGuideDocument {
	return {
		id: 7, version: 3, event_type: "champions_meeting", event: 10, kind: "cm", visibility: "private", tools_public: false,
		updated_at: "2099-01-01T00:00:00Z", title: "Front line", post: null, changed_since_posted: false,
		scenario: null, style_ranking: "Front >> End", short_description: "Mile on turf.", meta_analysis: "", under_construction: false,
		admin_comments: "", stat_configs: [], team_comps: [], uma_recommendations: [], skill_recommendations: [], style_notes: [], decks: [],
		...extra,
	}
}
const READER: PvpGuide = {
	event_type: "champions_meeting", event: 10, visibility: "private", tools_public: false, updated_at: "2099-01-01T00:00:00Z", scenario: null,
	style_ranking: "Front >> End", short_description: "Mile on turf.", meta_analysis: "", under_construction: false, team_comps: [], stat_configs: [],
	uma_recommendations: [], skill_recommendations: [], style_notes: [], decks: [], skill_mentions: {},
}

function myRow(id: number, extra: Partial<MyGuideRow> = {}): MyGuideRow {
	return { id, kind: "cm", event: 10, title: `Guide ${id}`, version: 1, updated_at: "2099-01-02T00:00:00Z", post: null, changed_since_posted: false, ...extra }
}

vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ scenarioData: [], umaBannerData: [], supportBannerData: [] }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({ usePvpCatalogue: () => ({ status: "ready", ...INDEX }) }))
const auth = vi.hoisted(() => ({ isLoggedIn: true, account: { display_name: "Dab" } as { display_name: string } | null }))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => auth,
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
// The guide view, standing in: which "a player wrote this" contexts it sits in.
vi.mock("../components/pvp/PvpGuideView", async () => {
	const { useIsCommunityGuide } = await import("../components/pvp/communityGuideContext")
	const { useUntrustedText } = await import("../components/info/untrustedText")
	return {
		PvpGuideView: ({ guide }: { guide: PvpGuide }) => (
			<div data-testid="guide-view">{`${guide.style_ranking} community:${String(useIsCommunityGuide())} untrusted:${String(useUntrustedText())}`}</div>
		),
	}
})

// The default export, the one loadCommunityWriter hands to lazy().
const { default: CommunityGuideWriter } = await import("../components/pvp/editor/CommunityGuideWriter")
const { MyGuides } = await import("../components/pvp/community/MyGuides")

type Call = { method: string; path: string; body: unknown }
const calls: Call[] = []
/** Answers by "METHOD path" (the query string left on); a body may depend on the request's. */
let answers: Record<string, (body: unknown) => { status: number; body: unknown }> = {}
const respond = (status: number, body: unknown) => () => ({ status, body })

beforeEach(() => {
	calls.length = 0
	answers = {
		"GET /community-guides/7/document": respond(200, { document: document(), guide: READER }),
		"PUT /community-guides/7/document": (body) => ({
			status: 200,
			body: { document: { ...document(), ...(body as object), version: 4 }, guide: READER },
		}),
		"GET /community-guides?kind=cm&event=10": respond(200, { guides: [myRow(7, { title: "Front line" })], cap: 5, can_write: true }),
	}
	vi.stubGlobal(
		"fetch",
		vi.fn((url: string, init?: RequestInit) => {
			const method = init?.method ?? "GET"
			const path = url.replace(/^.*?(?=\/(community-guides|gallery))/, "")
			const body = init?.body ? JSON.parse(String(init.body)) : undefined
			calls.push({ method, path, body })
			const answer = answers[`${method} ${path}`]?.(body) ?? { status: 404, body: { error: "Not found" } }
			return Promise.resolve(new Response(answer.status === 204 ? null : JSON.stringify(answer.body), { status: answer.status }))
		})
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
})

function renderWriter(event: RaceEvent = EVENT, autosaveMs = 10) {
	const onClose = vi.fn()
	render(
		<TestQueryProvider>
			<MemoryRouter>
				<CommunityGuideWriter event={event} guideId={7} onClose={onClose} autosaveMs={autosaveMs} />
			</MemoryRouter>
		</TestQueryProvider>
	)
	return { onClose }
}

const calledWith = (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path)
const openMenu = () => fireEvent.click(screen.getByText("More"))

describe("CommunityGuideWriter", () => {
	it("loads the writer's own guide, without the staff fields", async () => {
		renderWriter()
		expect(await screen.findByLabelText("Title")).toHaveValue("Front line")
		expect(screen.getByText("Not posted")).toBeInTheDocument()
		expect(screen.getByLabelText("Style ranking")).toHaveValue("Front >> End")
		expect(screen.queryByText(/Notes for editors/)).not.toBeInTheDocument()
		expect(screen.queryByText(/Under construction/)).not.toBeInTheDocument()
		expect(calledWith("GET", "/community-guides/7/document")).toHaveLength(1)
	})

	it("saves the title with the document, to the writer's route", async () => {
		renderWriter()
		fireEvent.change(await screen.findByLabelText("Title"), { target: { value: "Front line with a blocker" } })
		await waitFor(() => expect(calledWith("PUT", "/community-guides/7/document")).toHaveLength(1))
		const body = calledWith("PUT", "/community-guides/7/document")[0].body as Record<string, unknown>
		expect(body.title).toBe("Front line with a blocker")
		expect(body.version).toBe(3)
		// Never the site guide's routes.
		expect(calls.some((call) => call.path.startsWith("/pvp-guides"))).toBe(false)
	})

	it("posts only once the box is ticked, then reads as posted", async () => {
		answers["POST /community-guides/7/publish"] = respond(201, { public_id: "Abc123", kind: "pvp_guide" })
		renderWriter()
		fireEvent.click(await screen.findByRole("button", { name: "Post my guide" }))
		const dialog = await screen.findByRole("dialog")
		const send = within(dialog).getByRole("button", { name: "Post my guide" })
		expect(send).toBeDisabled()
		expect(within(dialog).getByText("Dab")).toBeInTheDocument()
		// The answer after posting: the guide now has its post.
		answers["GET /community-guides/7/document"] = respond(200, { document: document({ post: "Abc123" }), guide: READER })
		fireEvent.click(within(dialog).getByLabelText("Show my name and picture with this guide"))
		fireEvent.click(send)
		await waitFor(() => expect(screen.getByText("Posted")).toBeInTheDocument())
		expect(calledWith("POST", "/community-guides/7/publish")[0].body).toEqual({ confirm_public_identity: true })
		expect(screen.getByRole("button", { name: "Update my post" })).toBeDisabled()
	})

	it("shows a refusal inside the dialog", async () => {
		answers["POST /community-guides/7/publish"] = respond(400, { error: "That word isn't allowed.", errors: [{ path: "meta_analysis", message: "That word isn't allowed." }] })
		renderWriter()
		fireEvent.click(await screen.findByRole("button", { name: "Post my guide" }))
		const dialog = await screen.findByRole("dialog")
		fireEvent.click(within(dialog).getByLabelText("Show my name and picture with this guide"))
		fireEvent.click(within(dialog).getByRole("button", { name: "Post my guide" }))
		expect(await within(dialog).findByRole("alert")).toHaveTextContent("That word isn't allowed.")
	})

	it("sends a writer without a display name to set one first", async () => {
		auth.account = { display_name: "" }
		try {
			renderWriter()
			fireEvent.click(await screen.findByRole("button", { name: "Post my guide" }))
			expect(await screen.findByRole("link", { name: "Set a display name" })).toHaveAttribute("href", "/account")
		} finally {
			auth.account = { display_name: "Dab" }
		}
	})

	it("offers a take-down for a posted guide and a delete for one that isn't", async () => {
		answers["GET /community-guides/7/document"] = respond(200, { document: document({ post: "Abc123", changed_since_posted: true }), guide: READER })
		renderWriter()
		expect(await screen.findByText("Posted, edited since")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Update my post" })).toBeEnabled()
		openMenu()
		expect(screen.getByRole("menuitem", { name: "Take my post down" })).toBeInTheDocument()
		expect(screen.queryByRole("menuitem", { name: "Delete this guide" })).not.toBeInTheDocument()
		// A player's guide keeps no changelog.
		expect(screen.queryByRole("menuitem", { name: "Changelog" })).not.toBeInTheDocument()
	})

	it("deletes an unposted guide after asking, then goes back to the list", async () => {
		answers["DELETE /community-guides/7"] = respond(204, null)
		const { onClose } = renderWriter()
		await screen.findByLabelText("Title")
		openMenu()
		fireEvent.click(screen.getByRole("menuitem", { name: "Delete this guide" }))
		fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete it" }))
		await waitFor(() => expect(onClose).toHaveBeenCalled())
		expect(calledWith("DELETE", "/community-guides/7")).toHaveLength(1)
	})

	it("starts over from the site's guide with the version it holds", async () => {
		answers["POST /community-guides/7/start-over"] = respond(200, { document: document({ version: 5, style_ranking: "Pace > Front" }), guide: READER })
		renderWriter()
		await screen.findByLabelText("Title")
		openMenu()
		fireEvent.click(screen.getByRole("menuitem", { name: "Start over from a copy" }))
		fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Replace my guide" }))
		await waitFor(() => expect(screen.getByLabelText("Style ranking")).toHaveValue("Pace > Front"))
		expect(calledWith("POST", "/community-guides/7/start-over")[0].body).toEqual({ version: 3, start: "official" })
	})

	it("starts over with the version its own save just took, when an edit was still waiting", async () => {
		answers["POST /community-guides/7/start-over"] = respond(200, { document: document({ version: 5 }), guide: READER })
		// A long pause: the edit is still unsaved when Start over is pressed.
		renderWriter(EVENT, 60_000)
		fireEvent.change(await screen.findByLabelText("Style ranking"), { target: { value: "End > Front" } })
		openMenu()
		fireEvent.click(screen.getByRole("menuitem", { name: "Start over from a copy" }))
		fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Replace my guide" }))
		await waitFor(() => expect(calledWith("POST", "/community-guides/7/start-over")).toHaveLength(1))
		// The save answered version 4; the 3 the page loaded with would be a 409.
		expect(calledWith("PUT", "/community-guides/7/document")).toHaveLength(1)
		expect(calledWith("POST", "/community-guides/7/start-over")[0].body).toEqual({ version: 4, start: "official" })
	})

	it("doesn't post when the save before it is refused", async () => {
		answers["PUT /community-guides/7/document"] = respond(400, { error: "Too long.", errors: [{ path: "short_description", message: "Too long." }] })
		answers["POST /community-guides/7/publish"] = respond(201, { public_id: "Abc123", kind: "pvp_guide" })
		renderWriter(EVENT, 60_000)
		fireEvent.change(await screen.findByLabelText("Title"), { target: { value: "Front line, take two" } })
		fireEvent.click(screen.getByRole("button", { name: "Post my guide" }))
		const dialog = await screen.findByRole("dialog")
		fireEvent.click(within(dialog).getByLabelText("Show my name and picture with this guide"))
		fireEvent.click(within(dialog).getByRole("button", { name: "Post my guide" }))
		expect(await within(dialog).findByRole("alert")).toHaveTextContent("Your last change didn't save.")
		expect(calledWith("POST", "/community-guides/7/publish")).toHaveLength(0)
	})

	it("shows a player's guide's cap while it is typed, and doesn't offer to post past it", async () => {
		renderWriter(EVENT, 60_000)
		fireEvent.change(await screen.findByLabelText("Short description"), { target: { value: "x".repeat(501) } })
		expect(await screen.findByText("Keep this to 500 characters.")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Post my guide" })).toBeDisabled()
	})

	it("opens read-only for an account that may read but not write, with the take-down still there", async () => {
		answers["GET /community-guides/7/document"] = respond(200, { document: document({ post: "Abc123" }), guide: READER })
		answers["GET /community-guides?kind=cm&event=10"] = respond(200, { guides: [myRow(7, { post: "Abc123" })], cap: 5, can_write: false })
		answers["DELETE /gallery/posts/Abc123"] = respond(204, null)
		renderWriter()
		expect(await screen.findByText("You can't edit or post guides right now.")).toBeInTheDocument()
		expect(screen.queryByLabelText("Title")).not.toBeInTheDocument()
		expect(screen.getByTestId("guide-view")).toHaveTextContent("community:true untrusted:true")
		fireEvent.click(screen.getByRole("button", { name: "Take my post down" }))
		fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Take it down" }))
		await waitFor(() => expect(calledWith("DELETE", "/gallery/posts/Abc123")).toHaveLength(1))
	})

	it("views the last save as a reader would, under the community rules", async () => {
		renderWriter()
		fireEvent.click(await screen.findByRole("button", { name: "View as a reader" }))
		expect(screen.getByTestId("guide-view")).toHaveTextContent("Front >> End community:true untrusted:true")
		fireEvent.click(screen.getByRole("button", { name: "Back to editing" }))
		expect(screen.getByLabelText("Title")).toBeInTheDocument()
	})

	it("won't draw a guide under another event", async () => {
		renderWriter({ ...EVENT, id: 11 } as RaceEvent)
		expect(await screen.findByText(/This guide is for another event/)).toBeInTheDocument()
		expect(screen.queryByLabelText("Title")).not.toBeInTheDocument()
	})
})

function renderMine(event: RaceEvent = EVENT) {
	const onOpenDraft = vi.fn()
	render(
		<TestQueryProvider>
			<MemoryRouter>
				<MyGuides event={event} onOpenDraft={onOpenDraft} />
			</MemoryRouter>
		</TestQueryProvider>
	)
	return { onOpenDraft }
}

describe("MyGuides", () => {
	it("invites a first guide and starts it from the site's guide", async () => {
		answers["GET /community-guides?kind=cm&event=10"] = respond(200, { guides: [], cap: 5, can_write: true })
		answers["POST /community-guides"] = respond(201, document({ id: 12 }))
		const { onOpenDraft } = renderMine()
		expect(await screen.findByText("Got your own build for Aquarius Cup?")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Write a guide" }))
		const dialog = await screen.findByRole("dialog")
		expect(within(dialog).getByLabelText(/The site's guide/)).toBeChecked()
		fireEvent.change(within(dialog).getByLabelText("Title"), { target: { value: "  Late surge  " } })
		fireEvent.click(within(dialog).getByRole("button", { name: "Start writing" }))
		await waitFor(() => expect(onOpenDraft).toHaveBeenCalledWith(12))
		expect(calledWith("POST", "/community-guides")[0].body).toEqual({ kind: "cm", event: 10, start: "official", title: "Late surge" })
	})

	it("never offers a Supporters site guide as a start: a post would hand it to everyone", async () => {
		answers["GET /community-guides?kind=cm&event=10"] = respond(200, { guides: [], cap: 5, can_write: true })
		renderMine({ ...EVENT, guide_visibility: "supporters" })
		fireEvent.click(await screen.findByRole("button", { name: "Write a guide" }))
		const dialog = await screen.findByRole("dialog")
		expect(within(dialog).queryByLabelText(/The site's guide/)).not.toBeInTheDocument()
		expect(within(dialog).getByLabelText(/Nothing/)).toBeChecked()
	})

	it("asks a guest to sign in, and asks the API nothing", () => {
		auth.isLoggedIn = false
		try {
			renderMine()
			fireEvent.click(screen.getByRole("button", { name: "Write a guide" }))
			expect(toast).toHaveBeenCalledWith("Sign in to write a guide.", expect.anything())
			expect(calls).toHaveLength(0)
		} finally {
			auth.isLoggedIn = true
		}
	})

	it("lists the writer's guides with their state, and stops offering more at the cap", async () => {
		answers["GET /community-guides?kind=cm&event=10"] = respond(200, {
			guides: [
				myRow(1, { post: "Aaa111" }),
				myRow(2, { post: "Bbb222", changed_since_posted: true }),
				myRow(3),
				myRow(4),
				myRow(5),
			],
			cap: 5,
			can_write: true,
		})
		const { onOpenDraft } = renderMine()
		const box = await screen.findByRole("region", { name: "My guides" })
		expect(within(box).getByText("5 of 5")).toBeInTheDocument()
		expect(within(box).getByText("Posted")).toBeInTheDocument()
		expect(within(box).getByText("Posted, edited since")).toBeInTheDocument()
		expect(within(box).getAllByText("Not posted")).toHaveLength(3)
		expect(within(box).queryByRole("button", { name: "Write another" })).not.toBeInTheDocument()
		fireEvent.click(within(box).getAllByRole("button", { name: "Edit" })[1])
		expect(onOpenDraft).toHaveBeenCalledWith(2)
	})

	it("draws nothing for a reader who can't write", async () => {
		answers["GET /community-guides?kind=cm&event=10"] = respond(200, { guides: [], cap: 5, can_write: false })
		const { container } = render(
			<TestQueryProvider>
				<MyGuides event={EVENT} onOpenDraft={vi.fn()} />
			</TestQueryProvider>
		)
		await waitFor(() => expect(calledWith("GET", "/community-guides?kind=cm&event=10")).toHaveLength(1))
		expect(container).toBeEmptyDOMElement()
	})
})
