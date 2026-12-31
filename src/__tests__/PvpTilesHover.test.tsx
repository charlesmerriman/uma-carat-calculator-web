import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { InlineNote, SkillCell, SkillChip, UmaTile } from "../components/pvp/PvpTiles"
import { SkillMentionsContext, UmaMentionsContext } from "../components/pvp/skillMentionsContext"
import { TAP_ATTRIBUTE } from "../utils/hoverCards"
import { clearCoursePins, setCourseMapOnPage, useCourseFocus, useLitSkills } from "../services/courseMapStore"
import type { PvpSkillRef } from "../types/pvpGuide"

/**
 * A [[mention]] inside a tile or chip that has a hover detail opens no popup
 * of its own: Tailwind's group-hover opened every popup nested in a hovered
 * tile at once (2026-11-02). The detail lists the mentioned skills at its
 * bottom instead. The first block counts the screen reader's copies (one
 * per tile, always in the DOM); the second drives the drawn popup, which is
 * a portal on <body> mounted only while open.
 */

/** The drawn popup: Floating UI's portal node on <body>, or null while closed. */
const drawnPopup = () => document.querySelector("[data-floating-ui-portal]")

const skill = (overrides: Partial<PvpSkillRef> = {}): PvpSkillRef => ({
	id: 1, name: "Dominator", description: "Decrease velocity of runners ahead.", image: null, rarity: 1, unique_of: null,
	version: "○ white", tier: 1, is_evolved: false, versions: [], ...overrides,
})

const ESCAPADES = skill({ id: 2, name: "564 Escapades", description: "Slightly increase velocity.", unique_of: "Gold Ship (Summer)" })
const MOXIE = skill({ id: 3, name: "Moxie", description: "Slightly reduce fatigue on an uphill." })
const MENTIONS: Record<string, PvpSkillRef> = { "564 escapades": ESCAPADES, moxie: MOXIE }

function inGuide(node: ReactNode) {
	const auth = { isLoggedIn: true, status: "ready", account: { guide_editor: false, oshi_uma_ids: [] } } as unknown as AuthContextType
	return (
		<AuthContext.Provider value={auth}>
			<SkillMentionsContext.Provider value={MENTIONS}>{node}</SkillMentionsContext.Provider>
		</AuthContext.Provider>
	)
}

describe("an evolved skill's name", () => {
	it("keeps the pink's own dark text, never the theme's light grey", () => {
		const evolved = skill({ id: 5, name: "Ravenous Beast", rarity: 6, is_evolved: true, unique_of: "Oguri Cap" })
		const { container } = render(inGuide(<><SkillCell skill={evolved} note="Take it" /><SkillChip skill={evolved} note="" /></>))
		const pinks = container.querySelectorAll(".skill-evolved")
		expect(pinks).toHaveLength(2)
		for (const pink of pinks) expect(pink.querySelector('[class*="text-gray"]')).toBeNull()
	})
})

