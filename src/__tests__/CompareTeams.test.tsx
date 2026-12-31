/**
 * "Compare teams" on My team (notes/compare-teams-plan.md): when its button is
 * there, which teams it sets side by side, and what the window lists. What
 * counts as a difference is teamDifferences.test.ts's.
 */

import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TeamBuilder } from "../components/pvp/TeamBuilder"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { PvpTeamsContext, type PvpTeamsContextType } from "../services/PvpTeamsContext"
import type { PvpGuideState } from "../hooks/usePvpGuide"
import type { RaceEvent } from "../types"
import type { CatalogueSkillLink, CatalogueSupportCard, CatalogueUma, PvpTeam, PvpTeamMember } from "../types/pvpTeam"

const EVENT = {
	id: 10, event_type: "champions_meeting", cm_number: 10, name: "Aquarius Cup", start_date: "2020-01-01T00:00:00Z",
	end_date: "2099-01-01T00:00:00Z", is_predicted: false, surface_type: "Turf", distance: "Mile", length: "",
} as unknown as RaceEvent

const apt = { turf: 8, dirt: 1, short: 3, mile: 7, medium: 6, long: 4, front: 5, pace: 7, late: 7, end: 3 }
const uma = (id: number, name: string): CatalogueUma => ({
	id, name, image: null, portrait: null, rarity: 3, running_style: 3, character_id: id, is_variant: false, apt, skills: [],
})
const UMAS = [uma(1, "Oguri Cap"), uma(3, "Maruzensky")]
const card = (id: number, name: string, skills: number[]): CatalogueSupportCard => ({
	id, name, image: null, card_type: "speed", rarity: 3, title: "", skills: skills.map((skill): CatalogueSkillLink => ({ skill, source: "hint" })),
})
const CARDS = [card(302, "Agnes Tachyon", [103]), card(304, "Kitasan Black", []), card(308, "Mr. C.B.", [101])]
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		catalogue: { umas: UMAS, support_cards: CARDS, skills: [] },
		umasById: new Map(UMAS.map((each) => [each.id, each])),
		cardsById: new Map(CARDS.map((each) => [each.id, each])),
		skillsById: new Map(),
	}),
}))
vi.mock("../hooks/useCardReleases", () => ({ useCardReleases: () => () => ({ kind: "available" }) }))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorDataSafe: () => null,
	useCalculatorData: () => ({ championsMeetingData: [EVENT], leagueOfHeroesData: [], umaBannerData: [], supportBannerData: [] }),
}))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ account: null, isLoggedIn: false }),
}))

const pick = (id: number, name: string, tier: number) => ({
	style: "late", category: "speed", tier, order: 0, note: "",
	skill: { id, name, description: "", image: null, rarity: 1, unique_of: null, version: "", tier: 1, is_evolved: false, versions: [] },
})
const GUIDE = {
	uma_recommendations: [], style_notes: [], skill_mentions: {}, team_comps: [], stat_configs: [], decks: [],
	skill_recommendations: [pick(101, "Daring Strike", 0), pick(103, "Unstoppable", 1)],
}
const guideState = vi.hoisted(() => ({ current: { status: "none" } as unknown }))
vi.mock("../hooks/usePvpGuide", () => ({ usePvpGuide: () => guideState.current as PvpGuideState }))

const oguri = (cards: number[], more: Partial<PvpTeamMember> = {}): PvpTeamMember => ({
	position: 0, uma: 1, style: "late", cards: cards.map((support_card, at) => ({ slot: at + 1, support_card })), ...more,
})
const team = (key: string, members: PvpTeamMember[], updatedAt = 0, name = ""): PvpTeam => ({
	key, id: null, kind: "cm", event: 10, name, isFocus: false, notes: [], members, updatedAt,
})

function renderBuilder(teams: PvpTeam[]) {
	const value: PvpTeamsContextType = {
		status: "ready", mode: "guest", teams, saveState: "idle",
		ensureLoaded: vi.fn(), createTeam: vi.fn(() => "new"), editTeam: vi.fn(), renameTeam: vi.fn(), pinTeam: vi.fn(), deleteTeam: vi.fn(), setTeamPost: vi.fn(),
	}
	render(
		<MemoryRouter initialEntries={["/app/pvp?event=cm-10&view=team"]}>
			<TestQueryProvider>
				<PvpTeamsContext.Provider value={value}>
					<TeamBuilder event={EVENT} />
				</PvpTeamsContext.Provider>
			</TestQueryProvider>
		</MemoryRouter>
	)
}
const select = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Your teams for this event" })).getByRole("button", { name }))
const open = () => {
	fireEvent.click(screen.getByRole("button", { name: "Compare teams" }))
	return within(screen.getByRole("dialog", { name: "Compare Teams" }))
}

beforeEach(() => {
	localStorage.clear()
	guideState.current = { status: "ready", guide: GUIDE }
	vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("[]", { status: 200 }))))
})
afterEach(() => vi.unstubAllGlobals())

