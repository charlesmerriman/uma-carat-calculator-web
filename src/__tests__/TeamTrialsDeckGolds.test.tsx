import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, useLocation } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { makeUma } from "./fixtures/teamTrialsFixture"
import type { CatalogueGoldSkill, CatalogueSkill, CatalogueSkillLink, CatalogueSupportCard } from "../types/pvpTeam"
import type { TrialsPlannedRunner } from "../types/teamTrials"
import { PlanKit, type DeckCatalogue } from "../components/team-trials/PlannedRunnerColumn"

/**
 * A card's gold skills in a plan's deck and in its card picker: a chip each,
 * for a card out on Global (from its links) and for one still to come (its
 * `gold_skills`). A chip opens the skill's popup and never picks the card
 * (notes/team-trials-plan-3.md, item 5; the team, 2026-12-21).
 */

const DAY = 24 * 60 * 60 * 1000
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString()
/** Her banner, and Super Creek's before it, so "By her release" lists the card. */
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorDataSafe: () => null,
	useCalculatorData: () => ({
		umaBannerData: [{ banner_timeline: { start_date: inDays(400) }, umas: [{ id: 2 }] }],
		supportBannerData: [{ banner_timeline: { start_date: inDays(300) }, support_cards: [{ id: 902 }] }],
		storyEventData: [],
	}),
}))
vi.mock("../services/rosterQueries", () => ({ useRoster: () => ({ data: undefined }) }))

const SKILLS: CatalogueSkill[] = [
	{ id: 501, game_id: 200331, name: "Professor of Curvature", description: "Increase velocity on a corner.", image: null, rarity: 2, tier: 2, group_id: 1, cost: 180 },
	{ id: 502, game_id: 200332, name: "Corner Adept", description: "", image: null, rarity: 1, tier: 1, group_id: 1, cost: 90 },
]
const gold = (id: number, name: string, uses_translation = false): CatalogueGoldSkill => ({
	id, game_id: 200000 + id, name, image: null, rarity: 2, tier: 2, version: "◎ gold", is_evolved: false, availability: "jp", cost: 170, uses_translation,
})

const card = (id: number, name: string, skills: CatalogueSkillLink[], more: Partial<CatalogueSupportCard> = {}): CatalogueSupportCard =>
	({ id, game_id: 30000 + id, name, title: "Title", image: "/c.png", image_borderless: null, card_type: "speed", rarity: 3, on_global: true, skills, ...more })

/** On Global, with a gold and a white among its hints. */
const GLOBAL_CARD = card(901, "Kitasan Black", [{ skill: 501, source: "hint" }, { skill: 502, source: "hint" }])
/** Not out yet, with three golds: one named by UmaTL, one still in Japanese. */
const LATER_CARD = card(902, "Super Creek", [], {
	on_global: false,
	gold_skills: [gold(601, "Clean Sweep", true), gold(602, "Regnant"), gold(603, "当機立断")],
})
/** Not out yet and with no golds. */
const PLAIN_CARD = card(903, "Mejiro Ryan", [], { on_global: false, gold_skills: [] })

const LIST = [GLOBAL_CARD, LATER_CARD, PLAIN_CARD]
const CARDS: DeckCatalogue = { list: LIST, byId: new Map(LIST.map((each) => [each.id, each])) }

function Where() {
	return <output data-testid="path">{useLocation().pathname}</output>
}

function renderDeck(cards: TrialsPlannedRunner["cards"] = [{ slot: 1, support_card: 901 }, { slot: 2, support_card: 902 }, { slot: 3, support_card: 903 }]) {
	const runner = makeUma(2, { name: "Gold Ship", on_global: false })
	const plan: Pick<TrialsPlannedRunner, "uma" | "style" | "cards" | "parents"> = { uma: 2, style: "pace", cards, parents: [] }
	const onEdit = vi.fn()
	render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={["/app/team-trials"]}>
				<PlanKit
					book={{ umasById: new Map([[2, runner]]), veteransById: new Map() }}
					runner={runner}
					plan={plan}
					cards={CARDS}
					skillsById={new Map(SKILLS.map((each) => [each.id, each]))}
					refusal={null}
					onEdit={onEdit}
				/>
				<Where />
			</MemoryRouter>
		</TestQueryProvider>
	)
	return { onEdit, user: userEvent.setup() }
}

/** The open popup: drawn on <body>, aria-hidden. */
const popup = () => document.querySelector("[data-floating-ui-portal] .skill-card")
const chipsOf = (tile: HTMLElement) => within(tile.closest("li") as HTMLElement).queryAllByRole("link", { name: /^Gold skill:/ })

beforeEach(() => {
	// The popup's body never lands: its header, drawn from the chip's own facts, is what these tests read.
	vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})))
})

