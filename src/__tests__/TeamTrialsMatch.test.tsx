import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import fixture from "./fixtures/teamTrialsMatch.json"
import rarities from "./fixtures/teamTrialsMatchSkills.json"
import { RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import type { TrialsLineupsPayload, TrialsRaces, TrialsWeek, TrialsWeekInput } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"

/**
 * A match file on the Team Trials page, end to end: the window, its three
 * ticks, the notice with Undo, the Weekly log's row and Train next's review.
 * The file is the owner's own match of 2026-12-11 (fixtures/teamTrialsMatch.json);
 * the catalogue is made up to fit it, as in teamTrialsReview.test.ts (an
 * uma's site id is her place in the match, 1 to 15). The parser and the
 * review have their own unit tests.
 */

const OWN = fixture.race_start_params_array.flatMap((start) =>
	start.race_horse_data_array.filter((horse) => horse.team_id === 1).sort((a, b) => a.team_member_id - b.team_member_id)
)
const UMAS = OWN.map((horse, at) => makeUma(at + 1, { name: `Uma ${horse.card_id}`, game_id: horse.card_id }))
const VETERANS = OWN.map((horse, at) => makeVeteran(at + 1, at + 1, { import_key: horse.trained_chara_id }))
const SKILLS = Object.entries(rarities).map(([gameId, rarity]) => ({
	id: Number(gameId), game_id: Number(gameId), name: `Skill ${gameId}`, description: "", image: null, rarity, tier: null, group_id: null, cost: null,
}))

// A new handle each test: the device's memory of a match is per account, so every test starts with none.
const session = vi.hoisted(() => ({ username: "user_0", count: 0 }))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ isLoggedIn: true, status: "ready", account: { early_access: true, username: session.username, display_name: "", avatar_url: null } }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		catalogue: { umas: UMAS, support_cards: [], skills: SKILLS },
		umasById: new Map(UMAS.map((each) => [each.id, each])),
		cardsById: new Map(),
		skillsById: new Map(SKILLS.map((each) => [each.id, each])),
	}),
}))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({
		userStatsData: { team_trials_rank: 7 },
		teamTrialsRankData: [{ id: 7, name: "Class 6", income_amount: 0 }],
	}),
}))

const { TeamTrialsPage } = await import("../components/team-trials/TeamTrialsPage")

const fetchMock = vi.fn()
let veterans: TrainedUma[] = []
let puts: Array<{ kind: string; races: TrialsRaces }> = []
let weeks: TrialsWeek[] = []
let weekPuts: Array<{ week: string; row: TrialsWeekInput }> = []

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

beforeEach(() => {
	session.count += 1
	session.username = `user_${session.count}`
	veterans = VETERANS
	puts = []
	weeks = []
	weekPuts = []
	fetchMock.mockImplementation((url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		if (path.endsWith("/team-trials/rules")) return json(RULES)
		if (path.endsWith("/trained-umas")) return json(veterans)
		if (path.endsWith("/team-trials/lineups")) return json({ current: null, goal: null } satisfies TrialsLineupsPayload)
		if (path.endsWith("/team-trials/weeks")) return json({ this_week: "2026-12-14", weeks })
		const lineup = /\/team-trials\/lineups\/(current|goal)$/.exec(path)
		if (lineup && init?.method === "PUT") {
			const races = (JSON.parse(String(init.body)) as { races: TrialsRaces }).races
			puts.push({ kind: lineup[1], races })
			return json({ kind: lineup[1], updated_at: "2026-12-14T00:00:00Z", races })
		}
		const week = /\/team-trials\/weeks\/(\d{4}-\d{2}-\d{2})$/.exec(path)
		if (week && init?.method === "PUT") {
			const row = JSON.parse(String(init.body)) as TrialsWeekInput
			weekPuts.push({ week: week[1], row })
			return json({ ...row, week_start: week[1], updated_at: "2026-12-14T00:00:00Z" })
		}
		return json({ error: "Not found" }, 404)
	})
	vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
	vi.unstubAllGlobals()
})

function show() {
	return render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={["/app/team-trials"]}>
				<TeamTrialsPage />
			</MemoryRouter>
		</TestQueryProvider>
	)
}

const matchFile = () => new File([JSON.stringify(fixture)], "TT-20261211_013507_344.json", { type: "application/json" })

