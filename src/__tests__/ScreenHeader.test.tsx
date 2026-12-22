/**
 * The shared screen header (components/ScreenHeader.tsx): the header at rest,
 * the compact pinned bar once the masthead has scrolled up under it (and never
 * while the header is itself the bar, the phone's shape), one <h1> a page, and
 * the two kinds of tab (links, and Rankings' buttons). Last, the header of a
 * page that pins a band of its own (`pinTabsIn`, PvP).
 *
 * jsdom lays nothing out and reads no stylesheet, so the scrolled state is
 * faked (test/screenScroll.ts), and the phone's shape by the computed `position` the
 * stylesheet gives the header there.
 */

import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { CalendarDays, ListOrdered, Trophy, Users } from "lucide-react"
import { ScreenHeader } from "../components/ScreenHeader"
import { instantFrames, scrollHeaderTo } from "../test/screenScroll"

const LINKS = [
	{ to: "/app/timeline", label: "Timeline", icon: CalendarDays },
	{ to: "/app/legend-races", label: "Legend Races", icon: Trophy, ownHeading: true },
]

function renderLinks(path: string) {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<ScreenHeader kind="links" title="Timeline" icon={CalendarDays} label="Timeline" column="max-w-[96rem]" tabs={LINKS} />
		</MemoryRouter>
	)
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe("ScreenHeader", () => {
	it("is the header alone at rest: the title as the page's heading, one row of tabs", () => {
		renderLinks("/app/timeline")
		expect(screen.getByRole("heading", { level: 1, name: "Timeline" })).toBeInTheDocument()
		// The pinned bar's tabs aren't mounted yet: one set of links, not two.
		expect(screen.getAllByRole("navigation", { name: "Timeline" })).toHaveLength(1)
		expect(document.querySelector("[data-screen-tabs]")?.childElementCount).toBe(0)
	})

	it("drops the heading on a page that draws its own", () => {
		renderLinks("/app/legend-races")
		expect(screen.queryByRole("heading", { level: 1 })).toBeNull()
		expect(screen.getByText("Timeline", { selector: "p" })).toBeInTheDocument()
	})

	it("pins the slim bar once the masthead has gone up under it, and drops it on the way back", () => {
		instantFrames()
		renderLinks("/app/legend-races")
		// Still in sight below the bar: the masthead is what shows.
		scrollHeaderTo(80)
		expect(screen.getAllByRole("navigation", { name: "Timeline" })).toHaveLength(1)
		// Its bottom (−60 + 120 = 60) is above the bar's line at 66.
		scrollHeaderTo(-60)
		expect(document.querySelector("[data-screen-tabs]")?.childElementCount).toBe(1)
		const [, pinned] = screen.getAllByRole("navigation", { name: "Timeline" })
		expect(within(pinned).getByRole("link", { name: "Legend Races" })).toHaveAttribute("aria-current", "page")
		scrollHeaderTo(0)
		expect(screen.getAllByRole("navigation", { name: "Timeline" })).toHaveLength(1)
	})

	it("never pins a second row while the header is itself the bar", () => {
		instantFrames()
		// The phone's shape: the stylesheet makes the header sticky.
		const real = window.getComputedStyle.bind(window)
		vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
			const style = real(element, pseudo)
			return element.hasAttribute("data-screen-head") ? ({ ...style, position: "sticky" } as CSSStyleDeclaration) : style
		})
		renderLinks("/app/timeline")
		// Stuck at the bar's line (66px), 44px tall: its bottom is on the line the
		// compact bar would show at, which is exactly when it must not.
		scrollHeaderTo(66)
		expect(screen.getAllByRole("navigation", { name: "Timeline" })).toHaveLength(1)
		expect(document.querySelector("[data-screen-tabs]")?.childElementCount).toBe(0)
		// The hover cards keep below it while it is the bar.
		expect(document.querySelector("[data-screen-head]")).toHaveAttribute("data-popup-top-bar")
	})

	it("is not a top bar for the hover cards while it is the masthead", () => {
		instantFrames()
		renderLinks("/app/timeline")
		scrollHeaderTo(80)
		expect(document.querySelector("[data-screen-head]")).not.toHaveAttribute("data-popup-top-bar")
	})

	it("has a plain marker at the top for Back to top, ahead of the header", () => {
		renderLinks("/app/timeline")
		const top = document.querySelector("[data-screen-top]")
		const head = document.querySelector("[data-screen-head]")
		expect(top).not.toBeNull()
		expect(top!.compareDocumentPosition(head!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
	})

	it("draws a page's views as tabs that report the one picked, its badge as a chip after the name", () => {
		const onSelect = vi.fn()
		render(
			<MemoryRouter>
				<ScreenHeader
					kind="buttons"
					title="Rankings"
					icon={ListOrdered}
					label="Rankings"
					column="max-w-[76rem]"
					tabs={[
						{ id: "guides", label: "Guides", icon: ListOrdered, badge: "51" },
						{ id: "players", label: "Players", icon: Users },
					]}
					active="guides"
					onSelect={onSelect}
				/>
			</MemoryRouter>
		)
		// The badge is decoration: the tab's name is its label alone.
		expect(screen.getByRole("tab", { name: "Guides", selected: true })).toHaveTextContent("51")
		fireEvent.click(screen.getByRole("tab", { name: "Players" }))
		expect(onSelect).toHaveBeenCalledWith("players")
	})
})

