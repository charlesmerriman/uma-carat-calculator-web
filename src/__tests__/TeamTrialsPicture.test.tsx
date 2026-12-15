import { describe, expect, it } from "vitest"
import { render, screen, within } from "@testing-library/react"
import { LineupPicture } from "../components/team-trials/share/LineupPicture"
import { OWNER_TEAM_RANK, RULES, ownerLineup } from "./fixtures/teamTrialsFixture"

/**
 * The lineup's share picture (LineupPicture): what it draws from a lineup and
 * its two options. The drawing to a PNG is SharePictureButton's, covered by
 * SharePlan.test.tsx.
 */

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

	it("has no class in its kicker until the player has said one", () => {
		draw({ className: null })
		expect(screen.getByText("Team Trials")).toBeInTheDocument()
	})
})
