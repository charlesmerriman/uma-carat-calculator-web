/**
 * Which of a planner row's two layouts are built (hooks/useSheetLayouts). jsdom
 * has no container queries, so the two marks are shown and hidden here by hand,
 * the way `@banner-table:` does it in the page.
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useSheetLayouts } from "../hooks/useSheetLayouts"

const observed = { cross: () => {}, stopped: 0 }
const withObserver = () =>
	vi.stubGlobal("ResizeObserver", class {
		constructor(callback: () => void) { observed.cross = callback }
		observe() {}
		disconnect() { observed.stopped += 1 }
	})
afterEach(() => {
	vi.unstubAllGlobals()
	observed.stopped = 0
})

/** A field with a draft of its own, like the note's: it lives only as long as the field does. */
function Draft({ label }: { label: string }) {
	const [text, setText] = useState("")
	return <input aria-label={label} value={text} onChange={(event) => setText(event.target.value)} />
}

function Sheet({ card, table }: { card: boolean; table: boolean }) {
	const { layouts, probeRef } = useSheetLayouts()
	const shown = (on: boolean) => ({ display: on ? "block" : "none" })
	return (
		<>
			<div ref={probeRef}>
				<div data-testid="card-mark" style={shown(card)} />
				<div data-testid="table-mark" style={shown(table)} />
			</div>
			{layouts.card && <Draft label="card" />}
			{layouts.table && <Draft label="table" />}
		</>
	)
}

const drawn = () => ["card", "table"].filter((label) => screen.queryByLabelText(label))

/** What the stylesheet does as the sheet passes the width: the marks trade, then the observer runs. */
const crossTo = (layout: "card" | "table") => {
	screen.getByTestId("card-mark").style.display = layout === "card" ? "block" : "none"
	screen.getByTestId("table-mark").style.display = layout === "table" ? "block" : "none"
	act(() => observed.cross())
}

describe("useSheetLayouts", () => {
	it.each(["card", "table"] as const)("builds only the %s when that is what the sheet shows", (layout) => {
		withObserver()
		render(<Sheet card={layout === "card"} table={layout === "table"} />)
		expect(drawn()).toEqual([layout])
	})

	it("adds the other layout on a crossing, and keeps the first with what was typed in it", () => {
		withObserver()
		render(<Sheet card table={false} />)
		const field = screen.getByLabelText("card")
		fireEvent.change(field, { target: { value: "half a no" } })

		crossTo("table")
		expect(drawn()).toEqual(["card", "table"])
		crossTo("card")
		expect(screen.getByLabelText("card")).toBe(field)
		expect(field).toHaveValue("half a no")
	})

	it("builds both where the marks say nothing, as in the other tests", () => {
		render(<Sheet card table />)
		expect(drawn()).toEqual(["card", "table"])
	})

	it("stops watching when the sheet goes", () => {
		withObserver()
		render(<Sheet card table={false} />).unmount()
		expect(observed.stopped).toBe(1)
	})
})
