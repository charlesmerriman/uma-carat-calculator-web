import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { LineupPicture } from "../components/team-trials/share/LineupPicture"
import { ShareLineupButton } from "../components/team-trials/share/ShareLineupButton"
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
		expect(screen.getByText("Team Trials · Class 6")).toBeInTheDocument()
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

	it("has no class in its kicker until the player has said one", () => {
		draw({ className: null })
		expect(screen.getByText("Team Trials")).toBeInTheDocument()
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

	it("offers no choice while the Goal has nothing of its own", () => {
		open({ hasGoal: false })
		expect(screen.queryByRole("group", { name: "Which lineup" })).not.toBeInTheDocument()
		expect(screen.getByRole("checkbox", { name: "Show Team Rank" })).toBeChecked()
		expect(heading("My Team Trials lineup")).toBeInTheDocument()
	})
})
