/**
 * The All tab's style boxes (components/pvp/AllStylesPreview.tsx): the site's
 * guide counts each style's comments on the box's Open link; a community
 * guide has no thread per style (its one thread is the post's), so its boxes
 * open the style with no count.
 */

import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { AllStylesPreview } from "../components/pvp/AllStylesPreview"
import { CommunityGuideContext } from "../components/pvp/communityGuideContext"
import type { PvpGuide } from "../types/pvpGuide"

const GUIDE = {
	style_ranking: "Front > Pace",
	uma_recommendations: [],
	skill_recommendations: [],
	decks: [],
	comment_counts: { front: 3 },
} as unknown as PvpGuide

describe("AllStylesPreview", () => {
	it("counts a style's comments on the site's guide", () => {
		render(<AllStylesPreview guide={GUIDE} styles={["front"]} onStyleChange={vi.fn()} scenarioName={null} />)
		expect(screen.getByRole("button", { name: /^Open Front, \d+ comments?$/ })).toBeInTheDocument()
	})

	it("opens a community guide's style with no count", () => {
		const onStyleChange = vi.fn()
		render(
			<CommunityGuideContext.Provider value={true}>
				<AllStylesPreview guide={GUIDE} styles={["front"]} onStyleChange={onStyleChange} scenarioName={null} />
			</CommunityGuideContext.Provider>
		)
		const open = screen.getByRole("button", { name: "Open Front" })
		expect(open.textContent).toBe("Open Front")
		fireEvent.click(open)
		expect(onStyleChange).toHaveBeenCalledWith("front")
	})
})
