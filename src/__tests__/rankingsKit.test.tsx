import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { RankRow } from "../components/rankings/kit/RankRow"
import { Movement } from "../components/rankings/kit/Movement"
import { FilterPill, FilterToolbar, Tokens } from "../components/rankings/kit/FilterToolbar"
import { tickSummary } from "../components/rankings/kit/tickSummary"

/**
 * The Rankings kit (components/rankings/kit/, notes/rankings-redesign-plan.md
 * step 1): the ranked row, movement chips, filter pills
 * that say when they differ from "everything on", and the token line.
 */

describe("RankRow", () => {
	it("says the count in words alone, with no bar beside it", () => {
		const { container } = render(<RankRow place={1} art={null} name="Agnes Tachyon" count="176 decks" share="29%" />)
		expect(screen.getByText("176 decks")).toBeInTheDocument()
		expect(screen.getByText("29%")).toBeInTheDocument()
		expect(container.querySelector("[style]")).toBeNull()
	})

	it("draws the top three on a plate, and a row under the floor at full strength", () => {
		const { container, rerender } = render(<RankRow place={2} art={null} name="El Condor Pasa" count="126 decks" />)
		expect(screen.getByLabelText("Place 2")).toHaveClass("bg-(--c1-ink)")
		rerender(<RankRow place={null} muted art={null} name="Inari One" count="19%" />)
		expect(container.querySelector('[class*="opacity"]')).toBeNull()
	})

	it("opens to its detail only when it has one", () => {
		const { rerender } = render(<RankRow place={1} art={null} name="Agnes Tachyon" count="176 decks" />)
		expect(screen.queryByRole("button")).not.toBeInTheDocument()
		rerender(<RankRow place={1} art={null} name="Agnes Tachyon" count="176 decks" detail={<p>By event</p>} />)
		fireEvent.click(screen.getByRole("button", { expanded: false }))
		expect(screen.getByText("By event")).toBeInTheDocument()
		expect(screen.getByRole("button", { expanded: true })).toBeInTheDocument()
	})
})

describe("Movement", () => {
	it("draws up, down and new, and nothing for no change", () => {
		const { container, rerender } = render(<Movement value={2} />)
		expect(container).toHaveTextContent("▲up 2")
		rerender(<Movement value={-1} />)
		expect(container).toHaveTextContent("▼down 1")
		rerender(<Movement value="new" />)
		expect(container).toHaveTextContent("new")
		rerender(<Movement value={0} />)
		expect(container).toBeEmptyDOMElement()
	})
})

describe("FilterPill", () => {
	it("states its filter, in brand only when it differs from everything on", () => {
		expect(tickSummary(12, 12)).toBe("All")
		expect(tickSummary(3, 12)).toBe("3 of 12")
		expect(tickSummary(0, 12)).toBe("None")
		render(
			<FilterToolbar>
				<FilterPill label="Strategy" state={tickSummary(5, 5)} changed={false} title="Running style">
					<span>menu</span>
				</FilterPill>
				<FilterPill label="Scenario" state={tickSummary(3, 12)} changed title="Training scenario">
					<span>scenarios</span>
				</FilterPill>
			</FilterToolbar>
		)
		expect(screen.getByRole("button", { name: /^Strategy/ })).not.toHaveClass("border-brand")
		expect(screen.getByRole("button", { name: /^Scenario/ })).toHaveClass("border-brand")
	})

	it("opens one menu at a time and closes on Escape", () => {
		render(
			<FilterToolbar>
				<FilterPill label="Strategy" state="All" changed={false} title="Running style">
					<span>styles menu</span>
				</FilterPill>
				<FilterPill label="Scenario" state="All" changed={false} title="Training scenario">
					<span>scenarios menu</span>
				</FilterPill>
			</FilterToolbar>
		)
		fireEvent.click(screen.getByRole("button", { name: /^Strategy/ }))
		expect(screen.getByText("styles menu")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: /^Scenario/ }))
		expect(screen.queryByText("styles menu")).not.toBeInTheDocument()
		fireEvent.keyDown(screen.getByText("scenarios menu"), { key: "Escape" })
		expect(screen.queryByText("scenarios menu")).not.toBeInTheDocument()
	})
})

describe("Tokens", () => {
	it("resets one filter from its token, and every filter from Reset", () => {
		const removeScenario = vi.fn()
		const reset = vi.fn()
		render(
			<Tokens
				summary="Showing 11 guides and 132 decks for"
				tokens={[{ key: "scenario", label: "Twinkle Legends", removeLabel: "Remove the Scenario filter", onRemove: removeScenario }]}
				onReset={reset}
			/>
		)
		fireEvent.click(screen.getByRole("button", { name: "Remove the Scenario filter" }))
		expect(removeScenario).toHaveBeenCalledOnce()
		fireEvent.click(screen.getByRole("button", { name: "Reset" }))
		expect(reset).toHaveBeenCalledOnce()
	})

	it("draws no Reset when nothing is changed", () => {
		render(<Tokens summary="Showing 51 guides and 607 decks." tokens={[]} onReset={() => {}} />)
		expect(screen.queryByRole("button", { name: "Reset" })).not.toBeInTheDocument()
	})
})
