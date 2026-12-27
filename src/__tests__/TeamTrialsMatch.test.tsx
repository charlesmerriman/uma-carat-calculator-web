import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import fixture from "./fixtures/teamTrialsMatch.json"
import rarities from "./fixtures/teamTrialsMatchSkills.json"
import { RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import { trialsMatchMemory } from "../services/trialsMatchStore"
import { resetPinsForTests } from "../services/trialsPinStore"
import { resetTrialsWindowForTests } from "../services/trialsWindowStore"
import type { StoredMatch, TrialsLineupsPayload, TrialsMatchPost, TrialsRaceKey, TrialsRaces, TrialsSkillTally, TrialsWeek, TrialsWeekInput } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import { weekStart } from "../utils/teamTrialsWeeks"

/**
 * A match file on the Team Trials page, end to end: the window, its three
 * ticks, the notice with Undo, the stored match and the Weekly log's row it
 * changed, Train next's review, several files at once, the board's
 * "Match averages", and the choice of recent matches only.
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
/** The outfit a runner of the match ran in, by her number. */
const cardOf = (importKey: number) => OWN.find((horse) => horse.trained_chara_id === importKey)?.card_id ?? 1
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
/** The game account they came from; the match file's own side says 1. */
let known = 1
let puts: Array<{ kind: string; races: TrialsRaces }> = []
let weeks: TrialsWeek[] = []
let weekPuts: Array<{ week: string; row: TrialsWeekInput }> = []
let lineups: TrialsLineupsPayload = { current: null, goal: null }
/** The account's stored matches, newest first, and every POST's matches. */
let stored: StoredMatch[] = []
let posts: TrialsMatchPost[][] = []
/** GET /team-trials/matches/skills: how often each veteran's skills fired. */
let tally: TrialsSkillTally = { runners: [] }
/** The same, for a read that names a start (`?since=`), by that start. */
let talliesSince: Record<string, TrialsSkillTally> = {}

/**
 * POST /team-trials/matches as the API answers it: a match not seen before
 * is stored and, unless sent as counted, counted into its week (matches + 1,
 * the best raised if beaten); the answer carries the weeks it changed.
 */
function storeMatches(sent: TrialsMatchPost[]) {
	posts.push(sent)
	const changed = new Map<string, TrialsWeek>()
	const answer = sent.map((match) => {
		const seen = stored.find((each) => each.played_at === match.played_at)
		const week_start = weekStart(new Date(match.played_at))
		const row: StoredMatch = {
			id: seen?.id ?? stored.length + 1, played_at: match.played_at, week_start, score: match.score, victory: match.victory,
			races_won: match.races_won, won_races: match.won_races, support: match.support, class_name: match.class_name,
			runners: match.runners.map((runner) => ({ ...runner, style: runner.style ?? "", uma: null, trained_uma: null })),
		}
		stored = [row, ...stored.filter((each) => each !== seen)].sort((a, b) => b.played_at.localeCompare(a.played_at))
		if (!seen && !match.counted) {
			const before = weeks.find((week) => week.week_start === week_start)
			const after: TrialsWeek = before
				? { ...before, matches: before.matches + 1, ...(match.score > before.best_score ? { best_score: match.score, races_won: match.races_won } : {}) }
				: { week_start, class_name: match.class_name, best_score: match.score, races_won: match.races_won, matches: 1, top_uma: null, top_score: null, ended: "", updated_at: "" }
			weeks = [after, ...weeks.filter((week) => week !== before)]
			changed.set(week_start, after)
		}
		return { id: row.id, played_at: match.played_at, new: !seen }
	})
	return { matches: answer, weeks: [...changed.values()] }
}

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

beforeEach(() => {
	session.count += 1
	session.username = `user_${session.count}`
	veterans = VETERANS
	known = 1
	puts = []
	weeks = []
	weekPuts = []
	lineups = { current: null, goal: null }
	stored = []
	posts = []
	tally = { runners: [] }
	talliesSince = {}
	fetchMock.mockImplementation((url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		if (path.endsWith("/team-trials/rules")) return json(RULES)
		if (path.endsWith("/trained-umas")) return json(veterans)
		if (/\/trained-umas\/\d+$/.test(path)) return json({ id: 0, game_data: { viewer_id: known } })
		if (path.endsWith("/team-trials/lineups")) return json(lineups)
		if (path.endsWith("/team-trials/matches/skills")) {
			const since = new URL(url, "http://test").searchParams.get("since")
			return json(since === null ? tally : (talliesSince[since] ?? { runners: [] }))
		}
		if (path.endsWith("/team-trials/matches") && init?.method === "POST") {
			return json(storeMatches((JSON.parse(String(init.body)) as { matches: TrialsMatchPost[] }).matches))
		}
		if (path.endsWith("/team-trials/matches")) return json({ matches: stored })
		const removed = /\/team-trials\/matches\/(\d+)$/.exec(path)
		if (removed && init?.method === "DELETE") {
			stored = stored.filter((match) => match.id !== Number(removed[1]))
			return Promise.resolve(new Response(null, { status: 204 }))
		}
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
	// Pins and the choice of matches live on the device: one test's must not show on the next test's page.
	resetPinsForTests()
	resetTrialsWindowForTests()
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

const matchFile = (name = "TT-20261211_013507_344.json") => new File([JSON.stringify(fixture)], name, { type: "application/json" })
/** When the fixture's match was played, as the page stores it (the name's stamp is on the player's own clock). */
const PLAYED_AT = new Date(2026, 11, 11, 1, 35, 7).toISOString()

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

		// The match is stored on the account, which counts it into its week: one POST, never a week PUT.
		await waitFor(() => expect(posts).toHaveLength(1))
		expect(posts[0]).toHaveLength(1)
		expect(posts[0][0]).toMatchObject({ played_at: PLAYED_AT, score: 905945, races_won: 4, class_name: "Class 6", counted: false })
		expect(posts[0][0].runners).toHaveLength(15)
		expect(weekPuts).toHaveLength(0)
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

		// The Weekly log shows the week the API's answer changed, and the stored match under it.
		fireEvent.click(screen.getByRole("tab", { name: "Weekly log" }))
		const row = await screen.findByRole("row", { name: /^2026\/12\/7/ })
		expect(row).toHaveTextContent("905,945")
		fireEvent.click(await within(row).findByRole("button", { name: "Matches in the week of 2026/12/7" }))
		// The match is a row of its own, each figure under its column's header.
		const match = screen.getByRole("row", { name: /^2026\/12\/11/ })
		const headers = screen.getAllByRole("columnheader").map((header) => header.textContent)
		const under = (header: string) => match.children[headers.indexOf(header)]
		expect(match.children).toHaveLength(headers.length)
		expect(under("Week of")).toHaveTextContent(/^2026\/12\/11, /)
		expect(under("Best match")).toHaveTextContent("905,945")
		expect(under("Races won")).toHaveTextContent("4 of 5")
		expect(under("Week ended")).toBeEmptyDOMElement()
		// The same cells hide on a narrow screen as the week's own row.
		const wide = (row: HTMLElement) => [...row.children].map((cell) => cell.classList.contains("wide"))
		expect(wide(match)).toEqual(wide(row))
		// Removing it takes the match away and leaves the week's row.
		fireEvent.click(within(match.children[headers.length - 1] as HTMLElement).getByRole("button", { name: /^Remove the match of 2026\/12\/11/ }))
		await waitFor(() => expect(stored).toHaveLength(0))
		expect(screen.getByRole("row", { name: /^2026\/12\/7/ })).toHaveTextContent("905,945")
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
		// "Show all" closes again.
		fireEvent.click(screen.getByRole("button", { name: "Show all 15" }))
		fireEvent.click(screen.getByRole("button", { name: "Show fewer" }))
		// The top scorer is the last card, so her MVP medal waits for "Show all".
		expect(screen.queryByAltText("MVP")).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Show all 15" }))
		const all = screen.getAllByRole("region").filter((region) => region.classList.contains("g-review"))
		expect(all).toHaveLength(15)
		// Exactly one MVP, on the match's top scorer (67,740, the plan's worked example's high end).
		expect(screen.getAllByAltText("MVP")).toHaveLength(1)
		expect(within(all[14]).getByAltText("MVP")).toHaveAttribute("src", "/team-trials/sprites/mvp.webp")
		expect(all[14]).toHaveTextContent("67,740")

		// "Plan a stronger one": her Goal slot becomes the same uma, stronger, and her race's page opens on the Goal.
		fireEvent.click(within(cards[0]).getByRole("button", { name: "Plan a stronger one" }))
		expect(await screen.findByRole("region", { name: /Dirt · Slot 1/ })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Goal lineup" })).toHaveAttribute("aria-pressed", "true")
		await waitFor(() => expect(puts.some((put) => put.kind === "goal")).toBe(true), { timeout: 4000 })
		const goal = puts.filter((put) => put.kind === "goal").at(-1)!
		expect(goal.races.dirt[0]).toMatchObject({ uma: 4, trained_uma: 4 })
		expect(goal.races.dirt[0]?.target_score).toBeGreaterThan(0)

		// The lineup's weakest slots are one press away.
		fireEvent.click(screen.getByRole("tab", { name: "Train next" }))
		fireEvent.click(screen.getByRole("button", { name: "From your lineup" }))
		expect(screen.getByRole("heading", { name: "Weakest slots" })).toBeInTheDocument()
	})

	it("leads each card with her match average once two or more matches are stored", async () => {
		const page = show()
		fireEvent.click(within(await readMatch()).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(stored).toHaveLength(1))
		// An older match where this match's lowest scorer (40,778 on Dirt) scored 70,000; everyone else as in this one.
		const lowest = stored[0].runners.find((runner) => runner.score === 40778)!
		stored = [
			...stored,
			{
				...stored[0], id: 2, played_at: new Date(Date.parse(PLAYED_AT) - 86_400_000).toISOString(),
				runners: stored[0].runners.map((runner) => (runner === lowest ? { ...runner, score: 70000 } : runner)),
			},
		]
		page.unmount()
		show()
		fireEvent.click(await screen.findByRole("tab", { name: "Train next" }))
		fireEvent.click(await screen.findByRole("button", { name: "Show all 15" }))
		const cards = screen.getAllByRole("region").filter((region) => region.classList.contains("g-review"))
		// (40,778 + 70,000) / 2 = 55,389: one bad match no longer puts her first.
		expect(cards[0]).not.toHaveAccessibleName("Uma 100602")
		const hers = cards.find((card) => card.getAttribute("aria-label") === "Uma 100602")!
		expect(hers).toHaveTextContent("Dirt · average place")
		expect(hers).toHaveTextContent(/55,389\s*2 match average/)
		// The piles and the lines under it are this match's, and say so.
		expect(hers).toHaveTextContent("Last match: 40,778 · finished 3rd · 11 of 17 skills fired")
		expect(within(hers).getByText("2 gold skills did not fire")).toBeInTheDocument()
	})

	it("does only what is ticked, and does not log one file twice", async () => {
		show()
		let window = await readMatch()
		fireEvent.click(within(window).getByRole("checkbox", { name: /Set my current lineup/ }))
		fireEvent.click(within(window).getByRole("checkbox", { name: /Use it for Train next/ }))
		fireEvent.click(within(window).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(posts).toHaveLength(1))
		// The board was left alone, and Train next still has only its lineup view.
		expect(screen.getByRole("tab", { name: "Lineup" })).toHaveTextContent("0")
		expect(screen.queryByText(/^Lineup filled from your match/)).not.toBeInTheDocument()

		// Read again: the account has it stored, so the log tick starts off.
		window = await readMatch()
		expect(await within(window).findByText("This match is already in your weekly log.")).toBeInTheDocument()
		expect(within(window).getByRole("checkbox", { name: /Add the match to the weekly log/ })).not.toBeChecked()
	})

	it("posts nothing with the log tick off", async () => {
		show()
		const window = await readMatch()
		fireEvent.click(within(window).getByRole("checkbox", { name: /Add the match to the weekly log/ }))
		fireEvent.click(within(window).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(puts.some((put) => put.kind === "current")).toBe(true), { timeout: 4000 })
		expect(posts).toHaveLength(0)
		expect(weekPuts).toHaveLength(0)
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
		await waitFor(() => expect(posts).toHaveLength(1))
		// The server counted it: three matches, the best kept.
		expect(weeks[0]).toMatchObject({ best_score: 950000, races_won: 5, matches: 3, top_uma: 1, ended: "stayed" })
		expect(weekPuts).toHaveLength(0)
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

	it("refuses a match of the player's other game account, alone and among several", async () => {
		known = 2
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Read a match file$/ }))
		const window = screen.getByRole("dialog", { name: "Read a match file" })
		const input = within(window).getByLabelText("Choose a match file")
		fireEvent.change(input, { target: { files: [matchFile()] } })
		expect(await within(window).findByRole("alert")).toHaveTextContent("That match is from a different game account than your Collection.")
		fireEvent.change(input, { target: { files: [matchFile(), matchFile("TT-20261212_200000_000.json")] } })
		expect(await within(window).findByText("Skipped 2 files: 2 from a different account.")).toBeInTheDocument()
		expect(within(window).getByRole("button", { name: "Save" })).toBeDisabled()
	})
})

describe("several match files at once", () => {
	it("lists what it read and what it skipped, then stores them all without touching the lineup", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Read a match file$/ }))
		const window = screen.getByRole("dialog", { name: "Read a match file" })
		const files = [
			matchFile(),
			matchFile("TT-20261212_200000_000.json"),
			new File(["nope"], "notes.json"),
			// A copy without umadump's stamp: no stable address, so a batch skips it.
			matchFile("copy.json"),
		]
		fireEvent.change(within(window).getByLabelText("Choose a match file"), { target: { files } })
		expect(await within(window).findByText("2 matches read")).toBeInTheDocument()
		expect(within(window).getByText("Skipped 2 files: 1 not JSON, 1 with no date in the name.")).toBeInTheDocument()
		// Newest first, each with its points and races won.
		const rows = within(window).getAllByRole("row").slice(1)
		expect(rows.map((row) => row.textContent)).toEqual([expect.stringMatching(/^2026\/12\/12, .*905,9454 of 5$/), expect.stringMatching(/^2026\/12\/11, .*905,9454 of 5$/)])

		fireEvent.click(within(window).getByRole("button", { name: "Save" }))
		// One POST, oldest first, neither counted before.
		await waitFor(() => expect(posts).toHaveLength(1))
		expect(posts[0].map((match) => [match.played_at, match.counted])).toEqual([
			[PLAYED_AT, false],
			[new Date(2026, 11, 12, 20, 0, 0).toISOString(), false],
		])
		expect(weekPuts).toHaveLength(0)
		// The newest is Train next's match; the board was left alone.
		expect(trialsMatchMemory(session.username).match?.playedAt).toBe(new Date(2026, 11, 12, 20, 0, 0).getTime())
		expect(screen.getByRole("tab", { name: "Lineup" })).toHaveTextContent("0")
		expect(puts).toHaveLength(0)

		// Read again, both show as saved.
		fireEvent.click(screen.getByRole("button", { name: /Read a match file$/ }))
		const again = screen.getByRole("dialog", { name: "Read a match file" })
		fireEvent.change(within(again).getByLabelText("Choose a match file"), { target: { files: [matchFile(), matchFile("TT-20261212_200000_000.json")] } })
		await waitFor(() => expect(within(again).getAllByText("Already saved")).toHaveLength(2))
	})
})

