/**
 * PostPlanDialog: posting a plan to Community plans. The rules are the API's
 * (test_plan_gallery.py) and the send is the provider's (postPlan); these
 * cover what the dialog decides: what it asks, that the "also show" boxes
 * start ticked for what an updated post shows and unticked on a new one, what
 * it sends, where a refusal shows, and the take-down.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { toast } from "sonner"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { PostPlanDialog } from "../components/community-plans/PostPlanDialog"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { CalculatorContext } from "../services/CalculatorContext"
import { galleryPostFetch, galleryPostSetWords, galleryPostTakeDown, planFeedFetch } from "../services/galleryFetchCalls"
import { galleryKeys } from "../services/galleryQueries"
import type { CalculatorContextType, Plan } from "../types"
import type { PlanFeed, PlanPost } from "../types/gallery"

vi.mock("../services/galleryFetchCalls", async () => {
	const actual = await vi.importActual<typeof import("../services/galleryFetchCalls")>("../services/galleryFetchCalls")
	return { ...actual, planFeedFetch: vi.fn(), galleryPostFetch: vi.fn(), galleryPostSetWords: vi.fn(), galleryPostTakeDown: vi.fn() }
})
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

const FILTERS: PlanFeed["filters"] = {
	spend_stops: [],
	sweat: [{ value: "casual", label: "Casual" }],
	stickers: [{ value: "advice", label: "Advice Wanted" }, { value: "plan_guide", label: "Guide" }, { value: "oshi", label: "Oshi Player" }],
	strategies: [{ value: "front", label: "Front" }, { value: "pace", label: "Pace" }, { value: "late", label: "Late" }, { value: "end", label: "End" }],
	ranges: [],
}
const FEED: PlanFeed = { count: 0, sort: "top", window: "week", limit: 20, has_more: false, results: [], filters: FILTERS }

const PLAN: Plan = { id: 7, name: "Main", is_active: true, updated_at: "2026-11-01T00:00:00Z", post_public_id: null, post_visibility: null }

const POSTED = {
	public_id: "Post1234", kind: "plan", caption: "Skip until the anniversary", strategy: "Free carats only.",
	published_at: "2026-11-10T00:00:00Z", content_updated_at: "2026-11-10T00:00:00Z", is_mine: true, hidden: false,
	stats: { views: 1, score: 0, comments: 0, copies: 0 }, my_vote: "none",
	poster: { display_name: "Me", portrait: null, tier_name: null, gallery_style: null },
	plan: { row_count: 2, pull_count: 400, step_count: 0, lead: [], has_notes: true, has_income: true },
	yearly_spend: 120, sweat: "casual", sticker: "oshi", strategies: ["pace"], range: { id: 3, label: "Grand Masters" },
	rows: [], income: null,
} as unknown as PlanPost

function renderDialog({ plan = PLAN, edit, displayName = "Me", context = {}, cached }: {
	plan?: Plan | null
	edit?: PlanPost
	displayName?: string
	context?: Partial<CalculatorContextType>
	/** A copy of the post the page loaded a moment ago, fresh by the app's own rule. */
	cached?: PlanPost
} = {}) {
	const value = {
		isPlanBusy: false,
		postPlan: vi.fn().mockResolvedValue({ ok: true, post: { ...POSTED, public_id: "New12345" } }),
		forgetPlanPost: vi.fn(),
		notePlanPostLevel: vi.fn(),
		anniversaryEventData: [],
		stepUpBannerData: [],
		userPlannedPurchaseData: [],
		userStepUpSelectionData: [],
		userCampaignNoteData: [],
		...context,
	} as unknown as CalculatorContextType
	const auth = {
		isLoggedIn: true, status: "ready", isSupporter: true, refresh: vi.fn(), signOut: vi.fn(),
		account: { display_name: displayName, early_access: true, oshis: [], oshi_slots: 1, oshi_uma_ids: [] },
	} as unknown as AuthContextType
	const onClose = vi.fn()
	const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } })
	if (cached) client.setQueryData(galleryKeys.post(cached.public_id), cached)
	// Edit reads its own post again as it opens.
	if (edit) vi.mocked(galleryPostFetch).mockImplementation(() => json(edit))
	render(
		<AuthContext.Provider value={auth}>
			<CalculatorContext.Provider value={value}>
				<QueryClientProvider client={client}>
					<MemoryRouter>
						{edit ? <PostPlanDialog plan={plan} edit={edit} onClose={onClose} /> : plan && <PostPlanDialog plan={plan} onClose={onClose} />}
					</MemoryRouter>
				</QueryClientProvider>
			</CalculatorContext.Provider>
		</AuthContext.Provider>
	)
	return { value, onClose }
}