describe("ScreenHeader with pinTabsIn", () => {
	/** The header over a page whose band gives the tabs a box, `drawn` or not at this width. */
	function renderWithBand({ drawn = true } = {}) {
		const box = document.createElement("div")
		if (!drawn) box.style.display = "none"
		document.body.append(box)
		instantFrames()
		render(
			<MemoryRouter initialEntries={["/app/legend-races"]}>
				<ScreenHeader kind="links" title="Timeline" icon={CalendarDays} label="Timeline" column="max-w-[96rem]" tabs={LINKS} pinTabsIn={box} />
			</MemoryRouter>
		)
		return box
	}
	const live = () => [...document.querySelectorAll<HTMLElement>("nav:not([inert])")]

	afterEach(() => {
		document.body.replaceChildren()
	})

	it("hands its tabs to the page's band once it has gone, one live copy at a time", () => {
		const box = renderWithBand()
		// At rest the band only keeps their room: unseen, and out of reach.
		scrollHeaderTo(80)
		expect(live()).toHaveLength(1)
		expect(box.contains(live()[0])).toBe(false)
		expect(box.firstElementChild).toHaveAttribute("aria-hidden", "true")
		expect(box.firstElementChild).not.toBeVisible()

		scrollHeaderTo(-60)
		expect(live()).toHaveLength(1)
		expect(box.contains(live()[0])).toBe(true)
		expect(live()[0]).toBeVisible()
		expect(within(live()[0]).getByRole("link", { name: "Legend Races" })).toHaveAttribute("aria-current", "page")

		scrollHeaderTo(80)
		expect(box.contains(live()[0])).toBe(false)
	})

	it("waits until the whole header is under the line, since the band adds no height to it", () => {
		const box = renderWithBand()
		// 6px of it left below the line at 66.
		scrollHeaderTo(-48)
		expect(box.contains(live()[0])).toBe(false)
	})

	it("keeps them out of a band that doesn't pin at this width", () => {
		const box = renderWithBand({ drawn: false })
		scrollHeaderTo(-60)
		expect(live()).toHaveLength(1)
		expect(box.contains(live()[0])).toBe(false)
	})

	it("pins nothing of its own: no bar, and none of the scroll padding that goes with it", () => {
		renderWithBand()
		scrollHeaderTo(-60)
		expect(document.querySelector("[data-screen-tabs]")).toBeNull()
		expect(document.querySelector("[data-screen-head]")).not.toHaveAttribute("data-popup-top-bar")
	})
})
