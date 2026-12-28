import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { ALL_A, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import { resetVeteranFiltersForTests } from "../hooks/useVeteranFilters"
import { resetVeteranBatchForTests } from "../services/veteranBatch"
import { resetLineageSparksForTests } from "../services/lineageSparksStore"
import { TrialsGuestContext } from "../components/team-trials/trialsGuest"
import { PlanKit } from "../components/team-trials/PlannedRunnerColumn"
import type { TrialsPlannedRunner } from "../types/teamTrials"

/**
 * Team Trials' parent window, spark window and a plan's Parents block, held to
 * the exact markup they had before their insides were shared with My team
 * (notes/pvp-parents-plan.md, PR 3). teamTrials.css hangs on these classes, so
 * a changed class is a changed look. A change made on purpose: `npx vitest run
 * -u` on this file, then look at the page.
 */

const session = vi.hoisted(() => ({ signedIn: true }))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ isLoggedIn: session.signedIn, status: session.signedIn ? "ready" : "anonymous", account: session.signedIn ? { display_name: "", avatar_url: null } : null }),
}))
vi.mock("../services/CalculatorContext", () => ({ useCalculatorDataSafe: () => null, useCalculatorData: () => ({ umaBannerData: [] }) }))

const UMAS = [
	makeUma(1, { name: "Oguri Cap", game_id: 100101, title: "Starlight Beat" }),
	makeUma(2, { name: "Gold Ship", apt: { ...ALL_A, mile: 4 }, game_id: 100701 }),
	makeUma(3, { name: "Smart Falcon", game_id: 104601 }),
	makeUma(4, { name: "Agnes Tachyon", game_id: 103201 }),
]
const VETERANS = [
	makeVeteran(11, 1, { has_game_data: true, label: "Speed parent", memo: "Mile", is_locked: true, favorite_icon: 3 }),
	makeVeteran(12, 3, { has_game_data: true, source: "lookup" }),
	makeVeteran(13, 4, { is_locked: true, is_borrowed: true }),
]
const SPARKS = (
	[[1, "stat", "Speed"], [32, "aptitude", "Mile"], [104601, "unique", "Victory Cheer!"], [20036, "skill", "Straightaway Adept"], [10001, "race", "February S."]] as const
).flatMap(([family, kind, name]) => [1, 2, 3].map((stars) => ({ id: family * 100 + stars, kind, stars, name })))
const AFFINITY = {
	relations: [{ type: 1, point: 8, members: [1001, 1002, 1003, 1004] }],
	ranks: [{ rank: 1, min: 0, max: 50 }, { rank: 2, min: 51, max: 150 }, { rank: 3, min: 151, max: 9999 }],
	saddles: [{ id: 10, group: 37, type: 3, grade: 100 }],
}
const factors = (...ids: number[]) => ids.map((factor_id) => ({ factor_id }))
const GAME: Record<number, Record<string, unknown>> = {
	11: {
		factor_info_array: factors(103, 3203, 2003601, 1000101, 1000102),
		win_saddle_id_array: [10],
		succession_chara_array: [
			{ position_id: 10, card_id: 104601, factor_info_array: factors(102, 3201) },
			{ position_id: 20, card_id: 103201, factor_info_array: factors(101) },
		],
	},
	12: { factor_info_array: factors(101, 10460102), succession_chara_array: [] },
}
const NAMES = Object.fromEntries(SPARKS.map(({ id, ...spark }) => [String(id), spark]))
const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))

beforeEach(() => {
	session.signedIn = true
	vi.stubGlobal("fetch", (url: string) => {
		const { pathname: path, searchParams } = new URL(url, "http://test")
		if (path.endsWith("/team-trials/sparks")) return json({ sparks: SPARKS })
		if (path.endsWith("/team-trials/affinity")) return json(AFFINITY)
		if (path.endsWith("/trained-umas/sparks")) return json({ sparks: NAMES, veterans: Object.fromEntries(VETERANS.map(({ id }) => [id, [[2003601], [2003602], []]])) })
		const ids = path.endsWith("/details") ? (searchParams.get("ids") ?? "").split(",").map(Number) : [Number(path.split("/").pop())]
		const records = ids.map((id) => ({ ...VETERANS.find((each) => each.id === id), game_data: GAME[id], sparks: NAMES }))
		return json(path.endsWith("/details") ? records : records[0])
	})
})
afterEach(() => {
	vi.unstubAllGlobals()
	localStorage.clear()
	resetLineageSparksForTests()
	resetVeteranBatchForTests()
	resetVeteranFiltersForTests()
})

