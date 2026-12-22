import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { LOOKUP_TIMING } from "../services/partnerLookup"
import { resetVeteranBatchForTests } from "../services/veteranBatch"
import type { CatalogueSkill, CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"
import type { TrainedUma } from "../types/trainedUma"

/**
 * The Partner ID box in the Collection's "Add a veteran", through the whole
 * page: who sees it, every way a lookup can end, an answer that comes too
 * late, and adding her. Every id and veteran here is made up.
 */

const APT = { turf: 8, dirt: 1, short: 3, mile: 7, medium: 7, long: 6, front: 2, pace: 7, late: 7, end: 4 }
const uma = (id: number, name: string, gameId: number): CatalogueUma => ({
	id, name, game_id: gameId, image: null, portrait: null, rarity: 3, running_style: 2, character_id: id, is_variant: false, apt: APT, skills: [],
})
const UMAS = [uma(41, "Oguri Cap", 100601), uma(42, "Maruzensky", 100401)]
const SKILLS = [
	{ id: 9, name: "Corner Adept ○", rarity: 1, game_id: 200331 },
	{ id: 10, name: "Triumphant Pulse", rarity: 5, game_id: 100061 },
] as CatalogueSkill[]

vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		catalogue: { umas: UMAS, support_cards: [] as CatalogueSupportCard[], skills: SKILLS },
		umasById: new Map(UMAS.map((each) => [each.id, each])),
		cardsById: new Map(),
		skillsById: new Map(SKILLS.map((each) => [each.id, each])),
	}),
}))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ umaBannerData: [], supportBannerData: [], championsMeetingData: [], leagueOfHeroesData: [] }),
}))

const { CollectionPage } = await import("../components/collection/CollectionPage")

/** Her raw game object, as the API sends it: no owner. One skill of hers (999999) is not on the site. */
const game = (extra: Record<string, unknown> = {}) => ({
	trained_chara_id: 77, card_id: 100601, speed: 1180, stamina: 720, power: 990, guts: 410, wiz: 870, rank_score: 13815, rank: 14,
	running_style: 2, scenario_id: 2, proper_ground_turf: 8, proper_distance_mile: 8, create_time: "2026-12-01 03:00:00",
	skill_array: [{ skill_id: 100061, level: 4 }, { skill_id: 200331, level: 1 }, { skill_id: 999999, level: 1 }],
	...extra,
})
const saved = (id: number, extra: Partial<TrainedUma> = {}): TrainedUma => ({
	id, uma: 41, label: "", speed: 1180, stamina: 720, power: 990, guts: 410, wit: 870, apt: APT, skills: [], rank_score: 13815, rank_grade: 14,
	source: "lookup", import_key: null, missing_from_import: false, memo: "", note: "", is_borrowed: false, trained_at: "2026-12-01T03:00:00Z",
	has_game_data: true, created_at: "2026-12-22T00:00:00Z", updated_at: "2026-12-22T00:00:00Z", ...extra,
})

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const answer = (status: string, extra: Record<string, unknown> = {}) => ({ partner_id: "", status, veteran: null, owned: null, ...extra })
const FOUND = answer("found", { veteran: game() })

let stored: TrainedUma[] = []
let available: () => Response | Promise<Response>
/** POST /partner-lookups, by the ID asked for. */
let onLookup: (partnerId: string) => Response | Promise<Response>
/** GET /partner-lookups/<id>: called for each question. */
let onPoll: (partnerId: string) => Response | Promise<Response>
let onSave: () => Response | Promise<Response>
let sent: Array<{ method: string; path: string; body: unknown }> = []
const calls = (method: string, start: string) => sent.filter((call) => call.method === method && call.path.startsWith(start))
const polls = () => calls("GET", "/partner-lookups/")

/** The page's address, on screen for the tests to read. */
function Address() {
	const { pathname, search } = useLocation()
	return <span data-testid="address">{pathname + search}</span>
}

