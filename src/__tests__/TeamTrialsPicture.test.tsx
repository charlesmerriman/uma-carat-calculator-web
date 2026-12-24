import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { LineupPicture } from "../components/team-trials/share/LineupPicture"
import { ShareLineupButton } from "../components/team-trials/share/ShareLineupButton"
import type { StoredMatch } from "../types/teamTrials"
import { TRIALS_RACES } from "../utils/teamTrialsRating"
import { pictureFigures, placeKey } from "../utils/teamTrialsShare"
import { runnerStats } from "../utils/teamTrialsStats"
import { OWNER_TEAM_RANK, RULES, ownerLineup } from "./fixtures/teamTrialsFixture"

/**
 * The lineup's share picture (LineupPicture): what it draws from a lineup and
 * its two options. The drawing to a PNG is SharePictureButton's, covered by
 * SharePlan.test.tsx.
 */

// The panel's drawing is SharePictureButton's own (SharePlan.test.tsx); here it only has to open.
vi.mock("../utils/shareImage", () => ({
	renderNodeToPng: vi.fn(() => Promise.resolve({ blob: new Blob(["png"], { type: "image/png" }), missingArt: 0 })),
	shareSupport: vi.fn(() => ({ copy: false, share: false, preferShare: false })),
	newDrawCache: () => ({ fonts: new Map(), images: new Map() }),
	copyImage: vi.fn(),
	shareImageFile: vi.fn(),
	downloadImage: vi.fn(),
}))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ account: null, isLoggedIn: false }),
}))
// The panel reads nothing itself: the page hands it the board's figures. Mocked empty on
// purpose, so vitest throws if it ever asks for the matches or the weekly log again.
vi.mock("../services/teamTrialsQueries", () => ({}))

const NOW = new Date(2026, 11, 15, 12)
const { races, book } = ownerLineup()

function draw(extra: Partial<React.ComponentProps<typeof LineupPicture>> = {}) {
	return render(
		<LineupPicture rules={RULES} book={book} races={races} perRace={3} goal={false} className="Class 6" rating={OWNER_TEAM_RANK} ownerName={null} ownerPicture={null} now={NOW} {...extra} />
	)
}