/** Open the window and hand it the file; resolves once the match is read. */
async function readMatch(): Promise<HTMLElement> {
	fireEvent.click(await screen.findByRole("button", { name: /Read a match file$/ }))
	const window = screen.getByRole("dialog", { name: "Read a match file" })
	fireEvent.change(within(window).getByLabelText("Choose a match file"), { target: { files: [matchFile()] } })
	await within(window).findByText("905,945")
	return screen.getByRole("dialog", { name: "Read a match file" })
}

const filled = (races: TrialsRaces) => Object.values(races).flat().filter(Boolean)

describe("reading a match file", () => {
	it("shows the player's side of the match and what each tick will do", async () => {
		show()
		const window = await readMatch()
		expect(within(window).getByText("TT-20261211_013507_344.json")).toBeInTheDocument()
		expect(within(window).getByText("4 of 5")).toBeInTheDocument()
		expect(within(window).getByText("+12.29%")).toBeInTheDocument()
		expect(within(window).getByText("15 of 15")).toBeInTheDocument()
		// Five races, the Dirt one lost, each with its three runners and their places.
		const dirt = within(window).getByRole("row", { name: /^Dirt/ })
		expect(dirt).toHaveTextContent("LOSE · 164,303")
		expect(dirt).toHaveTextContent("Uma 1006023rd · 40,778")
		for (const label of ["Set my current lineup to this team", "Add the match to the weekly log", "Use it for Train next"]) {
			expect(within(window).getByRole("checkbox", { name: new RegExp(label) })).toBeChecked()
		}
		// The match was played in the week of 7 December, which has nothing logged.
		expect(within(window).getByText("It becomes the best for the week of 2026/12/7: 905,945.")).toBeInTheDocument()
	})

	it("fills the lineup, logs the match and keeps it for Train next, then puts the lineup back on Undo", async () => {
		show()
		const window = await readMatch()
		fireEvent.click(within(window).getByRole("button", { name: "Save" }))

		// The Weekly log: the match's week, its points, races won and top runner.
		await waitFor(() => expect(weekPuts).toHaveLength(1))
		expect(weekPuts[0]).toEqual({
			week: "2026-12-07",
			row: { class_name: "Class 6", best_score: 905945, races_won: 4, matches: 1, top_uma: 10, top_score: 67740, ended: "" },
		})
		// The board: all fifteen placed, and one notice saying which match did it.
		expect(await screen.findByText(/^Lineup filled from your match of 2026\/12\/11, /)).toBeInTheDocument()
		expect(screen.getByRole("tab", { name: "Lineup" })).toHaveTextContent("15")
		await waitFor(() => expect(puts.some((put) => put.kind === "current" && filled(put.races).length === 15)).toBe(true), { timeout: 4000 })
		const saved = puts.find((put) => put.kind === "current")!
		expect(saved.races.medium[0]).toMatchObject({ uma: 1, style: "front", trained_uma: 1 })

		// Undo: the empty board the match replaced comes back, and the notice goes.
		fireEvent.click(screen.getByRole("button", { name: "Undo" }))
		expect(screen.queryByText(/^Lineup filled from your match/)).not.toBeInTheDocument()
		expect(screen.getByRole("tab", { name: "Lineup" })).toHaveTextContent("0")
	})

	it("opens Train next on the match: lowest scorer first, with what she did not take", async () => {
		show()
		const window = await readMatch()
		fireEvent.click(within(window).getByRole("button", { name: "Save" }))
		fireEvent.click(await screen.findByRole("tab", { name: "Train next" }))

		expect(screen.getByRole("button", { name: "From your last match" })).toHaveAttribute("aria-pressed", "true")
		expect(screen.getByRole("region", { name: "The match" })).toHaveTextContent("905,945")
		// Six cards to start, the lowest scorer first: the plan's worked example.
		const cards = screen.getAllByRole("region").filter((region) => region.classList.contains("g-review"))
		expect(cards).toHaveLength(6)
		expect(cards[0]).toHaveAccessibleName("Uma 100602")
		expect(cards[0]).toHaveTextContent("Dirt · finished 3rd · 11 of 17 skills fired")
		expect(within(cards[0]).getByText("2 gold skills did not fire")).toBeInTheDocument()
		expect(within(cards[0]).getByText("Left the gate 0.061 s late")).toBeInTheDocument()
		// The top scorer is the last card, so her MVP medal waits for "Show all".
		expect(screen.queryByAltText("MVP")).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Show all 15" }))
		const all = screen.getAllByRole("region").filter((region) => region.classList.contains("g-review"))
		expect(all).toHaveLength(15)
		// Exactly one MVP, on the match's top scorer (67,740, the plan's worked example's high end).
		expect(screen.getAllByAltText("MVP")).toHaveLength(1)
		expect(within(all[14]).getByAltText("MVP")).toHaveAttribute("src", "/team-trials/sprites/mvp.webp")
		expect(all[14]).toHaveTextContent("67,740")

		// "Plan a stronger one": her Goal slot becomes the same uma, stronger, and the Goal board opens on her.
		fireEvent.click(within(cards[0]).getByRole("button", { name: "Plan a stronger one" }))
		expect(await screen.findByRole("complementary", { name: /Dirt · Slot 1/ })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Goal lineup" })).toHaveAttribute("aria-pressed", "true")
		await waitFor(() => expect(puts.some((put) => put.kind === "goal")).toBe(true), { timeout: 4000 })
		const goal = puts.filter((put) => put.kind === "goal").at(-1)!
		expect(goal.races.dirt[0]).toMatchObject({ uma: 4, trained_uma: 4 })
		expect(goal.races.dirt[0]?.target_score).toBeGreaterThan(0)

		// The letters are one press away.
		fireEvent.click(screen.getByRole("tab", { name: "Train next" }))
		fireEvent.click(screen.getByRole("button", { name: "By letters" }))
		expect(screen.getByText("Gaps in Team Rank")).toBeInTheDocument()
	})

	it("does only what is ticked, and does not log one file twice", async () => {
		show()
		let window = await readMatch()
		fireEvent.click(within(window).getByRole("checkbox", { name: /Set my current lineup/ }))
		fireEvent.click(within(window).getByRole("checkbox", { name: /Use it for Train next/ }))
		fireEvent.click(within(window).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(weekPuts).toHaveLength(1))
		// The board was left alone, and Train next still has only its letters.
		expect(screen.getByRole("tab", { name: "Lineup" })).toHaveTextContent("0")
		expect(screen.queryByText(/^Lineup filled from your match/)).not.toBeInTheDocument()

		window = await readMatch()
		expect(within(window).getByText("This match is already in your weekly log.")).toBeInTheDocument()
		expect(within(window).getByRole("checkbox", { name: /Add the match to the weekly log/ })).not.toBeChecked()
	})

	it("counts a lower match without replacing the week's best", async () => {
		weeks = [{
			week_start: "2026-12-07", class_name: "Class 6", best_score: 950000, races_won: 5, matches: 2,
			top_uma: 1, top_score: 70000, ended: "stayed", updated_at: "2026-12-08T00:00:00Z",
		}]
		show()
		const window = await readMatch()
		expect(await within(window).findByText("The best for the week of 2026/12/7 stays 950,000.")).toBeInTheDocument()
		fireEvent.click(within(window).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(weekPuts).toHaveLength(1))
		expect(weekPuts[0].row).toMatchObject({ best_score: 950000, races_won: 5, matches: 3, top_uma: 1, ended: "stayed" })
	})

	it("places a runner who is not in the Collection as a plan, and says so first", async () => {
		veterans = VETERANS.slice(0, 11)
		show()
		const window = await readMatch()
		expect(within(window).getByText("11 of 15")).toBeInTheDocument()
		expect(within(window).getByText(/^4 of these runners are not in your Collection\. They are placed as plans/)).toBeInTheDocument()
		expect(within(window).getAllByText(/not in your Collection$/)).toHaveLength(4)
	})

	it("refuses another player's match, and a file that is not one", async () => {
		veterans = [makeVeteran(900, 1, { import_key: 900 })]
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Read a match file$/ }))
		const window = screen.getByRole("dialog", { name: "Read a match file" })
		const input = within(window).getByLabelText("Choose a match file")
		fireEvent.change(input, { target: { files: [matchFile()] } })
		expect(await within(window).findByRole("alert")).toHaveTextContent("None of this match's runners are in your Collection.")
		fireEvent.change(input, { target: { files: [new File(["{}"], "card_data.json")] } })
		await waitFor(() => expect(within(window).getByRole("alert")).toHaveTextContent("That isn't a Team Trials match file."))
		fireEvent.change(input, { target: { files: [new File(["nope"], "notes.json")] } })
		await waitFor(() => expect(within(window).getByRole("alert")).toHaveTextContent("notes.json isn't JSON."))
		expect(puts).toHaveLength(0)
	})
})