function show({ early = true } = {}) {
	const auth = { isLoggedIn: true, status: "ready", account: { username: "user_a", early_access: early, oshi_uma_ids: [] } } as unknown as AuthContextType
	return render(
		<MemoryRouter initialEntries={["/app/collection"]}>
			<AuthContext.Provider value={auth}>
				<TestQueryProvider>
					<CollectionPage />
					<Address />
				</TestQueryProvider>
			</AuthContext.Provider>
		</MemoryRouter>
	)
}

const openForm = async () => fireEvent.click(await screen.findByRole("button", { name: "Add a veteran" }))
const box = () => screen.findByLabelText("Partner ID")
async function lookUp(text: string) {
	fireEvent.change(await box(), { target: { value: text } })
	fireEvent.click(screen.getByRole("button", { name: "Look up" }))
}
/** Long enough for several polls at the tests' pace. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))

const pace = { ...LOOKUP_TIMING }
beforeEach(() => {
	Object.assign(LOOKUP_TIMING, { pollMs: 5 })
	stored = []
	sent = []
	available = () => json({ available: true })
	onLookup = () => json(answer("waiting"), 202)
	onPoll = () => json(FOUND)
	onSave = () => json(saved(88), 201)
	vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
		const method = init?.method ?? "GET"
		const path = new URL(String(url), "http://api").pathname
		const body: unknown = init?.body ? JSON.parse(String(init.body)) : null
		sent.push({ method, path, body })
		if (path === "/partner-lookups") return method === "GET" ? available() : onLookup((body as { partner_id: string }).partner_id)
		if (path.startsWith("/partner-lookups/")) return onPoll(path.split("/")[2])
		if (path === "/trained-umas/lookup") {
			const response = await onSave()
			if (response.ok) stored = [saved(88), ...stored.filter((each) => each.id !== 88)]
			return response
		}
		if (path === "/pvp-runs") return json([])
		if (path === "/roster") return json({ umas: [], support_cards: [] })
		const one = /^\/trained-umas\/(\d+)$/.exec(path)
		if (one) return json({ ...stored.find((each) => each.id === Number(one[1])), game_data: game(), sparks: {} })
		return json(stored)
	}))
})
afterEach(() => {
	Object.assign(LOOKUP_TIMING, pace)
	vi.unstubAllGlobals()
	resetVeteranBatchForTests()
})

describe("who sees the box", () => {
	it("shows it above the hand form when lookups are on", async () => {
		show()
		await openForm()
		const input = await box()
		expect(input).toHaveAttribute("inputmode", "numeric")
		// Before the hand form's first field.
		expect(input.compareDocumentPosition(screen.getByText("Pick the uma")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
	})

	it("hides it, and asks nothing, without early access", async () => {
		show({ early: false })
		await openForm()
		await settle()
		expect(screen.queryByLabelText("Partner ID")).not.toBeInTheDocument()
		expect(screen.getByText("Pick the uma")).toBeInTheDocument()
		expect(calls("GET", "/partner-lookups")).toHaveLength(0)
	})

	it.each<[string, () => Response | Promise<Response>]>([
		["the route is missing", () => new Response("Not found", { status: 404 })],
		["it is refused", () => json({ error: "No." }, 403)],
		["the request fails", () => Promise.reject(new TypeError("Failed to fetch"))],
		["the answer isn't JSON", () => new Response("<!doctype html>", { status: 200 })],
		["lookups are off", () => json({ available: false })],
	])("hides it when %s", async (_name, response) => {
		available = response
		show()
		await openForm()
		await waitFor(() => expect(calls("GET", "/partner-lookups")).toHaveLength(1))
		await settle()
		expect(screen.queryByLabelText("Partner ID")).not.toBeInTheDocument()
		expect(screen.getByText("Pick the uma")).toBeInTheDocument()
	})
})

describe("the ID", () => {
	it("keeps a leading zero, and takes one pasted with spaces", async () => {
		show()
		await openForm()
		await lookUp(" 012 345 678 ")
		expect(await box()).toHaveValue("012345678")
		await screen.findByRole("article", { name: "Oguri Cap" })
		expect(calls("POST", "/partner-lookups")[0].body).toEqual({ partner_id: "012345678" })
		expect(polls()[0].path).toBe("/partner-lookups/012345678")
	})

	it.each(["12345678", "123456789012", ""])("asks for 9 digits and sends nothing for %j", async (text) => {
		show()
		await openForm()
		await lookUp(text)
		expect(screen.getByText("A Partner ID is 9 digits.")).toBeInTheDocument()
		expect(await box()).toHaveFocus()
		expect(await box()).toHaveAttribute("aria-invalid", "true")
		expect(calls("POST", "/partner-lookups")).toHaveLength(0)
	})
})

describe("how a lookup ends", () => {
	it("waits, says so, then shows her with the skills the site knows", async () => {
		let asked = 0
		onPoll = () => json(++asked < 3 ? answer("waiting") : FOUND)
		show()
		await openForm()
		await lookUp("123456789")
		expect(screen.getByRole("status")).toHaveTextContent("Looking her up…")
		expect(screen.getByRole("button", { name: "Look up" })).toHaveFocus()
		const card = within(await screen.findByRole("article", { name: "Oguri Cap" }))
		expect(asked).toBe(3)
		expect(screen.getByRole("status")).toHaveTextContent("Found Oguri Cap.")
		expect(card.getByText("A+")).toBeInTheDocument()
		expect(card.getByText("13,815")).toBeInTheDocument()
		expect(card.getByText("1180")).toBeInTheDocument()
		expect(card.getByText(/^2 skills/)).toBeInTheDocument()
		// It is over: nothing more is asked.
		await settle()
		expect(polls()).toHaveLength(3)
	})

	it("hides the hand form while she is shown, and gives back what was typed in it", async () => {
		onPoll = () => json(FOUND)
		show()
		await openForm()
		const form = within(await screen.findByRole("region", { name: "Add a veteran" }))
		fireEvent.change(form.getByLabelText("Label (optional)"), { target: { value: "Ace" } })
		await lookUp("123456789")
		await screen.findByRole("article", { name: "Oguri Cap" })
		expect(form.queryByLabelText("Label (optional)")).not.toBeInTheDocument()
		expect(form.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
		expect(form.getByRole("button", { name: "Add to Collection" })).toBeInTheDocument()
		expect(form.getByRole("button", { name: "Cancel" })).toBeInTheDocument()

		fireEvent.change(form.getByLabelText("Partner ID"), { target: { value: "12345678" } })
		expect(form.getByLabelText("Label (optional)")).toHaveValue("Ace")
		expect(form.getByRole("button", { name: "Save" })).toBeInTheDocument()
	})

	it("brings the hand form back when the next lookup of the same ID fails", async () => {
		onPoll = () => json(FOUND)
		show()
		await openForm()
		const form = within(await screen.findByRole("region", { name: "Add a veteran" }))
		await lookUp("123456789")
		await screen.findByRole("article", { name: "Oguri Cap" })
		onPoll = () => json(answer("unavailable"))
		fireEvent.click(form.getByRole("button", { name: "Look up" }))
		// Still aside while she is asked for again: the page would jump twice.
		expect(form.queryByLabelText("Speed")).not.toBeInTheDocument()
		await screen.findByText("Lookups aren't available right now. You can still add her by hand.")
		expect(form.getByLabelText("Speed")).toBeInTheDocument()
	})

	it("draws an answer that is ready at once, with no question asked", async () => {
		onLookup = () => json(FOUND, 202)
		show()
		await openForm()
		await lookUp("123456789")
		await screen.findByRole("article", { name: "Oguri Cap" })
		expect(polls()).toHaveLength(0)
	})

	it.each([
		["expired", "That Partner ID has expired. Make a new one in the game."],
		["not_found", "No veteran has that Partner ID."],
		["unavailable", "Lookups aren't available right now. You can still add her by hand."],
		["unknown", "That lookup didn't finish. Try again."],
	])("says so when it is %s", async (status, message) => {
		onPoll = () => json(answer(status))
		show()
		await openForm()
		await lookUp("123456789")
		expect(await screen.findByText(message)).toBeInTheDocument()
		expect(screen.getByRole("status")).toHaveTextContent(message)
		await settle()
		expect(polls()).toHaveLength(1)
	})

	it.each<[string, () => Response, string]>([
		["too many lookups", () => json({ detail: "Request was throttled. Expected available in 300 seconds." }, 429), "That's a lot of lookups. Try again in a few minutes."],
		["a full waiting list", () => json({ error: "A lot of people are looking right now. Try again in a minute." }, 503), "A lot of people are looking right now. Try again in a minute."],
		["a 503 with no sentence", () => new Response("", { status: 503 }), "Lookups aren't available right now. You can still add her by hand."],
		["early access ending", () => json({ error: "No." }, 403), "Lookups aren't available right now. You can still add her by hand."],
	])("says so on %s, and asks no more", async (_name, response, message) => {
		onLookup = response
		show()
		await openForm()
		await lookUp("123456789")
		expect(await screen.findByText(message)).toBeInTheDocument()
		await settle()
		expect(polls()).toHaveLength(0)
	})

	it("says so for an uma the site doesn't have", async () => {
		onPoll = () => json(answer("found", { veteran: game({ card_id: 555555 }) }))
		show()
		await openForm()
		await lookUp("123456789")
		expect(await screen.findByText("The site doesn't have this uma yet, so she can't be added.")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Add to Collection" })).not.toBeInTheDocument()
	})

	it("sits through a failed question or two, and gives up on three in a row", async () => {
		let asked = 0
		onPoll = () => (++asked < 3 ? new Response("", { status: 502 }) : json(FOUND))
		show()
		await openForm()
		await lookUp("123456789")
		await screen.findByRole("article", { name: "Oguri Cap" })

		onPoll = () => new Response("", { status: 502 })
		const before = polls().length
		await lookUp("987654321")
		expect(await screen.findByText("That lookup didn't finish. Try again.")).toBeInTheDocument()
		expect(polls().length - before).toBe(3)
	})

	it("stops waiting after the limit", async () => {
		LOOKUP_TIMING.limitMs = 30
		onPoll = () => json(answer("waiting"))
		show()
		await openForm()
		await lookUp("123456789")
		expect(await screen.findByText("That lookup didn't finish. Try again.")).toBeInTheDocument()
		const asked = polls().length
		await settle()
		expect(polls()).toHaveLength(asked)
	})
})

describe("an answer nobody is waiting for", () => {
	it("never shows a late answer for an earlier ID", async () => {
		let answerFirst: (response: Response) => void = () => {}
		onPoll = (partnerId) =>
			partnerId === "111111111"
				? new Promise<Response>((resolve) => {
						answerFirst = resolve
					})
				: json(answer("found", { veteran: game({ card_id: 100401 }) }))
		show()
		await openForm()
		await lookUp("111111111")
		await waitFor(() => expect(polls()).toHaveLength(1))
		await lookUp("222222222")
		await screen.findByRole("article", { name: "Maruzensky" })
		await act(async () => answerFirst(json(FOUND)))
		await settle()
		expect(screen.getByRole("article", { name: "Maruzensky" })).toBeInTheDocument()
		expect(screen.queryByRole("article", { name: "Oguri Cap" })).not.toBeInTheDocument()
	})

	it("drops her, and stops asking, as soon as the ID changes", async () => {
		onPoll = () => json(answer("waiting"))
		show()
		await openForm()
		await lookUp("123456789")
		await waitFor(() => expect(polls().length).toBeGreaterThan(0))
		fireEvent.change(await box(), { target: { value: "12345678" } })
		expect(screen.getByRole("status")).toBeEmptyDOMElement()
		const asked = polls().length
		await settle()
		expect(polls()).toHaveLength(asked)
	})

	it("stops asking when the form closes", async () => {
		onPoll = () => json(answer("waiting"))
		show()
		await openForm()
		await lookUp("123456789")
		await waitFor(() => expect(polls().length).toBeGreaterThan(0))
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
		const asked = polls().length
		await settle()
		expect(polls()).toHaveLength(asked)
		expect(screen.queryByLabelText("Partner ID")).not.toBeInTheDocument()
	})
})

describe("adding her", () => {
	it("sends the import's item, then opens her card with her name focused", async () => {
		show()
		await openForm()
		await lookUp("123456789")
		fireEvent.click(await screen.findByRole("button", { name: "Add to Collection" }))
		const name = await screen.findByRole("heading", { level: 2, name: "Oguri Cap" })
		await waitFor(() => expect(name).toHaveFocus())
		expect(screen.getByTestId("address")).toHaveTextContent("/app/collection?veteran=88")
		expect(screen.queryByLabelText("Partner ID")).not.toBeInTheDocument()
		const [save] = calls("POST", "/trained-umas/lookup")
		expect(save.body).toEqual({
			import_key: 77, uma: 41, rank_score: 13815, speed: 1180, stamina: 720, power: 990, guts: 410, wit: 870,
			apt: { turf: 8, dirt: null, short: null, mile: 8, medium: null, long: null, front: null, pace: null, late: null, end: null },
			skills: [{ skill: 10, level: 4 }, { skill: 9, level: 1 }],
			game_data: game(),
		})
		// Her numbers are the game's: a Partner ID badge, and no "import her" in Sparks.
		const card = within(screen.getByRole("article"))
		expect(card.getByText("Partner ID")).toBeInTheDocument()
		fireEvent.click(card.getByRole("tab", { name: /Sparks/ }))
		expect(card.queryByRole("button", { name: /Import from the game/ })).not.toBeInTheDocument()
	})

	it("keeps her on screen with the reason when the save is refused", async () => {
		onSave = () => json({ error: "That veteran can't be read." }, 400)
		show()
		await openForm()
		await lookUp("123456789")
		fireEvent.click(await screen.findByRole("button", { name: "Add to Collection" }))
		expect(await screen.findByRole("alert")).toHaveTextContent("That veteran can't be read.")
		expect(screen.getByRole("button", { name: "Add to Collection" })).toBeInTheDocument()
	})

	it("opens the one the save says was already held", async () => {
		// Added in another tab after the lookup: 200 with her, not 201.
		onSave = () => json(saved(88), 200)
		show()
		await openForm()
		await lookUp("123456789")
		fireEvent.click(await screen.findByRole("button", { name: "Add to Collection" }))
		await screen.findByRole("heading", { level: 2, name: "Oguri Cap" })
		// Side by side, the only veteran shows before the address names her.
		await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/app/collection?veteran=88"))
	})

	it("opens the one already held, and saves nothing", async () => {
		stored = [saved(5, { uma: 42 }), saved(7)]
		onPoll = () => json(answer("found", { veteran: game(), owned: 7 }))
		show()
		await openForm()
		await lookUp("123456789")
		expect(await screen.findByText("She's already in your Collection.")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Add to Collection" })).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("link", { name: "Open her" }))
		await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Oguri Cap" })).toHaveFocus())
		expect(screen.getByTestId("address")).toHaveTextContent("/app/collection?veteran=7")
		expect(calls("POST", "/trained-umas")).toHaveLength(0)
	})
})

describe("editing a looked-up veteran", () => {
	it("locks the game's numbers", async () => {
		stored = [saved(7, { note: "" })]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Edit" }))
		const form = within(screen.getByRole("region", { name: "Edit Oguri Cap" }))
		expect(form.getByLabelText("Speed")).toBeDisabled()
		expect(form.queryByLabelText("Partner ID")).not.toBeInTheDocument()
		fireEvent.change(form.getByLabelText("Label (optional)"), { target: { value: "Ace" } })
		fireEvent.click(form.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("PATCH", "/trained-umas/7")).toHaveLength(1))
		expect(calls("PATCH", "/trained-umas/7")[0].body).toEqual({ label: "Ace", note: "" })
	})
})