describe("the lineup's share picture", () => {
	it("draws five races of three, one Ace each, under the player's class", () => {
		const { container } = draw()
		expect(screen.getByRole("heading", { name: "My Team Trials lineup" })).toBeInTheDocument()
		// The class is the game's own label.
		expect(screen.getByAltText("Class 6")).toHaveAttribute("src", "/team-trials/class/class-6.webp")
		const columns = container.querySelectorAll(".g-col")
		expect([...columns].map((column) => within(column as HTMLElement).getByRole("heading").textContent)).toEqual(["Sprint", "Mile", "Medium", "Long", "Dirt"])
		for (const column of columns) {
			expect(column.querySelectorAll(".g-por")).toHaveLength(3)
			// The ribbon is on the race's first runner and nobody else.
			expect(column.querySelectorAll(".g-ace")).toHaveLength(1)
			expect(column.querySelector("li")?.querySelector(".g-ace")).not.toBeNull()
		}
	})

	it("shows Team Rank with its step, and leaves both off when the box is unticked", () => {
		const { unmount } = draw()
		expect(screen.getByText("284,204")).toBeInTheDocument()
		expect(screen.getByAltText("Team Rank SS3")).toBeInTheDocument()
		expect(screen.getByText("796 to SS4")).toBeInTheDocument()
		unmount()

		draw({ rating: null })
		expect(screen.queryByText("284,204")).not.toBeInTheDocument()
		expect(screen.queryByAltText(/^Team Rank/)).not.toBeInTheDocument()
	})

	it("names the player only when asked, and says when it is the Goal", () => {
		const { unmount } = draw({ ownerName: "Trainer" })
		expect(screen.getByRole("heading", { name: "Trainer's Team Trials lineup" })).toBeInTheDocument()
		unmount()

		draw({ goal: true })
		expect(screen.getByRole("heading", { name: "My Team Trials goal" })).toBeInTheDocument()
	})

	it("stands an Ace on the stage in her layered art, or in her portrait when she has none", () => {
		const [ace] = races.sprint
		const uma = ace && book.umasById.get(ace.uma)
		if (!uma) throw new Error("the fixture's Sprint race has an Ace")
		const layersOf = (id: number) => (id === uma.id ? { base: "base.webp", foreground: "ears.webp" } : null)
		const umasById = new Map([...book.umasById].map(([id, each]) => [id, { ...each, portrait: "bust.webp", portrait_layers: layersOf(id) }]))
		const { container } = draw({ book: { ...book, umasById } })
		const [layered, ...plain] = container.querySelectorAll(".g-aces li > span")
		// The ears go over the base, so the order matters.
		expect([...layered.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual(["base.webp", "ears.webp"])
		expect(layered).toHaveAttribute("data-layers")
		for (const span of plain) {
			expect([...span.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual(["bust.webp"])
			expect(span).not.toHaveAttribute("data-layers")
		}
	})

	it("draws only the places the class runs, and skips an empty one", () => {
		const partBuilt = { ...races, sprint: [races.sprint[0], null, races.sprint[2]] }
		const { container, unmount } = draw({ races: partBuilt })
		expect(container.querySelectorAll(".g-col")[0].querySelectorAll(".g-por")).toHaveLength(2)
		unmount()

		// A lower class runs two a race: the third place is not in the picture.
		const two = draw({ perRace: 2, className: "Class 3" })
		expect(two.container.querySelectorAll(".g-board .g-por")).toHaveLength(10)
	})

	it("draws either lineup plainly: no Planned or Stronger mark on a runner", () => {
		const [ace, second, third] = races.sprint
		if (!ace || !second || !third) throw new Error("the fixture's Sprint race is full")
		// A Goal with the same uma stronger and an uma not trained yet.
		const marked = { ...races, sprint: [ace, { ...second, target_score: 21000 }, { ...third, trained_uma: null }] }
		for (const goal of [false, true]) {
			const { container, unmount } = draw({ races: marked, goal })
			expect(container.querySelectorAll(".g-board .g-por")).toHaveLength(15)
			expect(container.querySelector(".g-tag")).toBeNull()
			expect(container.querySelector("[data-ring]")).toBeNull()
			expect(screen.queryByText("Planned")).not.toBeInTheDocument()
			expect(screen.queryByText("Stronger")).not.toBeInTheDocument()
			unmount()
		}
	})

	it("has no class label until the player has said one, and reads the calculator's Class 5.5 as the game's Class 5", () => {
		const { unmount } = draw({ className: null })
		expect(screen.queryByAltText(/^Class/)).not.toBeInTheDocument()
		unmount()

		draw({ className: "Class 5.5" })
		expect(screen.getByAltText("Class 5")).toBeInTheDocument()
	})

	it("draws no figures without stored matches", () => {
		const { container } = draw()
		expect(container.querySelector(".g-pic__fig, .g-pic__foot, .g-pic__team")).toBeNull()
	})
})

/** Matches the whole lineup ran: each runner scores 60,000 plus her place in the board's order, `count` times. */
function matchesFor(count: number): StoredMatch[] {
	return Array.from({ length: count }, (_, at) => ({
		id: at + 1, played_at: `2026-12-1${at}T10:00:00Z`, week_start: "2026-12-14", score: 0, victory: 0, races_won: 0, won_races: [], support: 0, class_name: "Class 6",
		runners: TRIALS_RACES.flatMap((race, r) =>
			races[race.key].map((slot, position) => ({
				race: race.key, position: position + 1, card: slot?.uma ?? 0, uma: null, trained_uma: null, import_key: slot?.trained_uma ?? null,
				style: "pace" as const, place: 1, score: 60000 + r * 3 + position, base: 60000,
			}))
		),
	}))
}

describe("the picture's figures from the stored matches", () => {
	it("puts each runner's average under her name, each race's total in its foot and the team's on its line, with the count said once", () => {
		const figures = pictureFigures({ races, perRace: 3, goal: false, book, stats: runnerStats(matchesFor(7)) })
		const { container } = draw({ figures })
		const sprint = container.querySelectorAll(".g-col")[0] as HTMLElement
		expect([...sprint.querySelectorAll(".g-pic__fig b")].map((fig) => fig.textContent)).toEqual(["60,000", "60,001", "60,002"])
		expect(within(sprint).getByText("180,003")).toBeInTheDocument()
		// Five races of 180,003 + 3 x 3r: 900,015 + 9 x (0 + 1 + 2 + 3 + 4).
		expect(screen.getByText("900,105")).toBeInTheDocument()
		expect(screen.getByText("7 match average")).toBeInTheDocument()
		expect(container.querySelectorAll(".g-pic__fig small")).toHaveLength(0)
	})

	it("says the common count once on the team's line, and only a runner whose count differs says hers", () => {
		const figures = pictureFigures({ races, perRace: 3, goal: false, book, stats: runnerStats(matchesFor(7)) })
		if (!figures) throw new Error("the lineup has matches")
		// Dirt's third swapped in late: her average is over 3 matches.
		const runners = new Map(figures.runners)
		const late = runners.get(placeKey("dirt", 2))
		if (!late) throw new Error("Dirt's third has a figure")
		runners.set(placeKey("dirt", 2), { ...late, matches: 3 })
		const { container } = draw({ figures: { ...figures, runners } })
		expect(within(container.querySelector(".g-pic__team") as HTMLElement).getByText("7 match average")).toBeInTheDocument()
		expect(screen.getAllByText(/match average/)).toHaveLength(2)
		const own = container.querySelectorAll(".g-pic__fig small")
		expect([...own].map((line) => line.textContent)).toEqual(["3 match average"])
		// Every figure's box keeps the second line's height, so the rows stay level.
		expect(container.querySelector(".g-pic__board")).toHaveAttribute("data-each")
	})
})

describe("the share panel's choice of lineup", () => {
	// A Goal of its own: the Sprint Ace alone, with a Team Rank no other test uses.
	const goalRaces = { ...races, sprint: [races.sprint[0], null, null] }

	function open(extra: Partial<React.ComponentProps<typeof ShareLineupButton>> = {}) {
		render(
			<ShareLineupButton
				rules={RULES}
				book={book}
				stats={runnerStats([])}
				current={{ races, rating: OWNER_TEAM_RANK }}
				goal={{ races: goalRaces, rating: 123456 }}
				hasGoal
				perRace={3}
				onBoard="current"
				className="Class 6"
				{...extra}
			/>
		)
		fireEvent.click(screen.getByRole("button", { name: "Share picture" }))
	}
	// The picture is mounted off screen and hidden from screen readers.
	const heading = (name: string) => screen.queryByRole("heading", { name, hidden: true })

	it("starts on the lineup on the board and posts the other when picked, with its own Team Rank", () => {
		open()
		const which = within(screen.getByRole("group", { name: "Which lineup" }))
		expect(which.getByRole("radio", { name: "Current lineup" })).toBeChecked()
		expect(heading("My Team Trials lineup")).toBeInTheDocument()
		expect(screen.getByText("284,204")).toBeInTheDocument()

		fireEvent.click(which.getByRole("radio", { name: "Goal lineup" }))
		expect(which.getByRole("radio", { name: "Goal lineup" })).toBeChecked()
		expect(heading("My Team Trials goal")).toBeInTheDocument()
		expect(heading("My Team Trials lineup")).not.toBeInTheDocument()
		expect(screen.getByText("123,456")).toBeInTheDocument()
		expect(screen.queryByText("284,204")).not.toBeInTheDocument()
	})

	it("starts on the Goal from the Goal board", () => {
		open({ onBoard: "goal" })
		expect(screen.getByRole("radio", { name: "Goal lineup" })).toBeChecked()
		expect(heading("My Team Trials goal")).toBeInTheDocument()
	})

	it("waits for the stored matches before drawing, then draws them in", () => {
		const view = (stats: React.ComponentProps<typeof ShareLineupButton>["stats"]) => (
			<ShareLineupButton rules={RULES} book={book} stats={stats} current={{ races, rating: OWNER_TEAM_RANK }} goal={{ races, rating: OWNER_TEAM_RANK }} hasGoal={false} perRace={3} onBoard="current" className="Class 6" />
		)
		const { rerender } = render(view("loading"))
		fireEvent.click(screen.getByRole("button", { name: "Share picture" }))
		expect(heading("My Team Trials lineup")).not.toBeInTheDocument()
		expect(screen.getByRole("status")).toHaveTextContent("Making the picture")

		rerender(view(runnerStats(matchesFor(2))))
		expect(heading("My Team Trials lineup")).toBeInTheDocument()
		expect(screen.getByText("2 match average")).toBeInTheDocument()

		// Fewer matches chosen on the page while the panel is open: the picture follows.
		rerender(view(runnerStats(matchesFor(2).slice(0, 1))))
		expect(screen.getByText("1 match average")).toBeInTheDocument()
	})

	it("posts the lineup and the class when the matches can't be read", () => {
		open({ hasGoal: false, stats: null })
		expect(heading("My Team Trials lineup")).toBeInTheDocument()
		expect(screen.getByAltText("Class 6")).toBeInTheDocument()
		expect(screen.queryByText(/match average/)).not.toBeInTheDocument()
	})

	it("offers no choice while the Goal has nothing of its own", () => {
		open({ hasGoal: false })
		expect(screen.queryByRole("group", { name: "Which lineup" })).not.toBeInTheDocument()
		expect(screen.getByRole("checkbox", { name: "Show Team Rank" })).toBeChecked()
		expect(heading("My Team Trials lineup")).toBeInTheDocument()
	})
})