describe("match averages on the board", () => {
	/** A stored match with one runner (Medium unless said), the veteran whose game id is `importKey`. */
	const storedMatch = (id: number, playedAt: string, importKey: number, score: number, race: TrialsRaceKey = "medium"): StoredMatch => ({
		id, played_at: playedAt, week_start: "2026-12-07", score: 900000, victory: 0, races_won: 3, won_races: [], support: 0, class_name: "Class 6",
		runners: [{ race, position: 1, card: cardOf(importKey), uma: 1, trained_uma: 1, import_key: importKey, style: "front", place: 2, score, base: score }],
	})

	it("opens on each veteran's average and match count, and her figures on her race's page", async () => {
		const races = emptyRaces()
		races.medium = [newSlot(1, "front", 1), newSlot(2, "pace", 2), null]
		lineups = { current: { kind: "current", updated_at: "", races }, goal: null }
		stored = [
			storedMatch(2, "2026-12-10T10:00:00Z", VETERANS[0].import_key as number, 50000),
			storedMatch(1, "2026-12-09T10:00:00Z", VETERANS[0].import_key as number, 40000),
		]
		show()
		// On without a press: the stored matches cover a runner on the board.
		const toggle = await screen.findByRole("button", { name: /Match averages/ })
		await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "true"))
		const first = await screen.findByRole("button", { name: /^Medium slot 1:/ })
		await waitFor(() => expect(first).toHaveTextContent("45,000"))
		expect(first).toHaveTextContent("2 match average")
		// Her team-mate has no stored match.
		expect(screen.getByRole("button", { name: /^Medium slot 2:/ })).toHaveTextContent("No matches")

		// Her race's page lists the full figures.
		fireEvent.click(first)
		const side = await screen.findByRole("region", { name: /Medium · Slot 1/ })
		expect(within(side).getByText("2 matches")).toBeInTheDocument()
		const line = (name: string) => within(side).getByText(name).closest("li")
		expect(line("Average")).toHaveTextContent("45,000")
		expect(line("Median")).toHaveTextContent("45,000")
		expect(line("Best")).toHaveTextContent("50,000")
		expect(line("Lowest")).toHaveTextContent("40,000")
		expect(line("Average place")).toHaveTextContent("2")
		expect(line("Your top scorer")).toHaveTextContent("2 of 2")
		// Two matches is under the percentiles' floor: a dash, no sentence.
		expect(line("75th percentile")).toHaveTextContent("–")
		expect(line("25th percentile")).toHaveTextContent("–")

		// Back on the board, the switch is as it was; off, her usual figure is back.
		fireEvent.click(screen.getByRole("button", { name: "Board" }))
		const again = await screen.findByRole("button", { name: /Match averages/ })
		expect(again).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(again)
		expect(screen.getByRole("button", { name: /^Medium slot 1:/ })).not.toHaveTextContent("2 match average")

		// Turned off, it stays off across a race page and back, though the matches are there.
		fireEvent.click(screen.getByRole("button", { name: /^Medium slot 1:/ }))
		await screen.findByRole("region", { name: /Medium · Slot 1/ })
		fireEvent.click(screen.getByRole("button", { name: "Board" }))
		expect(await screen.findByRole("button", { name: /Match averages/ })).toHaveAttribute("aria-pressed", "false")
		expect(screen.getByRole("button", { name: /^Medium slot 1:/ })).not.toHaveTextContent("2 match average")
	})

	it("opens on the usual figures when no stored match has a runner on the board", async () => {
		const races = emptyRaces()
		races.medium = [newSlot(1, "front", 1), null, null]
		lineups = { current: { kind: "current", updated_at: "", races }, goal: null }
		// A match of a veteran who is not on the board: the averages would all read "No matches".
		stored = [storedMatch(1, "2026-12-09T10:00:00Z", VETERANS[5].import_key as number, 40000)]
		show()
		const toggle = await screen.findByRole("button", { name: /Match averages/ })
		// Wait for the stored list to be read, then check the switch never came on.
		await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/team-trials/matches"))).toBe(true))
		await new Promise((resolve) => setTimeout(resolve, 50))
		expect(toggle).toHaveAttribute("aria-pressed", "false")
		expect(screen.getByRole("button", { name: /^Medium slot 1:/ })).not.toHaveTextContent("No matches")

		// Pressed, the averages show what there is.
		fireEvent.click(toggle)
		expect(toggle).toHaveAttribute("aria-pressed", "true")
		await waitFor(() => expect(screen.getByRole("button", { name: /^Medium slot 1:/ })).toHaveTextContent("No matches"))
	})

	it("lists how often each of her skills fired on her race's page, most often first", async () => {
		const races = emptyRaces()
		races.medium = [newSlot(1, "front", 1), null, null]
		lineups = { current: { kind: "current", updated_at: "", races }, goal: null }
		const key = VETERANS[0].import_key as number
		stored = [storedMatch(1, "2026-12-09T10:00:00Z", key, 40000)]
		const [first, second] = SKILLS
		// The third is a skill the catalogue does not know: it cannot be named, so it is left out.
		tally = { runners: [{ import_key: key, card: cardOf(key), race: "medium", skills: [[first.game_id, 1, 2], [second.game_id, 2, 2], [99999999, 1, 1]] }] }
		show()
		fireEvent.click(await screen.findByRole("button", { name: /^Medium slot 1:/ }))
		const side = await screen.findByRole("region", { name: /Medium · Slot 1/ })
		const heading = await within(side).findByText("Skills fired")
		const rows = within(heading.nextElementSibling as HTMLElement).getAllByRole("listitem")
		expect(rows.map((row) => row.textContent)).toEqual([`${second.name}2 of 2`, `${first.name}1 of 2`])
	})

	/** Her Skills fired list on the Medium page, for `skills` fired `counts` times of 8. */
	async function firedList(counts: number[], skills = SKILLS) {
		const races = emptyRaces()
		races.medium = [newSlot(1, "front", 1), null, null]
		lineups = { current: { kind: "current", updated_at: "", races }, goal: null }
		const key = VETERANS[0].import_key as number
		stored = [storedMatch(1, "2026-12-09T10:00:00Z", key, 40000)]
		tally = { runners: [{ import_key: key, card: cardOf(key), race: "medium", skills: skills.slice(0, counts.length).map((skill, at) => [skill.game_id, counts[at], 8] as [number, number, number]) }] }
		show()
		fireEvent.click(await screen.findByRole("button", { name: /^Medium slot 1:/ }))
		const side = await screen.findByRole("region", { name: /Medium · Slot 1/ })
		return (await within(side).findByText("Skills fired")).nextElementSibling as HTMLElement
	}

	it("shows her five most fired skills and every red one, and folds only the rest", async () => {
		// Two past the top five fire in half her matches or more (5 and 4 of 8); 1 of 8 is red.
		const list = await firedList([8, 7, 6, 6, 5, 5, 4, 1])
		expect(within(list).getAllByRole("listitem").map((row) => (row.querySelector("em") ?? row).textContent)).toEqual(["8 of 8", "7 of 8", "6 of 8", "6 of 8", "5 of 8", "+2", "1 of 8"])
		expect(within(list).getByText("1 of 8").closest("li")).toHaveAttribute("data-fire", "low")
		fireEvent.click(within(list).getByRole("button", { name: "+2 more skills" }))
		expect(within(list).getAllByText(/ of 8$/)).toHaveLength(8)
		expect(within(list).queryByRole("button")).not.toBeInTheDocument()
	})

	it("never folds a red line: with only red ones past the top five there is no fold", async () => {
		// The owner, 2026-12-20. Fired 8 down to 1 of 8: 3, 2 and 1 are under half.
		const list = await firedList([8, 7, 6, 5, 4, 3, 2, 1])
		expect(within(list).getAllByText(/ of 8$/)).toHaveLength(8)
		expect(within(list).queryByRole("button")).not.toBeInTheDocument()
	})

	it("keeps her unique on the first line when it never fired, with the fold below", async () => {
		const unique = SKILLS.find((skill) => skill.rarity === 5)!
		const whites = SKILLS.filter((skill) => skill.rarity === 1)
		const list = await firedList([8, 7, 6, 6, 5, 5, 0], [...whites.slice(0, 6), unique])
		const rows = within(list).getAllByRole("listitem")
		expect(rows[0]).toHaveTextContent(`${unique.name}0 of 8`)
		expect(rows[0]).toHaveAttribute("data-fire", "low")
		expect(rows.slice(1).map((row) => (row.querySelector("em") ?? row).textContent)).toEqual(["8 of 8", "7 of 8", "6 of 8", "6 of 8", "+2"])
	})

	describe("Train next, from your lineup", () => {
		/** Medium's first place held by the first veteran, over `count` stored matches at 40,000; her skills as `counts` of 8. */
		async function trainNext(count: number, counts: number[]) {
			const races = emptyRaces()
			races.medium = [newSlot(1, "front", 1), null, null]
			lineups = { current: { kind: "current", updated_at: "", races }, goal: null }
			const key = VETERANS[0].import_key as number
			stored = Array.from({ length: count }, (_, at) => storedMatch(at + 1, `2026-12-0${at + 1}T10:00:00Z`, key, 40000))
			tally = { runners: [{ import_key: key, card: cardOf(key), race: "medium", skills: SKILLS.slice(0, counts.length).map((skill, at) => [skill.game_id, counts[at], 8] as [number, number, number]) }] }
			show()
			const tab = await screen.findByRole("tab", { name: "Train next" })
			fireEvent.click(tab)
			return tab
		}

		it("leads with her match average and the skills that fail to fire, then the places with no averages", async () => {
			const tab = await trainNext(6, [8, 3, 1])
			const hers = await screen.findByRole("region", { name: "Medium, slot 1" })
			expect(hers).toHaveTextContent(/40,000\s*6 match average/)
			expect(hers).toHaveTextContent("Team Rank 18,000")
			const list = within(hers).getByText("Fired in under half").nextElementSibling as HTMLElement
			// 8 of 8 is left out; the least fired comes first.
			expect(within(list).getAllByRole("listitem").map((row) => row.textContent)).toEqual([`${SKILLS[2].name}1 of 8`, `${SKILLS[1].name}3 of 8`])
			// Her card, then each race's empty place.
			const cards = screen.getAllByRole("region").filter((region) => region.classList.contains("g-gap"))
			expect(cards).toHaveLength(6)
			expect(cards[0]).toBe(hers)
			expect(within(cards[1]).getByText("Empty")).toBeInTheDocument()
			expect(tab).toHaveTextContent("6 slots")
		})

		it("says nothing about skills when none fail", async () => {
			await trainNext(6, [8, 5, 4])
			const hers = await screen.findByRole("region", { name: "Medium, slot 1" })
			expect(within(hers).queryByText("Fired in under half")).not.toBeInTheDocument()
		})

		it("says so when the skills didn't load, with her averages still there", async () => {
			const answer = fetchMock.getMockImplementation()!
			let down = true
			fetchMock.mockImplementation((url: string, init?: RequestInit) =>
				down && url.endsWith("/team-trials/matches/skills") ? json({ error: "Down" }, 403) : answer(url, init)
			)
			await trainNext(6, [1])
			expect(await screen.findByText(/The skills didn't load/)).toBeInTheDocument()
			expect(screen.getByRole("region", { name: "Medium, slot 1" })).toHaveTextContent("6 match average")
			down = false
			fireEvent.click(screen.getByRole("button", { name: "Try again" }))
			expect(await screen.findByText("1 of 8")).toBeInTheDocument()
			expect(screen.queryByText(/The skills didn't load/)).not.toBeInTheDocument()
		})

		it("opens a card's full list and closes it again", async () => {
			await trainNext(6, [8])
			const hers = await screen.findByRole("region", { name: "Medium, slot 1" })
			const umas = () => within(hers).getAllByText(/^Uma /).length
			// Fourteen of the fifteen are off the team; her own name is the first "Uma".
			expect(umas()).toBe(1 + 5)
			fireEvent.click(within(hers).getByRole("button", { name: "Show all 14" }))
			expect(umas()).toBe(1 + 14)
			fireEvent.click(within(hers).getByRole("button", { name: "Show fewer" }))
			expect(umas()).toBe(1 + 5)
			expect(within(hers).getByRole("button", { name: "Show all 14" })).toBeInTheDocument()
		})
	})

	it("reads like a receipt: count then average in each slot, the column's sum in its foot, the team's in a pill", async () => {
		const races = emptyRaces()
		races.medium = [newSlot(1, "front", 1), newSlot(2, "pace", 2), newSlot(3, "late", 3)]
		races.sprint = [newSlot(4, "front", 4), null, null]
		lineups = { current: { kind: "current", updated_at: "", races }, goal: null }
		const key = (at: number) => VETERANS[at].import_key as number
		// Medium: 45,000 over two matches, 30,000 over one, and one runner with none. Sprint: 20,000.
		stored = [
			storedMatch(4, "2026-12-11T10:00:00Z", key(3), 20000, "sprint"),
			storedMatch(3, "2026-12-10T12:00:00Z", key(1), 30000),
			storedMatch(2, "2026-12-10T10:00:00Z", key(0), 50000),
			storedMatch(1, "2026-12-09T10:00:00Z", key(0), 40000),
		]
		show()
		const toggle = await screen.findByRole("button", { name: /Match averages/ })
		const medium = screen.getByRole("region", { name: "Medium" })

		// On from the start, as the stored matches cover the board's runners.
		const first = screen.getByRole("button", { name: /^Medium slot 1:/ })
		await waitFor(() => expect(first).toHaveTextContent(/2 match average\s*45,000/))
		expect(toggle).toHaveAttribute("aria-pressed", "true")
		expect(screen.getByRole("button", { name: /^Medium slot 2:/ })).toHaveTextContent(/1 match average\s*30,000/)
		expect(screen.getByRole("button", { name: /^Medium slot 3:/ })).toHaveTextContent("No matches")

		// Each foot adds up its column's averages (the runner with none adds nothing) in place of the Team Rank figure,
		// which it carries along to size its box (the receipt's `data-fit`).
		const sum = within(medium).getByTitle("Medium: the averages added up")
		expect(sum).toHaveTextContent("75,000")
		const rating = sum.getAttribute("data-fit")
		expect(rating).toMatch(/\d/)
		expect(within(medium).queryByTitle("What Medium adds to Team Rank")).not.toBeInTheDocument()
		const sprint = screen.getByRole("region", { name: "Sprint" })
		expect(within(sprint).getByTitle("Sprint: the averages added up")).toHaveTextContent("20,000")

		// The pill by the Team Rank adds up the five columns. Its label is also the switch's, so skip the button.
		const pill = screen.getAllByText("Match averages").find((label) => !label.closest("button"))?.parentElement
		expect(pill).toHaveTextContent("95,000")

		// Off again: the Team Rank figure is back in the foot, and the pill is gone.
		fireEvent.click(toggle)
		expect(within(medium).getByTitle("What Medium adds to Team Rank")).toHaveTextContent(rating ?? "")
		expect(within(medium).queryByTitle("Medium: the averages added up")).not.toBeInTheDocument()
		expect(screen.getAllByText("Match averages").every((label) => label.closest("button"))).toBe(true)
	})
})

describe("recent matches only", () => {
	// The API's running week is the week of 14 December (the fetch mock above).
	const key = VETERANS[0].import_key as number
	const inWeek = (id: number, week_start: string, score: number): StoredMatch => ({
		id, played_at: `${week_start}T18:00:00Z`, week_start, score: 900000 + id, victory: 0, races_won: 3, won_races: [], support: 1229, class_name: "Class 6",
		runners: [{ race: "medium", position: 1, card: cardOf(key), uma: 1, trained_uma: 1, import_key: key, style: "front", place: 2, score, base: score }],
	})
	const [skill] = SKILLS
	const firedIn = (fired: number, of: number): TrialsSkillTally => ({ runners: [{ import_key: key, card: cardOf(key), race: "medium", skills: [[skill.game_id, fired, of]] }] })
	const choice = () => screen.getByRole("combobox", { name: "Matches" })
	const choose = (label: string) => fireEvent.change(choice(), { target: { value: within(choice()).getByRole<HTMLOptionElement>("option", { name: label }).value } })
	const slot = () => screen.findByRole("button", { name: /^Medium slot 1:/ })

	/** One Medium runner with a match six weeks back (60,000), one last week (40,000) and, unless `thisWeek` is off, one this week (20,000). */
	function setUp(thisWeek = true) {
		const races = emptyRaces()
		races.medium = [newSlot(1, "front", 1), null, null]
		lineups = { current: { kind: "current", updated_at: "", races }, goal: null }
		stored = [...(thisWeek ? [inWeek(3, "2026-12-14", 20000)] : []), inWeek(2, "2026-12-07", 40000), inWeek(1, "2026-11-02", 60000)]
		weeks = [{
			week_start: "2026-11-02", class_name: "Class 6", best_score: 900001, races_won: 3, matches: 1,
			top_uma: 1, top_score: 60000, ended: "stayed", updated_at: "2026-11-02T00:00:00Z",
		}]
	}

	it("offers the four choices and narrows the board, leaving the weekly log alone", async () => {
		setUp()
		show()
		await waitFor(async () => expect(await slot()).toHaveTextContent(/3 match average\s*40,000/))
		expect(within(choice()).getAllByRole("option").map((option) => option.textContent)).toEqual(["All matches", "Last 4 weeks", "Last 2 weeks", "This week"])
		expect(choice()).toHaveValue("all")

		choose("Last 2 weeks")
		expect(await slot()).toHaveTextContent(/2 match average\s*30,000/)
		choose("This week")
		expect(await slot()).toHaveTextContent(/1 match average\s*20,000/)

		// The log has no choice of its own, and still lists the week and its match from November.
		fireEvent.click(screen.getByRole("tab", { name: "Weekly log" }))
		expect(screen.queryByRole("combobox", { name: "Matches" })).not.toBeInTheDocument()
		const row = await screen.findByRole("row", { name: /^2026\/11\/2/ })
		fireEvent.click(await within(row).findByRole("button", { name: "Matches in the week of 2026/11/2" }))
		expect(screen.getByText("900,001", { selector: ".g-log__match b" })).toBeInTheDocument()
	})

	it("is one choice for the page, remembered on the device", async () => {
		setUp()
		const { unmount } = show()
		await slot()
		choose("Last 2 weeks")
		for (const tab of ["Score check", "Train next"]) {
			fireEvent.click(screen.getByRole("tab", { name: tab }))
			expect(choice()).toHaveValue("weeks2")
		}
		// Changed from another tab, the board follows.
		choose("Last 4 weeks")
		fireEvent.click(screen.getByRole("tab", { name: "Lineup" }))
		expect(choice()).toHaveValue("weeks4")

		unmount()
		show()
		expect(await screen.findByRole("combobox", { name: "Matches" })).toHaveValue("weeks4")
	})

	it("asks for the fire rates of the same weeks, and never shows the old ones beside the new averages", async () => {
		setUp()
		tally = firedIn(3, 3)
		talliesSince = { "2026-12-07": firedIn(1, 2) }
		const answer = fetchMock.getMockImplementation()!
		let release = () => {}
		const held = new Promise<void>((resolve) => (release = resolve))
		fetchMock.mockImplementation((url: string, init?: RequestInit) => (url.includes("since=") ? held.then(() => answer(url, init)) : answer(url, init)))
		show()
		fireEvent.click(await slot())
		const side = await screen.findByRole("region", { name: /Medium · Slot 1/ })
		expect(await within(side).findByText("3 of 3", { selector: ".g-lane__fired em" })).toBeInTheDocument()

		choose("Last 2 weeks")
		expect(within(side).getByText("2 matches")).toBeInTheDocument()
		// Her new averages are up and the new rates are on their way: no rates at all, never "3 of 3".
		expect(within(side).queryByText("Skills fired")).not.toBeInTheDocument()
		release()
		expect(await within(side).findByText("1 of 2", { selector: ".g-lane__fired em" })).toBeInTheDocument()
		expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/team-trials/matches/skills?since=2026-12-07"))).toBe(true)
	})

	it("reads a week with no matches as no matches, with the averages still on and the choice still there", async () => {
		setUp(false)
		show()
		await waitFor(async () => expect(await slot()).toHaveTextContent("2 match average"))
		choose("This week")
		expect(await slot()).toHaveTextContent("No matches")
		expect(screen.getByRole("button", { name: /Match averages/ })).toHaveAttribute("aria-pressed", "true")
		// The sums are a dash, never a score of 0.
		expect(screen.getByTitle("Medium: the averages added up")).toHaveTextContent(/^–$/)
		choose("All matches")
		expect(await slot()).toHaveTextContent("2 match average")
	})

	it("offers nothing to an account with no stored match", async () => {
		show()
		await screen.findByRole("button", { name: /Match averages/ })
		await waitFor(() => expect(screen.queryByRole("combobox", { name: "Matches" })).not.toBeInTheDocument())
	})
})

describe("a race's page: who ran it before", () => {
	/** A stored match: each runner is [game id for the veteran, race, her points], with `uma` as the server links it. */
	const storedMatch = (id: number, playedAt: string, runners: Array<[number, TrialsRaceKey, number, number | null]>): StoredMatch => ({
		id, played_at: playedAt, week_start: "2026-12-07", score: 900000, victory: 0, races_won: 3, won_races: [], support: 0, class_name: "Class 6",
		runners: runners.map(([importKey, race, score, uma], at) => ({
			race, position: at + 1, card: cardOf(importKey), uma, trained_uma: null, import_key: importKey, style: "front", place: 2, score, base: score,
		})),
	})
	const key = (at: number) => VETERANS[at].import_key as number
	/** Medium holds veterans 0 and 1. Veteran 2 ran Medium before; so did a veteran since deleted (game id 999, uma 5). */
	const setUp = () => {
		const races = emptyRaces()
		races.medium = [newSlot(1, "front", 1), newSlot(2, "pace", 2), null]
		lineups = { current: { kind: "current", updated_at: "", races }, goal: null }
		stored = [
			storedMatch(2, "2026-12-10T10:00:00Z", [[key(0), "medium", 40000, 1], [key(2), "medium", 52000, 3], [key(3), "sprint", 61000, 4]]),
			storedMatch(1, "2026-12-09T10:00:00Z", [[key(2), "medium", 48000, 3], [999, "medium", 30000, 5]]),
		]
	}
	const openMedium = async () => {
		fireEvent.click(await screen.findByRole("button", { name: /^Medium slot 1:/ }))
		return screen.findByRole("region", { name: "Ran it before" })
	}

	it("lists every veteran with figures here who is not running it now, best average first", async () => {
		setUp()
		show()
		const past = await openMedium()
		const rows = await within(past).findAllByRole("listitem")
		// Veteran 0 runs Medium now, and veteran 3's figures are Sprint's: neither is listed.
		expect(rows).toHaveLength(2)
		expect(rows[0]).toHaveTextContent(UMAS[2].name)
		expect(rows[0]).toHaveTextContent("2 matches · best 52,000")
		expect(rows[0]).toHaveTextContent("50,000")
		// A veteran no longer in the Collection keeps her figures, named from the stored match.
		expect(rows[1]).toHaveTextContent(UMAS[4].name)
		expect(rows[1]).toHaveTextContent("30,000")
	})

	it("pins one beside the runners, keeps the pin on the device, and unpins her", async () => {
		setUp()
		const { unmount } = show()
		const past = await openMedium()
		fireEvent.click(await within(past).findByRole("button", { name: `Pin ${UMAS[2].name} to compare` }))
		const column = screen.getByRole("region", { name: `${UMAS[2].name}, ran Medium before` })
		expect(within(column).getByText(/^\d+ match(es)?$/)).toBeInTheDocument()
		expect(within(column).getByText("Average").closest("li")).toHaveTextContent("50,000")
		// On a phone she is one more runner tab.
		expect(within(screen.getByRole("tablist", { name: "Medium runners" })).getByRole("tab", { name: UMAS[2].name })).toBeInTheDocument()
		expect(JSON.parse(localStorage.getItem("uma-team-trials-pins") ?? "{}")).toEqual({ medium: [`${key(2)}:${cardOf(key(2))}`] })

		// Kept on the device: a fresh page shows her pinned.
		unmount()
		show()
		await openMedium()
		const kept = await screen.findByRole("region", { name: `${UMAS[2].name}, ran Medium before` })
		fireEvent.click(within(kept).getByRole("button", { name: "Unpin" }))
		expect(screen.queryByRole("region", { name: `${UMAS[2].name}, ran Medium before` })).not.toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Ran it before" })).getByRole("button", { name: `Pin ${UMAS[2].name} to compare` })).toHaveAttribute("aria-pressed", "false")
	})

	it("says so when nobody else has run the race", async () => {
		setUp()
		show()
		fireEvent.click(await screen.findByRole("button", { name: /^Medium slot 1:/ }))
		fireEvent.click(screen.getByRole("link", { name: /^Long/ }))
		expect(await within(screen.getByRole("region", { name: "Ran it before" })).findByText("None")).toBeInTheDocument()
	})
})
