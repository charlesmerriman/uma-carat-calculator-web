import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { StepUpSelectionStrip } from "../components/selectors/StepUpSelectionStrip"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { BannerStepUp, BannerUma, UserStepUpSelection } from "../types"

/**
 * The campaign card's step-ups: all ten cards of each in view, and the picker
 * behind them. The ladder's rules are stepUpSelection.test.ts's; here, that what
 * the box says is what the picks are.
 */

const timeline = { id: 1, name: "Window", banner_category: "standard", start_date: "2099-01-01T22:00:00Z", end_date: "2099-02-01T21:59:59Z", is_predicted: false }
const uma = (id: number, name: string, first_jp_date: string) => ({ id, name, image: `${name}.png`, first_jp_date, is_time_limited: false, is_three_star: true })
const UMAS = [{ id: 1, name: "Banner", banner_timeline: timeline, admin_comments: "", free_pulls: 0, is_recommended: false, umas: [
	uma(1, "Gold Ship", "2021-02-01"), uma(2, "Maruzensky", "2021-03-01"), uma(3, "Oguri Cap", "2021-04-01"), uma(4, "Too New", "2024-01-01"),
] }] as unknown as BannerUma[]

const stepUp = (more: object = {}) =>
	({ id: 7, name: "Select Step-Up", card_type: "uma", jp_cutoff_date: "2022-01-01", banner_count: 1, ...more }) as unknown as BannerStepUp
const pick = (slot: number, umaId: number, more: Partial<UserStepUpSelection> = {}): UserStepUpSelection =>
	({ banner_step_up: 7, slot, uma: umaId, support: null, is_target: false, later_pick: null, ...more })

const draw = (selections: UserStepUpSelection[], options: { step?: BannerStepUp; disabled?: boolean } = {}) =>
	render(
		<TestQueryProvider><MemoryRouter>
			<StepUpSelectionStrip
				stepUps={[options.step ?? stepUp()]} selections={selections} umaBannerData={UMAS} supportBannerData={[]}
				disabled={options.disabled ?? false} onChange={() => {}}
			/>
		</MemoryRouter></TestQueryProvider>
	)
const box = () => screen.getByRole("button", { name: /Select Step-Up/ })
const faces = () => [...document.querySelectorAll(".sel-ten__row > span")]
const drawn = () => faces().filter((face) => face.querySelector("img")).length

beforeEach(() => {
	vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))))
})

describe("a campaign's step-ups", () => {
	it("draws the default ten, and says it is the default", () => {
		draw([])
		expect(faces()).toHaveLength(10)
		expect(drawn()).toBe(3)
		expect(box()).toHaveTextContent("3/10 default")
		expect(box()).toHaveTextContent(/Guaranteed: \S/)
	})

	it("draws a player's own picks in their slots, with no word of a default", () => {
		draw([pick(2, 1), pick(5, 3, { is_target: true })])
		expect(faces().map((face) => face.querySelector("img") !== null).flatMap((has, at) => (has ? [at + 1] : []))).toEqual([2, 5])
		expect(box()).toHaveTextContent("2/10")
		expect(box()).not.toHaveTextContent("default")
		expect(box()).toHaveTextContent("Guaranteed: Oguri Cap")
	})

	it("flags a pick the cutoff no longer covers, and still names it when step 5 is set to it", () => {
		draw([pick(1, 1), pick(2, 4, { is_target: true })])
		expect(faces()[1]).toHaveTextContent("stale")
		expect(box()).toHaveTextContent("2/10")
		expect(box()).toHaveTextContent("Guaranteed: Too New")
	})

	it("numbers the guaranteed cards when the rounds differ", () => {
		draw([pick(1, 1, { is_target: true }), pick(2, 2, { later_pick: 2 })], { step: stepUp({ banner_count: 2 }) })
		expect(box()).toHaveTextContent("Guaranteed: 1. Gold Ship, 2. Maruzensky")
		expect(faces()[0]).toHaveTextContent("1")
		expect(faces()[1]).toHaveTextContent("2")
	})

	it("says so when nothing is guaranteed, and when nothing is eligible", () => {
		const { unmount } = draw([pick(1, 1)])
		expect(box()).toHaveTextContent("No step 5 pick chosen")
		unmount()
		draw([], { step: stepUp({ jp_cutoff_date: "2020-01-01" }) })
		expect(box()).toHaveTextContent("No eligible cards yet")
	})

	it("opens the picker, and doesn't at a campaign that can't be planned", () => {
		const { unmount } = draw([])
		fireEvent.click(box())
		expect(screen.getByRole("dialog")).toBeInTheDocument()
		unmount()
		draw([], { disabled: true })
		expect(box()).toBeDisabled()
	})
})
