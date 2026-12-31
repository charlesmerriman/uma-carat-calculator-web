import { describe, expect, it } from "vitest"
import { withTimelineBanners } from "../utils/timelineBanners"
import type { CalculatorData } from "../types"

const uma = (id: number) => ({ id, name: `Uma ${id}`, image: `${id}.png` })
const card = (id: number) => ({ id, name: `Card ${id}`, image: `${id}.png` })

/** Two umas, an SSR and an SR, as the planner's lists send them. */
const catalogue = () => ({
	banner_uma_data: [{ id: 5, name: "Umas", free_pulls: 10, umas: [uma(1), uma(2)] }],
	banner_support_data: [{ id: 7, name: "Cards", free_pulls: 0, support_cards: [card(3)], other_rate_ups: [{ ...card(4), display: "named" }] }],
})

const payload = (banner_timeline_data: unknown[]) => ({ ...catalogue(), banner_timeline_data }) as unknown as CalculatorData

const refs = {
	id: 1,
	name: "Window",
	banner_uma_refs: [{ id: 5, umas: [2, 1], recommendations: { 1: "Pull her" } }],
	banner_support_refs: [{ id: 7, recommendations: { 4: "Worth a copy" } }],
}

describe("withTimelineBanners", () => {
	it("nests each window's banners again, in its own order and with its own words", () => {
		const [window] = withTimelineBanners(payload([refs])).banner_timeline_data
		expect(window).toEqual({
			id: 1,
			name: "Window",
			banner_umas: [{
				id: 5, name: "Umas", free_pulls: 10,
				umas: [{ ...uma(2), recommendation: "" }, { ...uma(1), recommendation: "Pull her" }],
			}],
			banner_supports: [{
				id: 7, name: "Cards", free_pulls: 0,
				support_cards: [{ ...card(3), recommendation: "" }],
				other_rate_ups: [{ ...card(4), display: "named", recommendation: "Worth a copy" }],
			}],
		})
	})

	it("leaves the planner's own lists as they came", () => {
		const data = payload([refs])
		const joined = withTimelineBanners(data)
		expect({ banner_uma_data: joined.banner_uma_data, banner_support_data: joined.banner_support_data }).toEqual(catalogue())
	})

	it("passes an older API's nested banners through untouched", () => {
		const data = payload([{ id: 1, name: "Window", banner_umas: [{ id: 5 }], banner_supports: [] }])
		expect(withTimelineBanners(data)).toBe(data)
	})
})