describe("hover details in a guide", () => {
	it("gives a mention in plain text its own popup", () => {
		render(inGuide(<InlineNote text="Pair it with [[Moxie]]." />))
		expect(screen.getAllByRole("tooltip")).toHaveLength(1)
		expect(screen.getByRole("tooltip")).toHaveTextContent("Slightly reduce fatigue on an uphill.")
	})

	it("opens one popup for a chip whose note names a skill, and lists the skill at its bottom", () => {
		render(inGuide(<SkillChip skill={skill()} note="with [[564 Escapades]]" />))
		// The chip's own, and nothing from the mention on its face or in its detail.
		const [detail, ...others] = screen.getAllByRole("tooltip")
		expect(others).toHaveLength(0)
		expect(detail).toHaveTextContent("564 Escapades (Gold Ship (Summer))Slightly increase velocity.")
	})

	it("lists each skill an uma's note names once, in the note's order", () => {
		render(inGuide(
			<UmaTile uma={{ id: 9, name: "Oguri Cap (Christmas)", image: null }} stars={0} role="" note="Activate [[Moxie]] with [[564 Escapades]], then [[Moxie]] again" />
		))
		const [detail, ...others] = screen.getAllByRole("tooltip")
		expect(others).toHaveLength(0)
		expect(detail).toHaveTextContent("MoxieSlightly reduce fatigue on an uphill.564 Escapades (Gold Ship (Summer))Slightly increase velocity.")
		expect(detail.textContent?.match(/Slightly reduce fatigue/g)).toHaveLength(1)
	})

	it("frames an inherited copy's mention the way its chip is framed, and leaves a unique's plain", () => {
		const unique = skill({ id: 4, name: "Angling and Scheming", rarity: 3, unique_of: "Seiun Sky" })
		const copy = skill({ id: 5, name: "Angling and Scheming", is_inherited: true, unique_of: "Seiun Sky" })
		render(
			<SkillMentionsContext.Provider value={{ "angling and scheming": unique, "angling and scheming (inherited)": copy }}>
				<InlineNote text="[[Angling and Scheming]] or [[Angling and Scheming (inherited)]]" />
			</SkillMentionsContext.Provider>
		)
		const [first, second] = screen.getAllByRole("group", { name: "Angling and Scheming" })
		expect(first.className).toContain("border-gray-600")
		expect(second.className).toContain("border-step-up-border/70")
		expect(second.className).not.toContain("border-gray-600")
	})

	it("gives a guest the whole card on a chip, a deck cell and a mention (the owner, 2026-12-28)", () => {
		const gold = skill({
			id: 6, name: "Top Runner", game_id: 201271, rarity: 2, cost: 180, total_cost: 360,
			sources: { umas: [], uma_count: 0, cards: [{ id: 3, name: "Kitasan Black", source: "hint", on_global: true }], card_count: 1 },
		})
		// No AuthProvider: nobody is signed in.
		render(
			<MemoryRouter>
				<SkillMentionsContext.Provider value={{ "top runner": gold }}>
					<SkillChip skill={gold} note="" />
					<SkillCell skill={gold} note="" size="small" />
					<InlineNote text="Take [[Top Runner]]." />
				</SkillMentionsContext.Provider>
			</MemoryRouter>
		)
		const cards = screen.getAllByRole("tooltip")
		expect(cards).toHaveLength(3)
		for (const card of cards) {
			expect(card).toHaveTextContent("180 SP 360 total")
			expect(card).toHaveTextContent("Cards: Kitasan Black (hint)")
			expect(within(card).getByRole("link", { name: "Open Encyclopedia" })).toHaveAttribute("href", "/app/skills/201271")
		}
	})

	it("shows a keyboard where it is on the copy's link, with one link to stop at per card", async () => {
		const gold = skill({ id: 6, name: "Top Runner", game_id: 201271 })
		render(<MemoryRouter><SkillChip skill={gold} note="" /><button type="button">Next</button></MemoryRouter>)
		const user = userEvent.setup()
		const drawn = () => document.querySelectorAll('[aria-hidden="true"] a')

		await user.tab()
		expect(screen.getByRole("group", { name: "Top Runner" })).toHaveFocus()
		expect(drawn()).toHaveLength(1)
		expect(drawn()[0]).not.toHaveAttribute("data-focus-shown")

		// The focus is on the link a screen reader knows; the drawn one wears the ring.
		await user.tab()
		expect(screen.getByRole("link", { name: "Open Encyclopedia" })).toHaveFocus()
		expect(drawn()[0]).toHaveAttribute("data-focus-shown")
		expect(drawn()[0]).toHaveAttribute("tabindex", "-1")

		await user.tab()
		expect(screen.getByRole("button", { name: "Next" })).toHaveFocus()
		expect(document.querySelector("[data-focus-shown]")).toBeNull()
	})

	it("leaves out the skill a chip is about when its note names itself", () => {
		render(inGuide(<SkillChip skill={MOXIE} note="Take [[Moxie]] early" />))
		expect(screen.getByRole("tooltip").textContent?.match(/Slightly reduce fatigue/g)).toHaveLength(1)
	})
})

/** What the course map would light: the focus store's skill and owner. */
function FocusProbe() {
	const focus = useCourseFocus()
	return <output data-testid="focus">{focus ? `${focus.skillId}:${focus.owner?.name ?? ""}` : "none"}</output>
}

