/**
 * RankedList's cut: the thin rows passed as `after` (What wins' unranked
 * umas) share the top-10 cut with the ranked rows, so collapsed means ten rows
 * on screen, and "Show all" counts both.
 */
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { RankedList } from "../components/rankings/kit/RankedList"
import { RankingsLimited } from "../components/rankings/kit/limited"
import { PATREON_URL } from "../constants/links"

function renderList(ranked: number, thin: number) {
	const items = Array.from({ length: ranked }, (_, i) => `ranked ${i + 1}`)
	const after = Array.from({ length: thin }, (_, i) => <li key={i}>thin {i + 1}</li>)
	render(
		<RankedList
			label="What wins"
			items={items}
			itemKey={(item) => item}
			render={(item) => <span>{item}</span>}
			empty="Nothing yet."
			after={after}
		/>
	)
}

describe("RankedList for a free reader (kit/limited.ts)", () => {
	function renderLimited(count: number) {
		const items = Array.from({ length: count }, (_, i) => `row ${i + 1}`)
		render(
			<RankingsLimited value>
				<RankedList label="Umas" items={items} itemKey={(item) => item} render={(item) => <span>{item}</span>} empty="Nothing yet." />
			</RankingsLimited>
		)
	}

	it("puts the supporter link where Show all was, to the Patreon page", () => {
		renderLimited(10)
		expect(screen.queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument()
		const link = screen.getByRole("link", { name: "Become a supporter to see more" })
		expect(link).toHaveAttribute("href", PATREON_URL)
		expect(link).toHaveAttribute("target", "_blank")
		expect(screen.getByText("Showing the top 10")).toBeInTheDocument()
	})

	it("offers no link when the list never reached the cut", () => {
		renderLimited(6)
		expect(screen.queryByRole("link", { name: "Become a supporter to see more" })).not.toBeInTheDocument()
	})
})

describe("RankedList", () => {
	it("cuts the thin rows with the ranked ones, then shows them all", () => {
		renderList(12, 5)
		expect(screen.getAllByRole("listitem")).toHaveLength(10)
		expect(screen.queryByText("thin 1")).not.toBeInTheDocument()

		fireEvent.click(screen.getByRole("button", { name: "Show all 17" }))
		expect(screen.getAllByRole("listitem")).toHaveLength(17)
		expect(screen.getByText("thin 5")).toBeInTheDocument()
	})

	it("fills the room under the cut with thin rows", () => {
		renderList(4, 20)
		expect(screen.getAllByRole("listitem")).toHaveLength(10)
		expect(screen.getByText("thin 6")).toBeInTheDocument()
		expect(screen.queryByText("thin 7")).not.toBeInTheDocument()
	})

	it("shows the empty line only when there are no rows of either kind", () => {
		renderList(0, 2)
		expect(screen.queryByText("Nothing yet.")).not.toBeInTheDocument()
		expect(screen.queryByRole("button")).not.toBeInTheDocument()
	})
})
