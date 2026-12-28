import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { VeteranPicker } from "../components/collection/VeteranPicker"
import { resetVeteranFiltersForTests } from "../hooks/useVeteranFilters"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { TrainedUma } from "../types/trainedUma"
import { ALL_A, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"

/** "Which X is she?", the veterans of one outfit (components/collection/VeteranPicker.tsx), and when it filters. */

const TAIKI = makeUma(1, { name: "Taiki Shuttle" })
/** Six of her, newest first as the API sends them, and one of somebody else. */
const SIX = [
	makeVeteran(11, 1, { label: "Mile ace", trained_at: "2026-12-10T00:00:00Z", rank_score: 15000, is_locked: true, favorite_icon: 2 }),
	makeVeteran(12, 1, { label: "Second", trained_at: "2026-12-09T00:00:00Z", rank_score: 17000, apt: { ...ALL_A, dirt: 3 } }),
	makeVeteran(13, 1, { label: "Third", memo: "sprint try", trained_at: "2026-12-08T00:00:00Z", rank_score: 16000 }),
	makeVeteran(14, 1, { label: "Fourth", trained_at: "2026-12-07T00:00:00Z", rank_score: null, is_locked: true, favorite_icon: null }),
	makeVeteran(15, 1, { label: "Fifth", trained_at: "2026-12-06T00:00:00Z", rank_score: 14000 }),
	makeVeteran(16, 1, { label: "Sixth", trained_at: "2026-12-05T00:00:00Z", rank_score: 13000 }),
	makeVeteran(21, 2, { label: "Somebody else" }),
]
const FIVE = SIX.filter(({ id }) => id !== 16)

const fetchMock = vi.fn()
beforeEach(() => {
	fetchMock.mockImplementation(() =>
		Promise.resolve(new Response(JSON.stringify({ sparks: { "1103": { name: "Mile", kind: "aptitude", stars: 3 } }, veterans: { "11": [[], [1103], []], "13": [[1103], [], []] } }), { status: 200 }))
	)
	vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => {
	vi.unstubAllGlobals()
	fetchMock.mockReset()
	resetVeteranFiltersForTests()
})

function open(veterans: TrainedUma[], value: number | null = null) {
	const onChange = vi.fn()
	const view = render(
		<TestQueryProvider>
			<VeteranPicker uma={TAIKI} value={value} veterans={veterans} oshi={false} onChange={onChange} />
		</TestQueryProvider>
	)
	fireEvent.click(screen.getByRole("button", { name: /^Veteran for Taiki Shuttle/ }))
	const dialog = screen.getByRole("dialog", { name: "Which Taiki Shuttle is she?" })
	return {
		...within(dialog),
		view,
		onChange,
		/** Every choice in order, by her label; "none" is No veteran. */
		choices: () => [...dialog.querySelectorAll("li > button[aria-pressed]")].map((choice) =>
			/No veteran|Mile ace|Second|Third|Fourth|Fifth|Sixth/.exec(choice.textContent ?? "")?.[0]),
		press: (name: string) => fireEvent.click(within(dialog).getByRole("button", { name })),
	}
}

describe("Which X is she?", () => {
	it("filters from six of her, never under", () => {
		const five = open(FIVE)
		expect(five.choices()).toEqual(["No veteran", "Mile ace", "Second", "Third", "Fourth", "Fifth"])
		expect(five.queryByRole("searchbox")).toBeNull()
		expect(five.queryByRole("button", { name: "Filters" })).toBeNull()
		// Her favorite's icon is on her row all the same, and a plain lock where the icon can't be read.
		expect(five.getByRole("img", { name: "Favorite" })).toBeInTheDocument()
		expect(within(five.getByRole("button", { name: /Fourth/ })).getByText("Favorite")).toBeInTheDocument()
		five.view.unmount()

		const six = open(SIX)
		expect(six.choices()).toEqual(["No veteran", "Mile ace", "Second", "Third", "Fourth", "Fifth", "Sixth"])
		expect(six.getByRole("button", { name: "Filters" })).toBeInTheDocument()
		// One outfit: there is no name to sort by.
		expect(within(six.getByRole("combobox", { name: "Sort by" })).getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Date acquired", "Rating"])
	})

	it("sorts and filters under No veteran, and keeps the one linked now", () => {
		const picker = open(SIX, 12)
		fireEvent.change(picker.getByRole("combobox", { name: "Sort by" }), { target: { value: "score" } })
		expect(picker.choices()).toEqual(["No veteran", "Second", "Third", "Mile ace", "Fifth", "Sixth", "Fourth"])
		picker.press("Favorites")
		expect(picker.choices()).toEqual(["No veteran", "Second", "Mile ace", "Fourth"])
		picker.press("Favorites")
		// The search reads the label and the game's memo.
		fireEvent.change(picker.getByRole("searchbox", { name: "Search veterans" }), { target: { value: "sprint" } })
		expect(picker.choices()).toEqual(["No veteran", "Second", "Third"])
		fireEvent.click(picker.getByRole("button", { name: /Third/ }))
		expect(picker.onChange).toHaveBeenCalledWith(13)
	})

	it("remembers its filters, and never lets them hide anybody where there is no bar to say so", () => {
		const six = open(SIX)
		six.press("Favorites")
		expect(six.choices()).toEqual(["No veteran", "Mile ace", "Fourth"])
		six.view.unmount()
		const five = open(FIVE)
		expect(five.choices()).toHaveLength(6)
		five.view.unmount()
		expect(open(SIX).choices()).toEqual(["No veteran", "Mile ace", "Fourth"])
	})

	it("asks for the sparks once the panel opens, and says who carries the one asked for", async () => {
		const picker = open(SIX)
		expect(fetchMock).not.toHaveBeenCalled()
		picker.press("Filters")
		const pink = await waitFor(() => within(picker.getByRole("group", { name: "Pink sparks" })).getByRole("button", { name: "Mile" }))
		fireEvent.click(pink)
		await waitFor(() => expect(picker.choices()).toEqual(["No veteran", "Mile ace", "Third"]))
		expect(within(picker.getByRole("button", { name: /Mile ace/ })).getByText("Her parents")).toBeInTheDocument()
		expect(within(picker.getByRole("button", { name: /Third/ })).queryByText("Her parents")).toBeNull()
	})
})
