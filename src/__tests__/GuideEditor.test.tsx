import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { Fragment, StrictMode } from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { PvpCatalogueIndex } from "../hooks/usePvpCatalogue"
import type { ChangelogChange, ChangelogEntry, GuideDocument } from "../types/guideDocument"
import type { PvpGuide } from "../types/pvpGuide"
import type { CatalogueSkill, CatalogueSupportCard, CatalogueUma, PvpCatalogue } from "../types/pvpTeam"
import type { RaceEvent } from "../types"

/**
 * The guide editor (components/pvp/editor): loads the event's document,
 * saves it whole after a pause, shows the server's refusals by field, handles
 * a save that collided, adds rows through the pickers, publishes, and primes
 * the reader's cache. The pure rules have their own tests
 * (guideDocument.test.ts); the API's shapes are backend/docs/api-reference.md.
 */

const apt = { turf: 8, dirt: 1, short: 6, mile: 8, medium: 7, long: 4, front: 8, pace: 5, late: 2, end: 1 }
const uma = (id: number, name: string): CatalogueUma => ({
	id, name, image: null, portrait: null, rarity: 3, running_style: 1, character_id: id, is_variant: false, on_global: true, apt, skills: [],
})
const card = (id: number, name: string): CatalogueSupportCard => ({ id, name, image: null, card_type: "speed", rarity: 3, title: "", on_global: true, skills: [] })
const skill = (id: number, name: string): CatalogueSkill => ({ id, name, description: `${name} does a thing.`, image: null, rarity: 1, tier: 1, group_id: id, cost: 100, version: "○ white" })
const CATALOGUE: PvpCatalogue = {
	umas: [uma(41, "Maruzensky"), uma(42, "Gold Ship"), uma(43, "Seiun Sky")],
	support_cards: [card(302, "Kitasan Black"), card(303, "Super Creek"), card(304, "Fine Motion")],
	skills: [skill(1, "Groundwork"), skill(3, "Left-Handed ○")],
}
const INDEX: PvpCatalogueIndex = {
	catalogue: CATALOGUE,
	umasById: new Map(CATALOGUE.umas.map((row) => [row.id, row])),
	cardsById: new Map(CATALOGUE.support_cards.map((row) => [row.id, row])),
	skillsById: new Map(CATALOGUE.skills.map((row) => [row.id, row])),
}

const EVENT = {
	id: 10, name: "Aquarius Cup", event_type: "champions_meeting", cm_number: 10,
	start_date: "2099-03-06T00:00:00Z", end_date: "2099-03-10T00:00:00Z", is_predicted: false,
	track: "Tokyo", surface_type: "Turf", distance: "Mile", length: "1600m",
	track_condition: "Good", season: "Spring", weather: "Sunny", direction: "Right", has_guide: false,
} as unknown as RaceEvent

function document(): GuideDocument {
	return {
		id: 7, version: 3, event_type: "champions_meeting", event: 10, visibility: "private", tools_public: false, updated_at: "2099-01-01T00:00:00Z",
		scenario: null, style_ranking: "Front >> End", short_description: "Mile on turf.", meta_analysis: "", under_construction: false, admin_comments: "",
		stat_configs: [{ style: "everyone", label: "", speed: "1100+", stamina: "", power: "", guts: "", wit: "", footnote: "" }],
		team_comps: [],
		uma_recommendations: [{ style: "front", uma: 41, stars: 5, role: "RA", note: "" }],
		skill_recommendations: [{ style: "front", category: "acceleration", tier: 0, skill: 1, note: "" }],
		style_notes: [{ style: "front", body: "Go early." }],
		decks: [{ id: 90, style: "front", label: "Standard", note: "", slots: [{ slot: 6, order: 0, is_borrow: true, support_card: 303, note: "" }] }],
	}
}
const READER: PvpGuide = {
	event_type: "champions_meeting", event: 10, visibility: "private", tools_public: false, updated_at: "2099-01-01T00:00:00Z", scenario: null,
	style_ranking: "Front >> End", short_description: "Mile on turf.", meta_analysis: "", under_construction: false, team_comps: [], stat_configs: [],
	uma_recommendations: [], skill_recommendations: [], style_notes: [], decks: [], skill_mentions: {},
}
const EDITABLE = { guides: [{ id: 7, kind: "cm", event: 10, name: "Aquarius Cup", visibility: "private", tools_public: false, version: 3, updated_at: "x", filled: ["front"] }], events: [] }

