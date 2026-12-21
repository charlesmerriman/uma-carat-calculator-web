import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { makeUma } from "./fixtures/teamTrialsFixture"
import type { CatalogueSkill, CatalogueSkillLink, CatalogueSupportCard } from "../types/pvpTeam"
import type { TrialsPlannedRunner } from "../types/teamTrials"
import { PlanKit, type DeckCatalogue } from "../components/team-trials/PlannedRunnerColumn"

/**
 * A plan's deck names each chosen card's gold skills, the card picker's chips
 * on the tile (notes/team-trials-plan-3.md, item 5 after T1). A card not out on
 * Global has no skill links in the catalogue, so its tile shows none.
 */

const SKILLS: CatalogueSkill[] = [
	{ id: 501, name: "Professor of Curvature", description: "Increase velocity on a corner.", image: null, rarity: 2, tier: 2, group_id: 1, cost: 180 },
	{ id: 502, name: "Corner Adept", description: "", image: null, rarity: 1, tier: 1, group_id: 1, cost: 90 },
]

const card = (id: number, name: string, skills: CatalogueSkillLink[]): CatalogueSupportCard =>
	({ id, game_id: 30000 + id, name, title: "Title", image: "/c.png", image_borderless: null, card_type: "speed", rarity: 3, skills })

/** On Global, with a gold and a white among its hints. */
const GLOBAL_CARD = card(901, "Kitasan Black", [{ skill: 501, source: "hint" }, { skill: 502, source: "hint" }])
/** JP only: the catalogue sends no skill links. */
const JP_CARD = card(902, "Super Creek", [])

const CARDS: DeckCatalogue = { list: [GLOBAL_CARD, JP_CARD], byId: new Map([GLOBAL_CARD, JP_CARD].map((each) => [each.id, each])) }

function renderDeck() {
	const runner = makeUma(2, { name: "Gold Ship" })
	const plan: Pick<TrialsPlannedRunner, "uma" | "style" | "cards" | "parents"> = {
		uma: 2,
		style: "pace",
		cards: [{ slot: 1, support_card: 901 }, { slot: 2, support_card: 902 }],
		parents: [],
	}
	render(
		<TestQueryProvider>
			<PlanKit
				book={{ umasById: new Map([[2, runner]]), veteransById: new Map() }}
				runner={runner}
				plan={plan}
				cards={CARDS}
				skillsById={new Map(SKILLS.map((each) => [each.id, each]))}
				refusal={null}
				onEdit={vi.fn()}
			/>
		</TestQueryProvider>
	)
}

describe("a plan's deck tile", () => {
	it("lists a chosen card's gold skills, and none for a card not on Global", () => {
		renderDeck()
		const global = screen.getByRole("button", { name: "Card 1: Kitasan Black (Title). Gold skill: Professor of Curvature" })
		expect(within(global).getByText("Professor of Curvature")).toBeInTheDocument()
		// Only the gold: the white hint stays off the tile.
		expect(within(global).queryByText("Corner Adept")).not.toBeInTheDocument()

		const jp = screen.getByRole("button", { name: "Card 2: Super Creek (Title)" })
		expect(within(jp).queryByText("Gold skill:")).not.toBeInTheDocument()
		expect(jp.querySelector(".g-golds")).toBeNull()
	})
})
