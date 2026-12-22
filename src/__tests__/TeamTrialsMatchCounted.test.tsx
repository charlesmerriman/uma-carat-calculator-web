import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import fixture from "./fixtures/teamTrialsMatch.json"
import { RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import type { TrialsMatchPost } from "../types/teamTrials"

/**
 * A match this device logged into its week BEFORE the account stored matches
 * (services/trialsMatchStore.ts, `logged`): read again, it shows as already
 * in the log, and if posted it goes as `counted`, so the server stores it
 * without counting its week a second time. The one guard against a double
 * count on release day.
 *
 * Its own file because the store reads localStorage once per module: the
 * device's list has to be there before anything on the page reads it.
 */

const PLAYED = new Date(2026, 11, 11, 1, 35, 7)
localStorage.setItem("uma-team-trials-match", JSON.stringify({ owner: "user_device", match: null, filled: null, logged: [PLAYED.getTime()] }))

const OWN = fixture.race_start_params_array.flatMap((start) =>
	start.race_horse_data_array.filter((horse) => horse.team_id === 1).sort((a, b) => a.team_member_id - b.team_member_id)
)
const UMAS = OWN.map((horse, at) => makeUma(at + 1, { name: `Uma ${horse.card_id}`, game_id: horse.card_id }))
const VETERANS = OWN.map((horse, at) => makeVeteran(at + 1, at + 1, { import_key: horse.trained_chara_id }))

vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ isLoggedIn: true, status: "ready", account: { early_access: true, username: "user_device", display_name: "", avatar_url: null } }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		catalogue: { umas: UMAS, support_cards: [], skills: [] },
		umasById: new Map(UMAS.map((each) => [each.id, each])),
		cardsById: new Map(),
		skillsById: new Map(),
	}),
}))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ userStatsData: { team_trials_rank: 7 }, teamTrialsRankData: [{ id: 7, name: "Class 6", income_amount: 0 }] }),
}))

const { TeamTrialsPage } = await import("../components/team-trials/TeamTrialsPage")

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

describe("a match the device logged before matches were stored", () => {
	it("shows as already logged, and is sent as counted", async () => {
		const posts: TrialsMatchPost[][] = []
		vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
			const path = new URL(url, "http://test").pathname
			if (path.endsWith("/team-trials/rules")) return json(RULES)
			if (path.endsWith("/trained-umas")) return json(VETERANS)
			if (/\/trained-umas\/\d+$/.test(path)) return json({ id: 0, game_data: { viewer_id: 1 } })
			if (path.endsWith("/team-trials/lineups")) return json({ current: null, goal: null })
			if (path.endsWith("/team-trials/weeks")) return json({ this_week: "2026-12-14", weeks: [] })
			if (path.endsWith("/team-trials/matches") && init?.method === "POST") {
				const sent = (JSON.parse(String(init.body)) as { matches: TrialsMatchPost[] }).matches
				posts.push(sent)
				return json({ matches: sent.map((match, at) => ({ id: at + 1, played_at: match.played_at, new: true })), weeks: [] })
			}
			// The server has none stored: only the device knows.
			if (path.endsWith("/team-trials/matches")) return json({ matches: [] })
			return json({ error: "Not found" }, 404)
		}))
		render(
			<TestQueryProvider>
				<MemoryRouter initialEntries={["/app/team-trials"]}>
					<TeamTrialsPage />
				</MemoryRouter>
			</TestQueryProvider>
		)
		fireEvent.click(await screen.findByRole("button", { name: /Read a match file$/ }))
		const window = screen.getByRole("dialog", { name: "Read a match file" })
		const file = new File([JSON.stringify(fixture)], "TT-20261211_013507_344.json", { type: "application/json" })
		fireEvent.change(within(window).getByLabelText("Choose a match file"), { target: { files: [file] } })
		expect(await within(window).findByText("This match is already in your weekly log.")).toBeInTheDocument()
		const tick = within(window).getByRole("checkbox", { name: /Add the match to the weekly log/ })
		expect(tick).not.toBeChecked()

		// Ticked anyway, it is stored and marked as counted already.
		fireEvent.click(tick)
		fireEvent.click(within(window).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(posts).toHaveLength(1))
		expect(posts[0][0]).toMatchObject({ played_at: PLAYED.toISOString(), counted: true })
		vi.unstubAllGlobals()
	})
})