vi.mock("../services/CalculatorContext", () => ({
	useCalculatorDataSafe: () => null,
	useCalculatorData: () => ({ scenarioData: [{ id: 1, name: "Grand Live", image: null }], umaBannerData: [], supportBannerData: [] }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({ usePvpCatalogue: () => ({ status: "ready", ...INDEX }) }))

// The default export, the one loadGuideEditor hands to lazy().
const { default: GuideEditor } = await import("../components/pvp/editor/GuideEditor")
const { usePvpGuide, clearPvpGuideCache } = await import("../hooks/usePvpGuide")

type Call = { method: string; path: string; body: unknown }
const calls: Call[] = []
/** Answers by "METHOD path"; a PUT's answer may be a function of its body. */
let answers: Record<string, (body: unknown) => { status: number; body: unknown }> = {}

function respond(status: number, body: unknown) {
	return () => ({ status, body })
}

beforeEach(() => {
	calls.length = 0
	clearPvpGuideCache()
	answers = {
		"GET /pvp-guides/editable": respond(200, EDITABLE),
		"GET /pvp-guides/7/document": respond(200, document()),
		"PUT /pvp-guides/7/document": (body) => ({
			status: 200,
			body: { document: { ...(body as GuideDocument), id: 7, event_type: "champions_meeting", event: 10, visibility: "private", tools_public: false, updated_at: "x", version: 4 }, guide: READER },
		}),
	}
	vi.stubGlobal(
		"fetch",
		vi.fn((url: string, init?: RequestInit) => {
			const method = init?.method ?? "GET"
			const path = url.replace(/^.*?\/pvp-guides/, "/pvp-guides")
			const body = init?.body ? JSON.parse(String(init.body)) : undefined
			calls.push({ method, path, body })
			const answer = answers[`${method} ${path}`]?.(body) ?? { status: 404, body: { error: "Guide not found" } }
			return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status }))
		})
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
})

function ReaderProbe() {
	const state = usePvpGuide({ kind: "cm", id: 10 })
	return <output data-testid="reader">{state.status}</output>
}

function renderEditor({ strict = false } = {}) {
	const onViewAsVisitor = vi.fn()
	const Mode = strict ? StrictMode : Fragment
	render(
		<Mode>
		<TestQueryProvider><MemoryRouter>
			<GuideEditor event={EVENT} onViewAsVisitor={onViewAsVisitor} autosaveMs={10} />
			<ReaderProbe />
		</MemoryRouter></TestQueryProvider>
		</Mode>
	)
	return { onViewAsVisitor }
}

const puts = () => calls.filter((call) => call.method === "PUT")

describe("GuideEditor", () => {
	it("loads the event's document and shows the tabs with their counts", async () => {
		renderEditor()
		expect(await screen.findByRole("tab", { name: /Front/ })).toBeInTheDocument()
		const tabs = within(screen.getByRole("tablist", { name: "Guide section" }))
		expect(tabs.getByRole("tab", { name: /Front/ }).textContent).toBe("Front4")
		expect(tabs.getByRole("tab", { name: /^Guide/ }).textContent).toBe("Guide1")
		expect(screen.getByLabelText("Style ranking")).toHaveValue("Front >> End")
		expect(screen.getByText("Private")).toBeInTheDocument()
		expect(screen.getByText("Saved")).toBeInTheDocument()
		expect(screen.getByText("Nothing yet for Pace, Late, End.")).toBeInTheDocument()
	})

	it("saves the whole document once after a pause, with the version, and primes the reader", async () => {
		renderEditor()
		const ranking = await screen.findByLabelText("Style ranking")
		expect(screen.getByTestId("reader").textContent).not.toBe("ready")
		fireEvent.change(ranking, { target: { value: "End >> Front" } })
		fireEvent.change(ranking, { target: { value: "End >> Front >> Pace" } })
		expect(screen.getByText("Saving soon…")).toBeInTheDocument()
		await waitFor(() => expect(puts()).toHaveLength(1))
		const body = puts()[0].body as GuideDocument
		expect(body.version).toBe(3)
		expect(body.style_ranking).toBe("End >> Front >> Pace")
		expect(Object.keys(body)).not.toContain("id")
		expect(await screen.findByText("Saved")).toBeInTheDocument()
		expect(screen.getByTestId("reader").textContent).toBe("ready")
		// The next save carries the version the server answered with.
		fireEvent.change(ranking, { target: { value: "Front" } })
		await waitFor(() => expect(puts()).toHaveLength(2))
		expect((puts()[1].body as GuideDocument).version).toBe(4)
	})

	it("undoes and redoes an edit from the named buttons in the strip", async () => {
		renderEditor()
		const ranking = await screen.findByLabelText("Style ranking")
		const undo = screen.getByRole("button", { name: "Undo" })
		const redo = screen.getByRole("button", { name: "Redo" })
		expect(undo).toBeDisabled()
		fireEvent.change(ranking, { target: { value: "End >> Front" } })
		fireEvent.click(undo)
		expect(ranking).toHaveValue("Front >> End")
		expect(undo).toBeDisabled()
		fireEvent.click(redo)
		expect(ranking).toHaveValue("End >> Front")
		expect(redo).toBeDisabled()
	})

	it("draws the style ranking under its field as the guide will (review item 17)", async () => {
		renderEditor()
		const ranking = await screen.findByLabelText("Style ranking")
		const preview = () => within(screen.getByRole("group", { name: "How the ranking will look" }))
		// Each step's rank and name, past the mark before it ("≫ gap", read as "A clear gap, then").
		const names = () => preview().getAllByRole("listitem").map((step) => step.textContent?.replace(/^.*?(?=\d+[A-Z])/, ""))
		expect(names()).toEqual(["1Front", "2End"])
		expect(preview().getByText("A clear gap, then")).toBeInTheDocument()
		fireEvent.change(ranking, { target: { value: "End >= Front" } })
		expect(names()).toEqual(["1End", "2Front"])
		expect(preview().getByText("Level with it")).toBeInTheDocument()
	})
	it("draws the guide beside the form, following the editor's tab (review item 18)", async () => {
		renderEditor()
		fireEvent.click(await screen.findByRole("button", { name: "Guide beside" }))
		const beside = within(screen.getByRole("complementary", { name: "The guide as visitors will see it" }))
		expect(beside.getByText("Recommended umas")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Hide the guide" }))
		expect(screen.queryByRole("complementary", { name: "The guide as visitors will see it" })).toBeNull()
	})
	it("marks the guide under construction and saves it", async () => {
		renderEditor()
		const toggle = await screen.findByRole("checkbox", { name: /Under construction/ })
		expect(toggle).not.toBeChecked()
		fireEvent.click(toggle)
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect((puts()[0].body as GuideDocument).under_construction).toBe(true)
	})

	it("marks a deck as swap-ins and saves it", async () => {
		renderEditor()
		fireEvent.click(await screen.findByRole("tab", { name: /Front/ }))
		const toggle = screen.getByRole("button", { name: "Swap-ins" })
		expect(toggle).toHaveAttribute("aria-pressed", "false")
		fireEvent.click(toggle)
		expect(toggle).toHaveAttribute("aria-pressed", "true")
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect((puts()[0].body as GuideDocument).decks[0].is_highlighted).toBe(true)
	})

	it("shows a refused save beside its field and on its tab", async () => {
		answers["PUT /pvp-guides/7/document"] = respond(400, {
			error: "No skill on global has this name: [[Nope]]",
			errors: [{ path: "style_notes[0].body", message: "No skill on global has this name: [[Nope]]" }],
		})
		renderEditor()
		fireEvent.change(await screen.findByLabelText("Style ranking"), { target: { value: "x" } })
		expect(await screen.findByText("Not saved: 1 problem to fix")).toBeInTheDocument()
		const tabs = within(screen.getByRole("tablist", { name: "Guide section" }))
		expect(tabs.getByRole("tab", { name: /Front/ })).toHaveTextContent("1")
		fireEvent.click(tabs.getByRole("tab", { name: /Front/ }))
		expect(screen.getByRole("alert")).toHaveTextContent("No skill on global has this name: [[Nope]]")
	})

	it("offers the other editor's document when a save collides", async () => {
		answers["PUT /pvp-guides/7/document"] = respond(409, {
			error: "Someone saved this guide since you opened it.",
			current: { ...document(), version: 9, style_ranking: "Theirs" },
		})
		renderEditor()
		fireEvent.change(await screen.findByLabelText("Style ranking"), { target: { value: "Mine" } })
		expect(await screen.findByRole("heading", { name: "Someone saved this guide since you opened it" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Load theirs" }))
		expect(screen.getByLabelText("Style ranking")).toHaveValue("Theirs")
		expect(screen.getByText("Saved")).toBeInTheDocument()
	})

	it("adds an uma through the picker and a card through a deck slot", async () => {
		renderEditor()
		fireEvent.click(await screen.findByRole("tab", { name: /Front/ }))
		fireEvent.click(screen.getByRole("button", { name: "Add uma" }))
		const picker = within(screen.getByRole("dialog", { name: "Add an uma to Front" }))
		// The uma already in Front stays visible, blocked.
		expect(picker.getByRole("button", { name: /Maruzensky/ })).toBeDisabled()
		fireEvent.click(picker.getByRole("button", { name: /Seiun Sky/ }))
		expect(screen.getByText("Seiun Sky")).toBeInTheDocument()

		fireEvent.click(screen.getByRole("button", { name: "Slot 2" }))
		const cards = within(screen.getByRole("dialog", { name: "Card 2 of Standard" }))
		expect(cards.getByRole("button", { name: /Super Creek/ })).toBeDisabled()
		fireEvent.click(cards.getByRole("button", { name: /Fine Motion/ }))
		expect(screen.getByText("Fine Motion")).toBeInTheDocument()

		await waitFor(() => expect(puts().length).toBeGreaterThan(0))
		const body = puts()[puts().length - 1].body as GuideDocument
		expect(body.uma_recommendations.map((row) => row.uma)).toEqual([41, 43])
		expect(body.decks[0].slots.map((slot) => [slot.slot, slot.support_card])).toEqual([[6, 303], [2, 304]])
	})

	it("publishes to supporters from the dialog, Supporters picked to start", async () => {
		answers["PATCH /pvp-guides/7"] = (body) => ({ status: 200, body: { ...document(), ...(body as object), version: 5 } })
		renderEditor()
		fireEvent.click(await screen.findByRole("button", { name: "Publish" }))
		const dialog = within(screen.getByRole("dialog", { name: "Who can see this guide?" }))
		expect(dialog.getByRole("radio", { name: /Supporters/ })).toBeChecked()
		// The checklist shows on the way out of Private.
		expect(dialog.getByText("Nothing yet for Pace, Late, End.")).toBeInTheDocument()
		fireEvent.click(dialog.getByRole("button", { name: "Save" }))
		// The dialog closes, and the header names the new setting.
		expect(await screen.findByRole("button", { name: "Visibility" })).toBeInTheDocument()
		expect(screen.getByText("Supporters")).toBeInTheDocument()
		expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ visibility: "supporters" })
	})

	it("sets the guide alone: no My team and Gallery switch under any choice", async () => {
		// The switch is retired: they are open on every event (guide-visibility-plan-2.md).
		answers["PATCH /pvp-guides/7"] = (body) => ({ status: 200, body: { ...document(), ...(body as object), version: 5 } })
		renderEditor()
		fireEvent.click(await screen.findByRole("button", { name: "Publish" }))
		const dialog = within(screen.getByRole("dialog", { name: "Who can see this guide?" }))
		fireEvent.click(dialog.getByRole("radio", { name: /Public/ }))
		expect(dialog.queryByRole("checkbox")).not.toBeInTheDocument()
		fireEvent.click(dialog.getByRole("button", { name: "Save" }))
		expect(await screen.findByRole("button", { name: "Visibility" })).toBeInTheDocument()
		expect(screen.getByText("Public")).toBeInTheDocument()
		expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ visibility: "public" })
	})

	it("starts a guide for an event that has none", async () => {
		answers["GET /pvp-guides/editable"] = respond(200, { guides: [], events: [{ kind: "cm", event: 10, name: "Aquarius Cup" }] })
		answers["POST /pvp-guides"] = (body) => ({ status: 201, body: { ...document(), version: 1, scenario: (body as { scenario: number | null }).scenario } })
		renderEditor()
		expect(await screen.findByRole("heading", { name: "No guide for Aquarius Cup yet" })).toBeInTheDocument()
		fireEvent.change(screen.getByRole("combobox", { name: "Scenario" }), { target: { value: "1" } })
		fireEvent.click(screen.getByRole("button", { name: "Start empty" }))
		expect(await screen.findByRole("tab", { name: /Front/ })).toBeInTheDocument()
		expect(calls.find((call) => call.method === "POST")?.body).toEqual({ kind: "cm", event: 10, scenario: 1, copy_from: null })
	})

	it("tells an account that may not edit", async () => {
		answers["GET /pvp-guides/editable"] = respond(403, { error: "Only guide editors can do that." })
		renderEditor()
		expect(await screen.findByText("This account can't edit guides.")).toBeInTheDocument()
	})
})

describe("GuideEditor changelog", () => {
	const at = (hour: number) => new Date(2099, 0, 9, hour, 5).toISOString()
	const line = (key: string, text: string) => ({ key, text, automatic: text, hidden: false })
	const ENTRIES = (): ChangelogEntry[] => [
		{
			id: 31, changed_at: at(18), audience: "public", is_hidden: false,
			// Neither name is in the guide any more: the chips come from the catalogue.
			lines: [
				line("skill:front:speed:3", "Removed [[Left-Handed ○]] from Front."),
				line("uma:late:42", "Removed ((Gold Ship)) from Late."),
				line("text:meta_analysis", "Updated the meta analysis."),
			],
		},
		{ id: 30, changed_at: at(9), audience: "internal", is_hidden: false, lines: [line("ranking", "Changed the style ranking to Front.")] },
	]
	/** What the API holds, changed by each PATCH as it would. */
	let entries: ChangelogEntry[]
	const ROLLED = "many:skill:front"
	const MEMBERS = Array.from({ length: 7 }, (_, index) => line(`skill:front:speed:${100 + index}`, `Removed skill ${index} from Front.`))

	function patch(id: number) {
		return (body: unknown) => {
			const change = body as ChangelogChange
			const entry = entries.find((row) => row.id === id)!
			let lines = entry.lines
			if (change.reword) {
				const { key, text } = change.reword
				lines = lines.map((row) => (row.key === key ? { ...row, text: text || row.automatic } : row))
			}
			if (change.hide?.includes(ROLLED)) lines = lines.flatMap((row) => (row.key === ROLLED ? MEMBERS.map((member) => ({ ...member, hidden: true })) : [row]))
			lines = lines.map((row) => ({ ...row, hidden: change.hide?.includes(row.key) ? true : change.show?.includes(row.key) ? false : row.hidden }))
			if (change.show?.includes(MEMBERS[0].key) && MEMBERS.every((member) => change.show?.includes(member.key))) {
				lines = [line(ROLLED, "Changed 7 skills on Front."), ...lines.filter((row) => !MEMBERS.some((member) => member.key === row.key))]
			}
			const next = { ...entry, lines, is_hidden: change.is_hidden ?? entry.is_hidden }
			entries = entries.map((row) => (row.id === id ? next : row))
			return { status: 200, body: next }
		}
	}
	const patches = () => calls.filter((call) => call.method === "PATCH")
	const readerFetches = () => calls.filter((call) => call.method === "GET" && call.path === "/pvp-guides/cm/10")

	beforeEach(() => {
		entries = ENTRIES()
		answers["GET /pvp-guides/7/changelog"] = () => ({ status: 200, body: { entries } })
		answers["PATCH /pvp-guides/7/changelog/31"] = patch(31)
		answers["PATCH /pvp-guides/7/changelog/30"] = patch(30)
		answers["GET /pvp-guides/cm/10"] = respond(200, READER)
	})

	async function openPanel() {
		renderEditor()
		fireEvent.click(await screen.findByRole("menuitem", { name: "Changelog" }))
		const dialog = screen.getByRole("dialog", { name: "Changelog" })
		await within(dialog).findAllByRole("listitem")
		return dialog
	}
	const block = (index: number) => within(screen.getByRole("dialog", { name: "Changelog" })).getAllByRole("region")[index]
	const row = (text: RegExp) => within(block(0)).getAllByRole("listitem").find((item) => text.test(item.textContent ?? ""))!
	/** A press with the focus where a real one leaves it. */
	const press = (scope: HTMLElement, name: string | RegExp) => {
		const button = within(scope).getByRole("button", { name })
		button.focus()
		fireEvent.click(button)
	}

	it("has no Changelog in the menu on an API without the route", async () => {
		delete answers["GET /pvp-guides/7/changelog"]
		renderEditor()
		expect(await screen.findByRole("menuitem", { name: "Revision history" })).toBeInTheDocument()
		await waitFor(() => expect(calls.some((call) => call.path === "/pvp-guides/7/changelog")).toBe(true))
		expect(screen.queryByRole("menuitem", { name: "Changelog" })).not.toBeInTheDocument()
	})

	it("lists each sitting with its time, the internal one marked, and chips for what has left the guide", async () => {
		await openPanel()
		expect(within(block(0)).getByRole("heading").textContent).toMatch(/^2099\/1\/9 · \D*6:05|18:05/)
		expect(within(block(0)).queryByText("Editors only")).toBeNull()
		expect(within(block(1)).getByText("Editors only")).toBeInTheDocument()
		// A chip, and a face with her name: neither is left as the marks.
		expect(row(/Left-Handed/).textContent).toMatch(/^Removed Left-Handed\s○ from Front\./)
		expect(row(/Gold Ship/).querySelector(".uma-frame")).not.toBeNull()
	})

	it("sends the waiting save before it asks for the entries", async () => {
		renderEditor()
		const item = await screen.findByRole("menuitem", { name: "Changelog" })
		fireEvent.change(screen.getByLabelText("Style ranking"), { target: { value: "End" } })
		fireEvent.click(item)
		await within(screen.getByRole("dialog", { name: "Changelog" })).findAllByRole("listitem")
		const order = calls.map((call) => `${call.method} ${call.path}`)
		expect(order.lastIndexOf("GET /pvp-guides/7/changelog")).toBeGreaterThan(order.indexOf("PUT /pvp-guides/7/document"))
		expect(puts()).toHaveLength(1)
	})

	it("waits for a save already on its way, and sends no second one beside it", async () => {
		renderEditor()
		const item = await screen.findByRole("menuitem", { name: "Changelog" })
		let land = () => {}
		const answered = globalThis.fetch
		vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
			if (init?.method === "PUT") await new Promise<void>((resolve) => { land = resolve })
			return answered(url, init)
		}))
		fireEvent.change(screen.getByLabelText("Style ranking"), { target: { value: "End" } })
		expect(await screen.findByText("Saving…")).toBeInTheDocument()
		const asked = () => calls.filter((call) => call.path === "/pvp-guides/7/changelog").length
		const before = asked()
		fireEvent.click(item)
		expect(await screen.findByText("Loading…")).toBeInTheDocument()
		await new Promise((resolve) => setTimeout(resolve, 30))
		expect(asked()).toBe(before)
		land()
		await within(screen.getByRole("dialog", { name: "Changelog" })).findAllByRole("listitem")
		expect(puts()).toHaveLength(1)
	})

	it("waits for the save when two callers ask for it at once", async () => {
		// Strict mode runs the panel's effect twice, so the second finds the edit
		// already taken by the first and must still wait for it to land.
		renderEditor({ strict: true })
		const item = await screen.findByRole("menuitem", { name: "Changelog" })
		let land = () => {}
		const answered = globalThis.fetch
		vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
			if (init?.method === "PUT") await new Promise<void>((resolve) => { land = resolve })
			return answered(url, init)
		}))
		const asked = () => calls.filter((call) => call.path === "/pvp-guides/7/changelog").length
		const before = asked()
		fireEvent.change(screen.getByLabelText("Style ranking"), { target: { value: "End" } })
		fireEvent.click(item)
		await new Promise((resolve) => setTimeout(resolve, 30))
		expect(asked()).toBe(before)
		land()
		await within(screen.getByRole("dialog", { name: "Changelog" })).findAllByRole("listitem")
		expect(puts()).toHaveLength(1)
	})

	it("rewords a line in place, brings the automatic wording back, and keeps the focus on the line", async () => {
		await openPanel()
		press(row(/meta analysis/), "Reword")
		const field = screen.getByRole("textbox", { name: "Wording" })
		expect(field).toHaveFocus()
		expect(field).toHaveValue("Updated the meta analysis.")
		expect(field).toHaveAttribute("maxlength", "300")
		fireEvent.change(field, { target: { value: "New meta:\n[[Groundwork]] first." } })
		fireEvent.keyDown(field, { key: "Enter" })
		await waitFor(() => expect(row(/New meta/)).toBeDefined())
		expect(patches()[0].body).toEqual({ reword: { key: "text:meta_analysis", text: "New meta: [[Groundwork]] first." } })
		expect(within(row(/New meta/)).getByRole("button", { name: "Reword" })).toHaveFocus()

		press(row(/New meta/), "Use the automatic wording")
		await waitFor(() => expect(row(/Updated the meta analysis/)).toBeDefined())
		expect(patches()[1].body).toEqual({ reword: { key: "text:meta_analysis", text: "" } })
		expect(within(row(/meta analysis/)).queryByRole("button", { name: "Use the automatic wording" })).toBeNull()
		expect(within(row(/meta analysis/)).getByRole("button", { name: "Reword" })).toHaveFocus()
	})

	it("cancels a rewording on Escape and leaves the panel open", async () => {
		await openPanel()
		press(row(/meta analysis/), "Reword")
		const field = screen.getByRole("textbox", { name: "Wording" })
		fireEvent.change(field, { target: { value: "Something else" } })
		// Not prevented, the browser would close the dialog.
		expect(fireEvent.keyDown(field, { key: "Escape" })).toBe(false)
		expect(within(row(/meta analysis/)).getByRole("button", { name: "Reword" })).toHaveFocus()
		expect(patches()).toHaveLength(0)
	})

	it("shows a refusal under the wording and keeps what was typed", async () => {
		const message = "No skill on global has this name: [[Nope]]"
		answers["PATCH /pvp-guides/7/changelog/31"] = respond(400, { error: message, errors: [{ path: "reword.text", message }] })
		await openPanel()
		const fetched = readerFetches().length
		press(row(/meta analysis/), "Reword")
		const field = screen.getByRole("textbox", { name: "Wording" })
		fireEvent.change(field, { target: { value: "See [[Nope]]" } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		expect(await within(block(0)).findByRole("alert")).toHaveTextContent(message)
		expect(screen.getByRole("textbox", { name: "Wording" })).toHaveValue("See [[Nope]]")
		expect(readerFetches()).toHaveLength(fetched)
	})

	it("deletes a line in place and puts it back, and the next save goes out on the same version", async () => {
		await openPanel()
		press(row(/Gold Ship/), "Delete")
		await waitFor(() => expect(within(row(/Gold Ship/)).getByText("Deleted")).toBeInTheDocument())
		expect(patches()[0].body).toEqual({ hide: ["uma:late:42"] })
		expect(row(/Gold Ship/).querySelector("del")).not.toBeNull()
		const undo = within(row(/Gold Ship/)).getByRole("button", { name: "Put back" })
		expect(undo).toHaveFocus()
		// The reader's guide is asked for again, and the page has it.
		await waitFor(() => expect(screen.getByTestId("reader").textContent).toBe("ready"))
		const fetched = readerFetches().length
		fireEvent.click(undo)
		await waitFor(() => expect(within(row(/Gold Ship/)).getByRole("button", { name: "Delete" })).toHaveFocus())
		expect(patches()[1].body).toEqual({ show: ["uma:late:42"] })
		await waitFor(() => expect(readerFetches().length).toBe(fetched + 1))

		expect(puts()).toHaveLength(0)
		fireEvent.click(screen.getByRole("button", { name: "Close" }))
		fireEvent.change(screen.getByLabelText("Style ranking"), { target: { value: "End" } })
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].body as GuideDocument).toMatchObject({ version: 3, style_ranking: "End", short_description: "Mile on turf." })
		expect(await screen.findByText("Saved")).toBeInTheDocument()
	})

	it("says beside its line that a line has gone", async () => {
		const message = "That line isn't there any more."
		answers["PATCH /pvp-guides/7/changelog/31"] = respond(400, { error: message, errors: [{ path: "hide[0]", message }] })
		await openPanel()
		press(row(/Gold Ship/), "Delete")
		await waitFor(() => expect(within(row(/Gold Ship/)).getByRole("alert")).toHaveTextContent(message))
		expect(within(block(0)).getAllByRole("alert")).toHaveLength(1)
	})

	it("deletes a rolled-up line and puts every line under it back in one press", async () => {
		entries[0].lines = [line(ROLLED, "Changed 7 skills on Front."), line("text:meta_analysis", "Updated the meta analysis.")]
		await openPanel()
		press(row(/Changed 7 skills/), "Delete")
		const all = await within(block(0)).findByRole("button", { name: "Put back all 7" })
		expect(all).toHaveFocus()
		expect(within(block(0)).getAllByText("Deleted")).toHaveLength(7)
		fireEvent.click(all)
		await waitFor(() => expect(within(row(/Changed 7 skills/)).getByRole("button", { name: "Delete" })).toHaveFocus())
		expect(patches()[1].body).toEqual({ show: MEMBERS.map((member) => member.key) })
		expect(within(block(0)).queryByRole("button", { name: /^Put back/ })).toBeNull()
	})

	it("deletes a whole internal entry and puts it back, with nothing to fetch for readers", async () => {
		await openPanel()
		const fetched = readerFetches().length
		press(block(1), "Delete entry")
		await waitFor(() => expect(within(block(1)).getByRole("button", { name: "Put back" })).toHaveFocus())
		expect(patches()[0].body).toEqual({ is_hidden: true })
		expect(within(block(1)).getByText("Deleted")).toBeInTheDocument()
		// Its lines stay to be read, and come back as one.
		expect(within(block(1)).getByRole("listitem")).toHaveTextContent("Changed the style ranking to Front.")
		expect(within(block(1)).queryByRole("button", { name: "Reword" })).toBeNull()
		press(block(1), "Put back")
		await waitFor(() => expect(within(block(1)).getByRole("button", { name: "Delete entry" })).toHaveFocus())
		expect(patches()[1].body).toEqual({ is_hidden: false })
		expect(readerFetches()).toHaveLength(fetched)
	})

	it("says when the list didn't load, and when it is empty", async () => {
		answers["GET /pvp-guides/7/changelog"] = respond(500, {})
		renderEditor()
		fireEvent.click(await screen.findByRole("menuitem", { name: "Changelog" }))
		expect(await screen.findByText("The changelog didn't load.")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Close" }))
		entries = []
		answers["GET /pvp-guides/7/changelog"] = respond(200, { entries: [] })
		fireEvent.click(screen.getByRole("menuitem", { name: "Changelog" }))
		expect(await screen.findByText("No changes yet.")).toBeInTheDocument()
	})
})