beforeEach(() => {
	vi.clearAllMocks()
	vi.mocked(planFeedFetch).mockImplementation(() => json(FEED))
	vi.mocked(galleryPostFetch).mockImplementation(() => json(POSTED))
})

describe("PostPlanDialog", () => {
	it("asks for a display name first", () => {
		renderDialog({ displayName: "" })
		expect(screen.getByRole("link", { name: "Set a display name" })).toHaveAttribute("href", "/account")
	})

	it("posts with the author's picks, and every box unticked unless ticked", async () => {
		const { value, onClose } = renderDialog()
		fireEvent.click(await screen.findByLabelText("In the Library"))
		const post = screen.getByRole("button", { name: "Post to the Library" })
		expect(post).toBeDisabled()
		fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "  F2P road  " } })
		fireEvent.change(screen.getByLabelText(/^Yearly spend/), { target: { value: "$1,200" } })
		expect(screen.getByLabelText(/^Yearly spend/)).toHaveValue("1200")
		fireEvent.change(screen.getByLabelText(/^Sticker/), { target: { value: "advice" } })
		fireEvent.click(screen.getByLabelText("Late"))
		fireEvent.click(screen.getByLabelText("Front"))
		expect(post).toBeDisabled()
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		fireEvent.click(post)
		await waitFor(() => expect(value.postPlan).toHaveBeenCalled())
		expect(value.postPlan).toHaveBeenCalledWith(7, {
			caption: "F2P road", strategy: "", yearly_spend: 1200, sweat: "", sticker: "advice", strategies: ["front", "late"],
			include_notes: false, include_income: false, include_purchases: false, include_resources: false,
			confirm_public_identity: true, as_new: false, visibility: "public",
		})
		await waitFor(() => expect(onClose).toHaveBeenCalled())
		expect(toast.success).toHaveBeenCalledWith("Your plan is in the Pull Plan Library.", expect.anything())
	})

	it("starts an update from the post's words, picks and ticks", async () => {
		const { value } = renderDialog({ plan: { ...PLAN, post_public_id: "Post1234" } })
		expect(await screen.findByDisplayValue("Skip until the anniversary")).toBeInTheDocument()
		expect(screen.getByDisplayValue("Free carats only.")).toBeInTheDocument()
		expect(screen.getByLabelText(/^Yearly spend/)).toHaveValue("120")
		expect(screen.getByLabelText(/^Sticker/)).toHaveValue("oshi")
		expect(screen.getByLabelText("Pace")).toBeChecked()
		expect(screen.getByText(/Runs up to Grand Masters/)).toBeInTheDocument()
		// The post shows notes and income, so both stay unless taken off, which says so.
		expect(screen.getByLabelText(/Include my notes/)).toBeChecked()
		expect(screen.getByLabelText(/Include my income/)).toBeChecked()
		expect(screen.queryByText("On your post now")).toBeNull()
		fireEvent.click(screen.getByLabelText(/Include my notes/))
		expect(screen.getByLabelText(/^Include my notes.*On your post now/)).not.toBeChecked()
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		// Updating is the default for a posted plan.
		expect(screen.getByLabelText(/Update my post/)).toBeChecked()
		fireEvent.click(screen.getByRole("button", { name: "Update post" }))
		await waitFor(() =>
			expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ include_income: true, include_notes: false, as_new: false, sticker: "oshi", yearly_spend: 120 }))
		)
	})

	it("ticks only what the post shows, and nothing for a post that says nothing", async () => {
		vi.mocked(galleryPostFetch).mockImplementation(() => json({ ...POSTED, plan: { ...POSTED.plan, has_notes: undefined, has_income: false } }))
		const { value } = renderDialog({ plan: { ...PLAN, post_public_id: "Post1234" } })
		expect(await screen.findByLabelText(/Include my notes/)).not.toBeChecked()
		expect(screen.getByLabelText(/Include my income/)).not.toBeChecked()
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		fireEvent.click(screen.getByRole("button", { name: "Update post" }))
		await waitFor(() =>
			expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ include_notes: false, include_income: false, include_purchases: false, include_resources: false }))
		)
	})

	it("ticks nothing when the post doesn't load", async () => {
		vi.mocked(galleryPostFetch).mockImplementation(() => json({ error: "Not found" }, 404))
		renderDialog({ plan: { ...PLAN, post_public_id: "Post1234" } })
		expect(await screen.findByLabelText(/Include my notes/)).not.toBeChecked()
		expect(screen.getByLabelText(/Include my income/)).not.toBeChecked()
	})

	// Another device took the income off: an old copy must not put it back.
	it.each([
		["what the post shows now", () => json({ ...POSTED, plan: { ...POSTED.plan, has_income: false } }), true],
		["nothing when that read fails", () => json({ error: "Gone" }, 404), false],
	])("reads the post again before ticking, over a copy it has: %s", async (_name, answer, notes) => {
		vi.mocked(galleryPostFetch).mockImplementation(answer)
		renderDialog({ plan: { ...PLAN, post_public_id: "Post1234" }, cached: POSTED })
		const box = await screen.findByLabelText(/Include my notes/)
		expect((box as HTMLInputElement).checked).toBe(notes)
		expect(screen.getByLabelText(/Include my income/)).not.toBeChecked()
	})

	it("starts a new post of a posted plan with no box ticked, and gives them back for the update", async () => {
		const { value } = renderDialog({ plan: { ...PLAN, post_public_id: "Post1234" } })
		fireEvent.click(await screen.findByLabelText(/Post it as a new plan/))
		expect(screen.getByLabelText(/Include my notes/)).not.toBeChecked()
		expect(screen.getByLabelText(/Include my income/)).not.toBeChecked()
		expect(screen.queryByText("On your post now")).toBeNull()
		fireEvent.click(screen.getByLabelText(/Update my post/))
		expect(screen.getByLabelText(/Include my notes/)).toBeChecked()
		fireEvent.click(screen.getByLabelText(/Post it as a new plan/))
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		fireEvent.click(screen.getByRole("button", { name: "Post to the Library" }))
		await waitFor(() => expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ as_new: true, include_notes: false, include_income: false })))
	})

	it("posts a posted plan again as a new post when asked", async () => {
		const { value } = renderDialog({ plan: { ...PLAN, post_public_id: "Post1234" } })
		expect(await screen.findByDisplayValue("Skip until the anniversary")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Take it down" })).toBeInTheDocument()
		fireEvent.click(screen.getByLabelText(/Post it as a new plan/))
		// A new post: nothing to take down, and the button says so.
		expect(screen.queryByRole("button", { name: "Take it down" })).toBeNull()
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		// A post from before the levels is in the Library, so that's where the new one starts.
		fireEvent.click(screen.getByRole("button", { name: "Post to the Library" }))
		await waitFor(() => expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ as_new: true, visibility: "public" })))
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Your plan is in the Pull Plan Library.", expect.anything()))
	})

	it("offers no sticker against an API from before them", async () => {
		const { stickers: _gone, ...older } = FILTERS
		vi.mocked(planFeedFetch).mockImplementation(() => json({ ...FEED, filters: older }))
		renderDialog()
		await screen.findByLabelText(/^Sweat level/)
		expect(screen.queryByLabelText(/^Sticker/)).toBeNull()
	})

	it("puts a refused amount's reason beside its box", async () => {
		renderDialog({
			context: { postPlan: vi.fn().mockResolvedValue({ ok: false, text: "Use a whole number from 0 to 100,000.", field: "yearly_spend" }) },
		})
		const box = await screen.findByLabelText(/^Yearly spend/)
		fireEvent.change(box, { target: { value: "119.88" } })
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		fireEvent.click(screen.getByRole("button", { name: "Share by link" }))
		await waitFor(() => expect(box).toHaveAccessibleDescription("Use a whole number from 0 to 100,000."))
		expect(screen.getAllByRole("alert")).toHaveLength(1)
	})

	it("offers no amount, and sends none, against an API from before them", async () => {
		const { spend_stops: _gone, ...older } = FILTERS
		vi.mocked(planFeedFetch).mockImplementation(() => json({ ...FEED, filters: older }))
		const { value } = renderDialog()
		fireEvent.click(await screen.findByLabelText("Show my name, picture and tier with this plan"))
		expect(screen.queryByLabelText(/^Yearly spend/)).toBeNull()
		fireEvent.click(screen.getByRole("button", { name: "Share by link" }))
		await waitFor(() => expect(value.postPlan).toHaveBeenCalled())
		expect(vi.mocked(value.postPlan).mock.calls[0][1]).not.toHaveProperty("yearly_spend")
	})

	it("never asks on a plan that isn't posted", async () => {
		renderDialog()
		await screen.findByRole("button", { name: "Share by link" })
		expect(screen.queryByLabelText(/Post it as a new plan/)).toBeNull()
	})

	it("offers no levels against an API from before them, where every post is in the Library", async () => {
		// No post_visibility key at all: prod's API until the release.
		const { value } = renderDialog({ plan: { id: 7, name: "Main", is_active: true, updated_at: "2026-11-01T00:00:00Z", post_public_id: null } })
		const post = await screen.findByRole("button", { name: "Post to the Library" })
		expect(screen.queryByRole("group", { name: "Who can see it" })).toBeNull()
		expect(screen.queryByLabelText("Anyone with the link")).toBeNull()
		fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Mine" } })
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		fireEvent.click(post)
		await waitFor(() => expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ visibility: "public" })))
	})

	it("starts a new plan on a link, which needs no title", async () => {
		const { value } = renderDialog()
		expect(await screen.findByLabelText("Anyone with the link")).toBeChecked()
		expect(screen.getByLabelText(/^Title \(optional\)/)).toHaveValue("")
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		fireEvent.click(screen.getByRole("button", { name: "Share by link" }))
		await waitFor(() =>
			expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ caption: "", visibility: "link", confirm_public_identity: true }))
		)
		await waitFor(() =>
			expect(toast.success).toHaveBeenCalledWith("Your link is ready.", { action: expect.objectContaining({ label: "Copy link" }) })
		)
	})

	it("saves a draft with no agree box, since nobody sees it", async () => {
		const { value } = renderDialog()
		fireEvent.click(await screen.findByLabelText("Only me"))
		expect(screen.queryByLabelText("Show my name, picture and tier with this plan")).toBeNull()
		expect(screen.queryByText(/It shows with your display name/)).toBeNull()
		fireEvent.click(screen.getByRole("button", { name: "Save draft" }))
		await waitFor(() =>
			expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ visibility: "private", confirm_public_identity: false }))
		)
	})

	it("asks for a title only in the Library", async () => {
		renderDialog()
		fireEvent.click(await screen.findByLabelText("Show my name, picture and tier with this plan"))
		expect(screen.getByRole("button", { name: "Share by link" })).toBeEnabled()
		fireEvent.click(screen.getByLabelText("In the Library"))
		expect(screen.getByRole("button", { name: "Post to the Library" })).toBeDisabled()
		fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Mine" } })
		expect(screen.getByRole("button", { name: "Post to the Library" })).toBeEnabled()
	})

	it("starts a link post on its level, with its link and an empty title box", async () => {
		vi.mocked(galleryPostFetch).mockImplementation(() => json({ ...POSTED, caption: "Pull plan, 2 banners", untitled: true, visibility: "link" }))
		const { value } = renderDialog({ plan: { ...PLAN, post_public_id: "Post1234", post_visibility: "link" } })
		expect(await screen.findByLabelText("Anyone with the link")).toBeChecked()
		expect(screen.getByLabelText(/^Title \(optional\)/)).toHaveValue("")
		expect(screen.getByRole("textbox", { name: "Your link" })).toHaveValue(`${window.location.origin}/post/Post1234`)
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		fireEvent.click(screen.getByRole("button", { name: "Update post" }))
		await waitFor(() => expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ visibility: "link", caption: "" })))
	})

	it("says what range a new post will have, from the open plan's rows", async () => {
		const banner = { id: 1, name: "B", umas: [], banner_timeline: { start_date: "2026-01-01T12:00:00Z", end_date: "2026-04-01T12:00:00Z" } }
		renderDialog({
			context: {
				activePlanId: 7,
				userPlannedBannerData: [{ tempId: 1, number_of_pulls: 200, reserved_copies: 0, banner_uma: banner }],
				scenarioData: [
					{ id: 1, name: "Grand Live", image: null, banner_timeline: 1, start_date: "2026-01-10T12:00:00Z", is_predicted: false, applied_offset_days: 0 },
					{ id: 2, name: "Grand Masters", image: null, banner_timeline: 2, start_date: "2026-03-10T12:00:00Z", is_predicted: false, applied_offset_days: 0 },
				],
			} as unknown as Partial<CalculatorContextType>,
		})
		expect(await screen.findByText(/Runs up to Grand Masters\./)).toBeInTheDocument()
	})

	it("shows a refused note beside the notes box, inside the dialog", async () => {
		const postPlan = vi.fn().mockResolvedValue({ ok: false, text: "Check the note on Kitasan Black. No links.", field: "notes" })
		renderDialog({ context: { postPlan } })
		fireEvent.change(await screen.findByLabelText(/^Title/), { target: { value: "Mine" } })
		fireEvent.click(screen.getByLabelText(/Include my notes/))
		fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
		fireEvent.click(screen.getByRole("button", { name: "Share by link" }))
		const alert = await screen.findByRole("alert")
		expect(alert).toHaveTextContent("Check the note on Kitasan Black.")
		expect(screen.getByLabelText(/Include my notes/)).toHaveAttribute("aria-invalid", "true")
		expect(toast.success).not.toHaveBeenCalled()
	})

	describe("the selectors and packs box", () => {
		const campaign = (id: number, end: string) => ({ id, name: `Campaign ${id}`, end_date: end, products: [{ id: id * 10, product_type: "uma_selector" }] })
		const shared = (extra: object = {}) => ({
			activePlanId: 7,
			userPlannedBannerData: [],
			anniversaryEventData: [campaign(1, "2000-01-01T00:00:00Z"), campaign(2, "2999-01-01T00:00:00Z")],
			stepUpBannerData: [{ id: 5, anniversary_event: 2, card_type: "uma" }],
			userPlannedPurchaseData: [{ tempId: 1, product: 20, quantity: 1 }],
			userCampaignNoteData: [{ anniversary_event: 2, note: "Both SSRs" }],
			...extra,
		}) as unknown as Partial<CalculatorContextType>
		const box = () => screen.queryByLabelText("Include my selectors and packs")
		const ready = () => screen.findByRole("button", { name: "Share by link" })

		it("starts unticked, and sends what is ticked", async () => {
			const { value } = renderDialog({ context: shared() })
			await ready()
			expect(box()).not.toBeChecked()
			fireEvent.click(box()!)
			fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
			fireEvent.click(await ready())
			await waitFor(() => expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ include_purchases: true, include_notes: false })))
		})

		it("isn't there with nothing planned in a campaign still to come", async () => {
			renderDialog({ context: shared({ userPlannedPurchaseData: [{ tempId: 1, product: 10, quantity: 1 }] }) })
			await ready()
			expect(box()).toBeNull()
		})

		it("is there for step-up picks alone", async () => {
			const picks = [{ banner_step_up: 5, uma: 1, support: null, slot: 1, is_target: false }]
			renderDialog({ context: shared({ userPlannedPurchaseData: [], userStepUpSelectionData: picks }) })
			await ready()
			expect(box()).toBeInTheDocument()
		})

		it("isn't there against an API from before it, whose rows don't say", async () => {
			vi.mocked(planFeedFetch).mockImplementation(() => json({ ...FEED, results: [POSTED] }))
			renderDialog({ context: shared() })
			await ready()
			expect(box()).toBeNull()
		})

		it("says the notes box covers campaigns once both would go", async () => {
			renderDialog({ context: shared() })
			await ready()
			expect(screen.queryByLabelText(/campaigns/)).toBeNull()
			fireEvent.click(box()!)
			expect(screen.getByLabelText("Include my notes on banners and campaigns")).not.toBeChecked()
		})

		it("shows a refused campaign note beside the notes box", async () => {
			const text = "Check the note on New Year. Links can't be posted in the gallery."
			renderDialog({ context: shared({ postPlan: vi.fn().mockResolvedValue({ ok: false, text, field: "notes" }) }) })
			await ready()
			fireEvent.click(box()!)
			fireEvent.click(screen.getByLabelText(/^Include my notes/))
			fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
			fireEvent.click(await ready())
			expect(await screen.findByRole("alert")).toHaveTextContent(text)
			expect(screen.getByLabelText(/^Include my notes/)).toHaveAttribute("aria-invalid", "true")
		})
	})

	describe("the current resources box", () => {
		const holding = (stats: object | null, activePlanId = 7) =>
			({ activePlanId, userPlannedBannerData: [], userStatsData: stats }) as unknown as Partial<CalculatorContextType>
		const box = () => screen.queryByLabelText(/^Include my current resources/)
		const ready = () => screen.findByRole("button", { name: "Share by link" })

		it("starts unticked, and sends what is ticked and nothing else", async () => {
			const { value } = renderDialog({ context: holding({ current_carat: 1200 }) })
			await ready()
			expect(box()).not.toBeChecked()
			fireEvent.click(box()!)
			fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
			fireEvent.click(await ready())
			await waitFor(() =>
				expect(value.postPlan).toHaveBeenCalledWith(
					7,
					expect.objectContaining({ include_resources: true, include_income: false, include_notes: false, include_purchases: false })
				)
			)
		})

		it("starts ticked on a post that shows them already", async () => {
			vi.mocked(galleryPostFetch).mockImplementation(() =>
				json({ ...POSTED, plan: { ...POSTED.plan, has_resources: true }, resources: { current_carat: 900 } })
			)
			const { value } = renderDialog({ plan: { ...PLAN, post_public_id: "Post1234" }, context: holding({ current_carat: 1200 }) })
			await screen.findByRole("button", { name: "Update post" })
			expect(box()).toBeChecked()
			fireEvent.click(screen.getByLabelText("Show my name, picture and tier with this plan"))
			fireEvent.click(screen.getByRole("button", { name: "Update post" }))
			await waitFor(() => expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ include_resources: true })))
		})

		it.each([
			["nothing held", holding({ current_carat: 0, uma_ticket: 0 })],
			["another plan open", holding({ current_carat: 1200 }, 8)],
		])("isn't there with %s", async (_name, context) => {
			renderDialog({ context })
			await ready()
			expect(box()).toBeNull()
		})

		it("isn't there against an API from before it, whose rows don't say", async () => {
			const older = { ...POSTED, plan: { ...POSTED.plan, has_purchases: false } }
			vi.mocked(planFeedFetch).mockImplementation(() => json({ ...FEED, results: [older] }))
			renderDialog({ context: holding({ current_carat: 1200 }) })
			await ready()
			expect(box()).toBeNull()
		})
	})

	describe("editing a post from the Library", () => {
		const post = { ...POSTED, visibility: "public" } as PlanPost
		const owner = { ...PLAN, post_public_id: "Post1234", post_visibility: "public" } as Plan
		const latest = () => screen.queryByLabelText("Bring in the latest banners from Main")
		const agree = () => screen.queryByLabelText("Show my name, picture and tier with this plan")
		const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }))

		beforeEach(() => vi.mocked(galleryPostSetWords).mockImplementation(() => json(post)))

		it("saves the words and leaves the posted plan alone", async () => {
			const { value, onClose } = renderDialog({ plan: owner, edit: post })
			fireEvent.change(await screen.findByLabelText(/^Title/), { target: { value: "Fixed title" } })
			// Nothing is posted again, so there is nothing to include or agree to.
			expect(screen.queryByLabelText(/Include my notes/)).toBeNull()
			expect(agree()).toBeNull()
			expect(screen.queryByLabelText(/Post it as a new plan/)).toBeNull()
			save()
			await waitFor(() => expect(onClose).toHaveBeenCalled())
			expect(galleryPostSetWords).toHaveBeenCalledWith("Post1234", {
				caption: "Fixed title", strategy: "Free carats only.", yearly_spend: 120, sweat: "casual", sticker: "oshi",
				strategies: ["pace"], confirm_public_identity: false, visibility: "public",
			})
			expect(value.postPlan).not.toHaveBeenCalled()
			expect(toast.success).toHaveBeenCalledWith("Your post is updated.")
		})

		it("brings in the latest banners when asked, ticked for what the post shows now", async () => {
			const { value } = renderDialog({ plan: owner, edit: post })
			await screen.findByLabelText(/^Title/)
			fireEvent.click(latest()!)
			expect(screen.getByLabelText(/^Include my notes/)).toBeChecked()
			// Taking one off is the author's tap, and the mark says it goes.
			fireEvent.click(screen.getByLabelText(/^Include my income/))
			expect(screen.getByLabelText(/^Include my income.*On your post now/)).not.toBeChecked()
			fireEvent.click(agree()!)
			save()
			await waitFor(() =>
				expect(value.postPlan).toHaveBeenCalledWith(7, expect.objectContaining({ include_notes: true, include_income: false, as_new: false }))
			)
			expect(galleryPostSetWords).not.toHaveBeenCalled()
		})

		it("can still change the words when no plan can update the post", async () => {
			renderDialog({ plan: null, edit: post })
			fireEvent.change(await screen.findByLabelText(/^About/), { target: { value: "Plan deleted since." } })
			expect(latest()).toBeNull()
			save()
			await waitFor(() => expect(galleryPostSetWords).toHaveBeenCalledWith("Post1234", expect.objectContaining({ strategy: "Plan deleted since." })))
		})

		it("asks to show the name only when a draft comes out", async () => {
			const { value } = renderDialog({ plan: null, edit: { ...post, visibility: "private" } as PlanPost })
			fireEvent.click(await screen.findByLabelText("Anyone with the link"))
			expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
			fireEvent.click(agree()!)
			save()
			await waitFor(() => expect(value.notePlanPostLevel).toHaveBeenCalledWith("Post1234", "link"))
		})

		it.each([
			["changes", "2,400", 2400],
			["takes off", "", null],
		])("%s the yearly spend", async (_name, typed, sent) => {
			renderDialog({ plan: owner, edit: post })
			const box = await screen.findByLabelText("Yearly spend in USD (optional)")
			expect(box).toHaveValue("120")
			fireEvent.change(box, { target: { value: typed } })
			save()
			await waitFor(() => expect(galleryPostSetWords).toHaveBeenCalledWith("Post1234", expect.objectContaining({ yearly_spend: sent })))
		})

		it("shows a refusal beside its box and stays open", async () => {
			vi.mocked(galleryPostSetWords).mockImplementation(() => json({ error: "Links can't be posted in the gallery.", field: "strategy" }, 400))
			const { onClose } = renderDialog({ plan: owner, edit: post })
			await screen.findByLabelText(/^Title/)
			save()
			expect(await screen.findByRole("alert")).toHaveTextContent("Links can't be posted")
			expect(screen.getByLabelText(/^About/)).toHaveAttribute("aria-invalid", "true")
			expect(onClose).not.toHaveBeenCalled()
		})
	})

	it("takes a posted plan down after asking, and clears the mark", async () => {
		vi.mocked(galleryPostTakeDown).mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })))
		const { value, onClose } = renderDialog({ plan: { ...PLAN, post_public_id: "Post1234" } })
		fireEvent.click(await screen.findByRole("button", { name: "Take it down" }))
		const confirm = screen.getByText("Take it down?")
		fireEvent.click(within(confirm).getByRole("button", { name: "Take down" }))
		await waitFor(() => expect(value.forgetPlanPost).toHaveBeenCalledWith("Post1234"))
		expect(galleryPostTakeDown).toHaveBeenCalledWith("Post1234")
		expect(onClose).toHaveBeenCalled()
	})
})
