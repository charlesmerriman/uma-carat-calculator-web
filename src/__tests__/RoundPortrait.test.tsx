import { describe, expect, it } from "vitest"
import { render } from "@testing-library/react"
import { RoundPortrait } from "../components/team-trials/RoundPortrait"

/**
 * The Team Trials round portrait (notes/team-trials-plan-2.md, PR 3): the
 * game's horseshoe icon when the uma has one, the drawn gold ring when she
 * doesn't, and always the drawn dashed ring on a plan.
 */

const BUST = "https://cdn.example/umas_borderless/100101.png"
const ICON = "https://cdn.example/umas_trained/trained_chr_icon_1001_100101_02.png"

function draw(props: Partial<React.ComponentProps<typeof RoundPortrait>>) {
	const { container } = render(<RoundPortrait src={BUST} {...props} />)
	const por = container.querySelector(".g-por")!
	return {
		ring: por.querySelector(".g-por__ring"),
		icon: por.querySelector<HTMLImageElement>(".g-por__tr"),
		busts: por.querySelectorAll(".g-por__in, .g-por__top").length,
	}
}

describe("RoundPortrait", () => {
	it("draws the game's icon in place of the ring and the bust", () => {
		const { ring, icon, busts } = draw({ trained: ICON })
		expect(icon?.getAttribute("src")).toBe(ICON)
		expect(ring).toBeNull()
		expect(busts).toBe(0)
	})

	it("draws the gold ring round her bust without one", () => {
		const { ring, icon, busts } = draw({ trained: null })
		expect(icon).toBeNull()
		expect(ring).not.toBeNull()
		expect(busts).toBe(2)
	})

	it("keeps the dashed ring on a plan even with an icon", () => {
		const { ring, icon, busts } = draw({ trained: ICON, plan: true })
		expect(icon).toBeNull()
		expect(ring).not.toBeNull()
		expect(busts).toBe(2)
	})

	it("keeps its pins on the icon", () => {
		const { container } = render(<RoundPortrait src={BUST} trained={ICON} ace mvp grade="A+" style="front" />)
		expect(container.querySelector(".g-ace")).not.toBeNull()
		expect(container.querySelector(".g-mvp")).not.toBeNull()
		expect(container.querySelector(".g-rk")).not.toBeNull()
	})
})