describe("an uma's tile and her unique", () => {
	it("lights her unique on the course map while hovered, naming it as the detail when she has no note", async () => {
		const user = userEvent.setup()
		const uma = { id: 9, name: "Maruzensky", image: null, unique: { id: 210, name: "Lead the Pack", image: null } }
		render(inGuide(<><UmaTile uma={uma} stars={0} role="" note="" /><FocusProbe /></>))
		expect(screen.getByRole("tooltip")).toHaveTextContent("Unique: Lead the Pack")
		expect(screen.getByTestId("focus")).toHaveTextContent("none")
		const tile = screen.getByRole("group", { name: "Maruzensky" })
		await user.hover(tile)
		await waitFor(() => expect(screen.getByTestId("focus")).toHaveTextContent("210:Maruzensky"))
		await user.unhover(tile)
		await waitFor(() => expect(screen.getByTestId("focus")).toHaveTextContent("none"))
	})

	it("lights a reader's skill cell on the course map while hovered, as the editor's chip does", async () => {
		const user = userEvent.setup()
		render(inGuide(<><SkillCell skill={skill({ id: 77 })} note="" /><FocusProbe /></>))
		const cell = screen.getByRole("group", { name: "Dominator" })
		await user.hover(cell)
		await waitFor(() => expect(screen.getByTestId("focus")).toHaveTextContent("77:"))
		await user.unhover(cell)
		await waitFor(() => expect(screen.getByTestId("focus")).toHaveTextContent("none"))
	})

	it("has no hover at all for an uma with neither a note nor a unique", () => {
		render(inGuide(<UmaTile uma={{ id: 9, name: "Oguri Cap", image: null }} stars={0} role="" note="" />))
		expect(screen.queryByRole("tooltip")).toBeNull()
	})
})

/** What the course map draws: each lit skill's id, with a * on a pinned one. */
function LitProbe() {
	const lit = useLitSkills()
	return <output data-testid="lit">{lit.map((entry) => `${entry.skill.skillId}${entry.pinned ? "*" : ""}`).join(",") || "none"}</output>
}

describe("pinning a skill from the guide (owner, 2026-11-28)", () => {
	afterEach(() => act(() => {
		clearCoursePins()
		setCourseMapOnPage(false)
	}))

	it("pins nothing on a page with no course map", async () => {
		const user = userEvent.setup()
		render(inGuide(<><SkillChip skill={skill({ id: 77 })} note="" /><LitProbe /></>))
		const chip = screen.getByRole("group", { name: "Dominator" })
		expect(chip.className).not.toContain("cursor-pointer")
		await user.click(chip)
		await user.unhover(chip)
		await waitFor(() => expect(screen.getByTestId("lit")).toHaveTextContent("none"))
	})

	it("keeps a clicked chip lit after the pointer leaves, outlined, until a second click", async () => {
		const user = userEvent.setup()
		act(() => setCourseMapOnPage(true))
		render(inGuide(<><SkillChip skill={skill({ id: 77 })} note="" /><LitProbe /></>))
		const chip = screen.getByRole("group", { name: "Dominator" })
		const face = chip.firstElementChild as HTMLElement
		expect(face.className).not.toContain("outline-2")

		await user.click(chip)
		await user.unhover(chip)
		await waitFor(() => expect(drawnPopup()).toBeNull())
		expect(screen.getByTestId("lit")).toHaveTextContent("77*")
		expect(face.className).toContain("outline-2")

		await user.click(chip)
		await user.unhover(chip)
		await waitFor(() => expect(screen.getByTestId("lit")).toHaveTextContent("none"))
		expect(face.className).not.toContain("outline-2")
	})

	it("outlines every drawing of the pinned skill, and pins two to compare", async () => {
		const user = userEvent.setup()
		act(() => setCourseMapOnPage(true))
		render(inGuide(
			<>
				<SkillChip skill={skill({ id: 77 })} note="" />
				<SkillCell skill={skill({ id: 77, name: "Dominator" })} note="" />
				<SkillChip skill={MOXIE} note="" />
				<LitProbe />
			</>
		))
		const [chip, cell] = screen.getAllByRole("group", { name: "Dominator" })
		await user.click(chip)
		expect((cell.firstElementChild as HTMLElement).className).toContain("outline-2")
		await user.click(screen.getByRole("group", { name: "Moxie" }))
		expect(screen.getByTestId("lit")).toHaveTextContent("77*,3*")
	})

	it("pins from the keyboard with Enter", async () => {
		const user = userEvent.setup()
		act(() => setCourseMapOnPage(true))
		render(inGuide(<><SkillChip skill={skill({ id: 77 })} note="" /><LitProbe /></>))
		screen.getByRole("group", { name: "Dominator" }).focus()
		await user.keyboard("{Enter}")
		expect(screen.getByTestId("lit")).toHaveTextContent("77*")
	})
})