describe("Compare teams", () => {
	it("has no button until two of the event's teams have an uma", () => {
		renderBuilder([team("t1", [oguri([304])], 2), team("t2", [])])
		expect(screen.getByRole("button", { name: "Duplicate team" })).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Compare teams" })).toBeNull()
	})

	it("lists the swapped card and the skills it changed, the selected team on the left", () => {
		renderBuilder([team("t1", [oguri([304, 308])], 2), team("t2", [oguri([304, 302])], 1, "Tachyon")])
		const dialog = open()
		expect(dialog.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["Team 1", "Tachyon", "Recommended Skills"])
		// One team to compare with: no menu.
		expect(dialog.queryByRole("combobox")).toBeNull()
		expect(dialog.queryByText("Kitasan Black")).toBeNull()
		expect(dialog.getByText("Mr. C.B.")).toBeInTheDocument()
		expect(dialog.getByText("Agnes Tachyon")).toBeInTheDocument()
		expect(within(dialog.getByRole("list", { name: "Team 1" })).getByRole("listitem")).toHaveTextContent("Daring StrikeMr. C.B. (hint)T0")
		expect(within(dialog.getByRole("list", { name: "Tachyon" })).getByRole("listitem")).toHaveTextContent("UnstoppableAgnes Tachyon (hint)T1")
		expect(dialog.getAllByLabelText("Aptitudes for this race")[0]).toHaveTextContent("Turf S")
	})

	it("offers the other teams with an uma, starting on the one edited last", () => {
		renderBuilder([team("t1", [oguri([304])], 9), team("t2", [oguri([302])], 1), team("t3", [], 8), team("t4", [oguri([308])], 5)])
		const dialog = open()
		const menu = dialog.getByRole("combobox", { name: "Compare with" })
		expect(within(menu).getAllByRole("option").map((option) => option.textContent)).toEqual(["Team 2", "Team 4"])
		expect(menu).toHaveValue("t4")
		expect(dialog.getByText("Mr. C.B.")).toBeInTheDocument()
		fireEvent.change(menu, { target: { value: "t2" } })
		expect(dialog.queryByText("Mr. C.B.")).toBeNull()
		expect(dialog.getByText("Agnes Tachyon")).toBeInTheDocument()
	})

	it("puts whichever team is selected on the left", () => {
		renderBuilder([team("t1", [oguri([304])], 9), team("t2", [oguri([302])], 1)])
		select("Team 2")
		expect(open().getAllByRole("heading", { level: 3 })[0]).toHaveTextContent("Team 2")
	})

	it("says No differences of a duplicate, and nothing else", () => {
		renderBuilder([team("t1", [oguri([304, 308])], 2), team("t2", [oguri([304, 308])], 1)])
		const dialog = open()
		expect(dialog.getByText("No differences")).toBeInTheDocument()
		expect(dialog.queryByText("Oguri Cap")).toBeNull()
		expect(dialog.queryByRole("list")).toBeNull()
	})

	it("says so of two teams that differ only in an uma's parents, once", () => {
		const parents = (uma: number) => ({ parents: [{ position: 1 as const, uma, trained_uma: null }] })
		const second = { position: 1, uma: 3, style: "front" as const, cards: [{ slot: 1, support_card: 302 }] }
		renderBuilder([team("t1", [oguri([304], parents(3)), second], 2), team("t2", [oguri([304]), second], 1)])
		const dialog = open()
		expect(dialog.queryByText("No differences")).toBeNull()
		expect(within(dialog.getByText("Different parents").closest("li")!).getAllByText("Oguri Cap")).toHaveLength(2)
	})

	it("says nothing of two empty decks, a debuffer's say", () => {
		renderBuilder([team("t1", [oguri([])], 2), team("t2", [oguri([], { is_debuffer: true })], 1)])
		const dialog = open()
		expect(dialog.getAllByText("Oguri Cap")).toHaveLength(2)
		expect(dialog.getByRole("img", { name: "Debuffer" })).toBeInTheDocument()
		expect(dialog.queryByText("Same deck")).toBeNull()
		expect(dialog.getAllByRole("list")).toHaveLength(1)
	})

	it("says Same deck once when only her style changed, and lists no skills without a guide", () => {
		guideState.current = { status: "none" }
		renderBuilder([team("t1", [oguri([308])], 2), team("t2", [oguri([308], { style: "pace" }), { position: 1, uma: 3, style: "front", cards: [{ slot: 1, support_card: 302 }] }], 1)])
		const dialog = open()
		expect(dialog.getAllByText("Same deck")).toHaveLength(1)
		expect(dialog.getByText("Late", { selector: ".pvp-style" })).toBeInTheDocument()
		expect(dialog.getByText("Pace", { selector: ".pvp-style" })).toBeInTheDocument()
		// The spot the first team hasn't filled, beside the second's uma and her card.
		expect(dialog.getByText("–")).toBeInTheDocument()
		expect(dialog.getByText("Maruzensky")).toBeInTheDocument()
		expect(dialog.queryByText("Recommended Skills")).toBeNull()
	})
})