describe("a plan's deck tile", () => {
	it("lists the golds of a card out on Global and of one still to come, each a link beside the tile's button", () => {
		renderDeck()
		const global = screen.getByRole("button", { name: "Card 1: Kitasan Black (Title)" })
		// Only the gold: the white hint stays off the tile.
		expect(chipsOf(global).map((chip) => chip.textContent)).toEqual(["Gold skill:Professor of Curvature"])
		expect(chipsOf(global)[0]).toHaveAttribute("href", "/app/skills/200331")
		expect(global.querySelector("a")).toBeNull()

		const later = screen.getByRole("button", { name: "Card 2: Super Creek (Title)" })
		expect(chipsOf(later).map((chip) => chip.textContent)).toEqual(["Gold skill:Clean Sweep", "Gold skill:Regnant", "Gold skill:当機立断"])
		expect(within(later.closest("li") as HTMLElement).getByText("当機立断")).toHaveAttribute("lang", "ja")

		expect(chipsOf(screen.getByRole("button", { name: "Card 3: Mejiro Ryan (Title)" }))).toEqual([])
	})

	it("opens the skill's popup on a click, and neither the picker nor the skill's page", async () => {
		const { user } = renderDeck()
		await user.click(screen.getByRole("link", { name: /^Gold skill:\s*Regnant$/ }))
		expect(popup()).toHaveTextContent("Regnant")
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		expect(screen.getByTestId("path")).toHaveTextContent("/app/team-trials")
		// The rest of the tile still opens the picker.
		await user.click(screen.getByRole("button", { name: "Card 2: Super Creek (Title)" }))
		expect(screen.getByRole("dialog", { name: "Card 2 for Gold Ship" })).toBeInTheDocument()
	})

	it("credits UmaTL under the deck only when it draws a name of theirs", () => {
		renderDeck()
		expect(screen.getByRole("link", { name: "UmaTL" }).closest("p")).toHaveTextContent("Some skill names: UmaTL fan translation.")
	})

	it("credits nobody for Global's own names", () => {
		renderDeck([{ slot: 1, support_card: 901 }])
		expect(screen.queryByText(/fan translation/)).not.toBeInTheDocument()
	})
})

describe("the card picker's gold chips", () => {
	async function openPicker() {
		// Super Creek in slot 1, so in the empty slot 6's picker her tile is blocked and Kitasan Black's is free.
		const drawn = renderDeck([{ slot: 1, support_card: 902 }])
		await drawn.user.click(screen.getByRole("button", { name: "Add borrowed card" }))
		return { ...drawn, picker: within(screen.getByRole("dialog")) }
	}

	it("open the popup over the picker, and never pick the card", async () => {
		const { user, onEdit, picker } = await openPicker()
		await user.click(picker.getByRole("link", { name: /^Gold skill:\s*Professor of Curvature$/ }))
		expect(popup()).toHaveTextContent("Professor of Curvature")
		expect(popup()?.closest(".z-\\[10001\\]")).not.toBeNull()
		expect(onEdit).not.toHaveBeenCalled()
		expect(screen.getByRole("dialog")).toBeInTheDocument()

		// Escape closes the popup first, the picker second.
		await user.keyboard("{Escape}")
		await waitFor(() => expect(popup()).toBeNull())
		expect(screen.getByRole("dialog")).toBeInTheDocument()
		await user.keyboard("{Escape}")
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
	})

	it("open on a blocked tile too, while the tile itself still can't be picked", async () => {
		const { user, onEdit, picker } = await openPicker()
		const blocked = picker.getByRole("button", { name: /Super Creek/ })
		expect(blocked).toBeDisabled()
		expect(blocked).toHaveAccessibleDescription("Already in this deck")
		await user.click(within(blocked.closest("li") as HTMLElement).getByRole("link", { name: /^Gold skill:\s*Clean Sweep$/ }))
		expect(popup()).toHaveTextContent("Clean Sweep")
		expect(onEdit).not.toHaveBeenCalled()
	})

	it("leave the rest of the tile picking the card", async () => {
		const { user, onEdit, picker } = await openPicker()
		await user.click(picker.getByRole("button", { name: /Kitasan Black/ }))
		expect(onEdit).toHaveBeenCalledOnce()
	})

	it("close the picker when followed to the skill's page", async () => {
		const { user, picker } = await openPicker()
		picker.getByRole("link", { name: /^Gold skill:\s*Professor of Curvature$/ }).focus()
		await user.keyboard("{Enter}")
		expect(screen.getByTestId("path")).toHaveTextContent("/app/skills/200331")
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
	})

	it("carry a release tag under All only, and UmaTL's credit where a listed name is theirs", async () => {
		const { user, picker } = await openPicker()
		const tile = () => picker.getByText("Mejiro Ryan").closest("li") as HTMLElement
		expect(picker.getByRole("button", { name: "By her release" })).toHaveAttribute("aria-pressed", "true")
		// Super Creek comes out before her: listed, with no date.
		expect(picker.getByText("Super Creek")).toBeInTheDocument()
		expect(picker.queryByText(/^Out /)).not.toBeInTheDocument()
		const credit = () => picker.queryByText(/fan translation/)
		expect(credit()).toBeInTheDocument()

		await user.click(picker.getByRole("button", { name: "Global only" }))
		expect(credit()).not.toBeInTheDocument()

		await user.click(within(picker.getByRole("group", { name: "Release" })).getByRole("button", { name: "All" }))
		expect(within(tile()).getByText("JP only")).toBeInTheDocument()
		expect(picker.getByRole("button", { name: /Mejiro Ryan/ })).toHaveAccessibleDescription("JP only")
	})
})