const book = {
	umasById: new Map(UMAS.map((uma) => [uma.id, uma])),
	veteransById: new Map(VETERANS.map((veteran) => [veteran.id, veteran])),
}

/** Gold Ship's plan, its Parents block drawn as a column draws it. */
function show(parents: TrialsPlannedRunner["parents"], guest = false) {
	session.signedIn = !guest
	render(
		<TestQueryProvider>
			<TrialsGuestContext.Provider value={guest}>
				<MemoryRouter>
					<PlanKit
						book={guest ? { ...book, veteransById: new Map() } : book}
						runner={UMAS[1]}
						plan={{ uma: 2, style: "late", cards: [], parents }}
						cards={{ list: [], byId: new Map() }}
						skillsById={new Map()}
						refusal="The two parents can't be the same uma."
						onEdit={vi.fn()}
					/>
				</MemoryRouter>
			</TrialsGuestContext.Provider>
		</TestQueryProvider>
	)
	return document.querySelector(".g-lane__kin") as HTMLElement
}

/** One tag a line, so a difference reads as one. React's own ids count every useId on the page, so they are left out. */
const markup = (element: Element) => element.outerHTML.replace(/></g, ">\n<").replace(/_r_\w+?_/g, "_id_")

const LINKED = { position: 1 as const, uma: 1, trained_uma: 11 }
const TYPED = { position: 2 as const, uma: 3, trained_uma: null, sparks: [103, 3202, 10460102, 2003601, 1000101] }

describe("Team Trials' parents, as they were", () => {
	it("draws a plan's Parents block", async () => {
		const kin = show([LINKED, TYPED])
		await waitFor(() => expect(kin).toHaveTextContent("Affinity"))
		await waitFor(() => expect(kin).toHaveTextContent("+ 2 white sparks"))
		expect(markup(kin)).toMatchSnapshot()
	})

	it("draws the parent window over the player's veterans, and over any uma", async () => {
		const kin = show([LINKED, TYPED])
		fireEvent.click(await within(kin).findByRole("button", { name: "Parent 1: Oguri Cap" }))
		const window = screen.getByRole("dialog")
		await waitFor(() => expect(window).toHaveTextContent("Affinity"))
		await waitFor(() => expect(window).toHaveTextContent("white sparks"))
		// The last tile's own record is in too: its figure is a floor.
		await waitFor(() => expect(within(window).getByRole("button", { name: /Agnes Tachyon/ })).toHaveTextContent("24+"))
		expect(markup(window.closest(".tt-game")!)).toMatchSnapshot("my veterans")
		fireEvent.click(within(window).getByRole("tab", { name: "Any uma" }))
		expect(markup(window.closest(".tt-game")!)).toMatchSnapshot("any uma")
	})

	it("finds a white spark by name and names it on the tiles, hers and her parents'", async () => {
		const kin = show([LINKED, TYPED])
		fireEvent.click(await within(kin).findByRole("button", { name: "Parent 1: Oguri Cap" }))
		const window = within(screen.getByRole("dialog"))
		fireEvent.click(window.getByRole("button", { name: "Filters" }))
		const search = await window.findByRole("searchbox", { name: "Search your veterans' sparks" })
		fireEvent.change(search, { target: { value: "straight" } })
		fireEvent.click(window.getByRole("button", { name: "Straightaway Adept" }))
		expect(search).toHaveValue("")
		expect(window.getByRole("combobox", { name: "Straightaway Adept spark, whose" })).toHaveValue("all")
		const tile = window.getAllByRole("button", { name: /Her parents/ })[0]
		expect(tile).toHaveTextContent("Her parentsStraightaway Adept")
	})

	it("draws the parent window for a guest, with no veterans to offer", async () => {
		const kin = show([TYPED], true)
		fireEvent.click(within(kin).getByRole("button", { name: "Add parent 1" }))
		const window = screen.getByRole("dialog")
		await waitFor(() => expect(window).toHaveTextContent("+"))
		expect(markup(window.closest(".tt-game")!)).toMatchSnapshot()
	})

	it("draws the spark window", async () => {
		const kin = show([LINKED, TYPED])
		fireEvent.click(await within(kin).findByRole("button", { name: "Sparks of parent 2" }))
		const window = screen.getByRole("dialog")
		await within(window).findByRole("button", { name: "Mile" })
		fireEvent.change(within(window).getByRole("searchbox"), { target: { value: "s" } })
		expect(markup(window.closest(".tt-game")!)).toMatchSnapshot()
	})
})