describe("the drawn popup", () => {
	it("opens on <body> on hover, outside the tile's own box, and closes when the pointer leaves", async () => {
		const user = userEvent.setup()
		render(inGuide(<SkillChip skill={skill()} note="" />))
		const chip = screen.getByRole("group", { name: "Dominator" })
		expect(drawnPopup()).toBeNull()

		await user.hover(chip)
		await waitFor(() => expect(drawnPopup()).toHaveTextContent("Decrease velocity of runners ahead."))
		// Outside the chip, so no column or card box above it can clip or cover it.
		expect(chip.contains(drawnPopup())).toBe(false)

		await user.unhover(chip)
		await waitFor(() => expect(drawnPopup()).toBeNull())
	})

	// The course map scrolls the page by itself to keep a lit skill's tile under
	// the pointer when the map above changes height. Closing on ANY scroll shut
	// the card a moment after it opened, round and round (the owner, 2026-11-25,
	// on v2.25). It closes only when the scroll carries its tile out from under
	// the pointer.
	it("stays open through a scroll that leaves its tile under the pointer, and closes when the tile moves away", async () => {
		const user = userEvent.setup()
		render(inGuide(<SkillChip skill={skill()} note="" />))
		const chip = screen.getByRole("group", { name: "Dominator" })
		await user.hover(chip)
		await waitFor(() => expect(drawnPopup()).not.toBeNull())

		// jsdom has no elementFromPoint: what the pointer is over, set per step.
		const under = vi.fn<(x: number, y: number) => Element | null>(() => chip)
		Object.defineProperty(document, "elementFromPoint", { value: under, configurable: true })
		try {
			window.dispatchEvent(new Event("scroll"))
			await new Promise((resolve) => setTimeout(resolve, 50))
			expect(drawnPopup()).not.toBeNull()

			under.mockReturnValue(document.body)
			window.dispatchEvent(new Event("scroll"))
			await waitFor(() => expect(drawnPopup()).toBeNull())
		} finally {
			delete (document as { elementFromPoint?: unknown }).elementFromPoint
		}
	})

	it("opens on a tap on a touch screen, and Escape closes it", async () => {
		const user = userEvent.setup()
		render(inGuide(<InlineNote text="Pair it with [[Moxie]]." />))
		const mention = screen.getByRole("group", { name: "Moxie" })

		await user.pointer({ keys: "[TouchA]", target: mention })
		await waitFor(() => expect(drawnPopup()).toHaveTextContent("Slightly reduce fatigue on an uphill."))

		await user.keyboard("{Escape}")
		await waitFor(() => expect(drawnPopup()).toBeNull())
	})

	// A skill's card taller than the free room ran off the window with
	// nothing to scroll it (the team, 2026-12-15). Every card scrolls inside
	// itself and takes the pointer, whether hover or a finger opened it, so
	// the wheel or the swipe reaches it (owner, 2026-12-16).
	it("scrolls inside itself, and takes the pointer however it opened", async () => {
		const user = userEvent.setup()
		render(inGuide(<SkillChip skill={skill()} note="" />))
		const chip = screen.getByRole("group", { name: "Dominator" })

		await user.hover(chip)
		await waitFor(() => expect(drawnPopup()).not.toBeNull())
		// The portal's root holds the popup's own box.
		expect(drawnPopup()?.firstElementChild).toHaveClass("overflow-y-auto")
		expect(drawnPopup()?.firstElementChild).not.toHaveClass("pointer-events-none")
		await user.unhover(chip)
		await waitFor(() => expect(drawnPopup()).toBeNull())

		await user.pointer({ keys: "[TouchA]", target: chip })
		await waitFor(() => expect(drawnPopup()).not.toBeNull())
		expect(drawnPopup()?.firstElementChild).toHaveClass("overflow-y-auto")
		expect(drawnPopup()?.firstElementChild).not.toHaveClass("pointer-events-none")
	})
})

describe("an uma mention in a guide", () => {
	it("asks the hover layer for her card on a tap, since a tap has no link to follow (the team, 2026-11-26)", () => {
		render(inGuide(
			<UmaMentionsContext.Provider value={{ "oguri cap": { id: 9, name: "Oguri Cap", portrait: null } }}>
				<InlineNote text="Watch out for ((Oguri Cap))." />
			</UmaMentionsContext.Provider>
		))
		const picture = screen.getByRole("img", { name: "Oguri Cap" })
		expect(picture).toHaveAttribute("data-hover-card", "uma:9")
		expect(picture).toHaveAttribute(TAP_ATTRIBUTE, "on")
	})
})
