/**
 * The guide editors' "Formatting help" window (editor/FormattingHelp.tsx):
 * it opens from the strip's button, floats without blocking the editor,
 * draws its examples with the reader's own components (a skill as a chip, an
 * uma as her picture, a deck note as the card's tags and Link badge), and
 * closes with its X or Escape.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { FormattingHelp } from "../components/pvp/editor/FormattingHelp"
import { GuideEditorContext, type GuideEditorContextType } from "../components/pvp/editor/GuideEditorContext"
import { hydrateGuide } from "../utils/guideDocument"
import type { PvpCatalogueIndex } from "../hooks/usePvpCatalogue"
import type { CatalogueSkill, CatalogueSupportCard, CatalogueUma, PvpCatalogue } from "../types/pvpTeam"
import type { GuideDocument } from "../types/guideDocument"
import type { RaceEvent } from "../types"

const apt = { turf: 8, dirt: 1, short: 6, mile: 8, medium: 7, long: 4, front: 8, pace: 5, late: 2, end: 1 }
const uma = (id: number, name: string): CatalogueUma => ({
	id, name, image: null, portrait: `/media/umas/${id}.png`, rarity: 3, running_style: 1, character_id: 1, is_variant: name.includes("("), on_global: true, apt, skills: [],
}) as CatalogueUma
const card = (id: number, name: string): CatalogueSupportCard => ({ id, name, image: null, card_type: "wit", rarity: 3, title: "", on_global: true, skills: [] })
const skill = (id: number, name: string): CatalogueSkill => ({ id, name, description: `${name} does a thing.`, image: null, rarity: 1, tier: 1, group_id: id, cost: 100, version: "○ white" })

const CATALOGUE: PvpCatalogue = {
	umas: [uma(41, "Gold Ship"), uma(42, "Oguri Cap"), uma(43, "Oguri Cap (Christmas)")],
	support_cards: [card(302, "Fine Motion")],
	skills: [skill(1, "Groundwork"), skill(2, "Concentration")],
} as PvpCatalogue
const INDEX: PvpCatalogueIndex = {
	catalogue: CATALOGUE,
	umasById: new Map(CATALOGUE.umas.map((row) => [row.id, row])),
	cardsById: new Map(CATALOGUE.support_cards.map((row) => [row.id, row])),
	skillsById: new Map(CATALOGUE.skills.map((row) => [row.id, row])),
}

const DOCUMENT = {
	id: 7, version: 3, event_type: "champions_meeting", event: 10, visibility: "private",
	updated_at: "2099-01-01T00:00:00Z", scenario: null, style_ranking: "", short_description: "", meta_analysis: "",
	under_construction: false, admin_comments: "", stat_configs: [], team_comps: [], uma_recommendations: [],
	skill_recommendations: [], style_notes: [], decks: [],
} as unknown as GuideDocument

function renderHelp(community = false) {
	const context: GuideEditorContextType = {
		document: DOCUMENT,
		update: () => {},
		index: INDEX,
		event: { id: 10, name: "Aquarius Cup" } as RaceEvent,
		errors: [],
		hydrated: hydrateGuide(DOCUMENT, INDEX, [], null),
		releaseFor: () => true,
		community,
	} as unknown as GuideEditorContextType
	render(
		<TestQueryProvider>
			<MemoryRouter>
				<GuideEditorContext.Provider value={context}>
					<FormattingHelp />
				</GuideEditorContext.Provider>
			</MemoryRouter>
		</TestQueryProvider>
	)
}

describe("FormattingHelp", () => {
	it("opens a floating window whose examples are drawn by the guide's own components", () => {
		renderHelp()
		const button = screen.getByRole("button", { name: "Formatting Help" })
		expect(button).toHaveAttribute("aria-expanded", "false")
		fireEvent.click(button)
		expect(button).toHaveAttribute("aria-expanded", "true")
		const help = screen.getByRole("dialog", { name: "Formatting Help" })
		// Non-modal: the editor behind it stays usable.
		expect(help).toHaveAttribute("aria-modal", "false")
		// What you type, beside how it is drawn: the catalogue's names, preferred ones first.
		expect(within(help).getAllByText("[[Concentration]]").length).toBeGreaterThan(0)
		expect(within(help).getAllByRole("group", { name: "Concentration" }).length).toBeGreaterThan(0)
		expect(within(help).getByText("((Oguri Cap (Christmas)))")).toBeInTheDocument()
		expect(within(help).getByRole("img", { name: "Oguri Cap (Christmas)" })).toBeInTheDocument()
		expect(within(help).getByText("Must have").closest("mark")).not.toBeNull()
		// The ranking, drawn as the guide's ladder.
		expect(within(help).getByText("Pace >> End > Late >= Front")).toBeInTheDocument()
		expect(within(help).getByRole("group", { name: "How the ranking will look" })).toBeInTheDocument()
		// A deck card: its tag, its Link badge and the "or any" line.
		// "2SP" twice: drawn as the card's tag, and named in the list of tag words.
		expect(within(help).getAllByText("2SP").map((element) => element.tagName)).toEqual(["SPAN", "CODE"])
		expect(within(help).getByRole("img", { name: "Linked to the scenario" })).toBeInTheDocument()
		expect(within(help).getByText((_, element) => /^or any\s+Wit card$/.test(element?.textContent ?? ""))).toBeInTheDocument()
		expect(within(help).queryByText(/Links can't go in a community guide/)).not.toBeInTheDocument()
	})

	it("says links can't go in a community guide, and closes with Escape or its X", async () => {
		renderHelp(true)
		const button = screen.getByRole("button", { name: "Formatting Help" })
		fireEvent.click(button)
		expect(screen.getByText(/Links can't go in a community guide/)).toBeInTheDocument()
		fireEvent.keyDown(window, { key: "Escape" })
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
		expect(button).toHaveFocus()
		fireEvent.click(button)
		fireEvent.click(screen.getByRole("button", { name: "Close formatting help" }))
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
	})
})
