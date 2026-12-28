/**
 * A note with formatting: how it is drawn (notes/PlayerNote.tsx) and how the
 * box writes it (carat-calculator/BannerNote.tsx). BannerNote.test.tsx keeps
 * the box's older promises: when it commits, and what.
 */

import { fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { BannerNoteButton, BannerNoteEditor } from "../components/carat-calculator/BannerNote"
import { NoteMentions, PlayerNote } from "../components/notes/PlayerNote"
import { FREE_NOTE_LENGTH } from "../hooks/useNoteLimit"
import { resetSkillListForTests } from "../services/skillsFetchCalls"
import type { PvpCatalogueState } from "../hooks/usePvpCatalogue"
import type { CatalogueSkill, CatalogueUma, PvpCatalogue } from "../types/pvpTeam"
import { TestQueryProvider } from "../test/TestQueryProvider"

const uma = (id: number, name: string) => ({ id, name, image: null, portrait: `/media/umas/${id}.png`, skills: [] }) as unknown as CatalogueUma
const skill = (id: number, name: string) =>
	({ id, name, description: `${name} does a thing.`, image: null, rarity: 1, tier: 1, group_id: id, cost: 100, version: "" }) as CatalogueSkill
const CATALOGUE = {
	umas: [uma(41, "Mr. C.B."), uma(42, "Oguri Cap"), uma(43, "Oguri Cap (Christmas)")],
	support_cards: [],
	skills: [skill(1, "Encroaching Shadow"), skill(2, "Concentration")],
} as unknown as PvpCatalogue
const READY: PvpCatalogueState = { status: "ready", catalogue: CATALOGUE, umasById: new Map(), cardsById: new Map(), skillsById: new Map() }

// As the real hook: nothing is fetched until a caller asks.
const { asked } = vi.hoisted(() => ({ asked: vi.fn() }))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: (enabled = true) => {
		asked(enabled)
		return enabled ? READY : { status: "loading" }
	},
}))

// The full list (GET /skills): the skills the catalogue leaves out, and a skill's whole page.
// Faked at the network: the test setup has already loaded the real module.
const loadSkillList = vi.fn()
const fetchSkillDetail = vi.fn()
const EVOLVED = {
	id: 90, game_id: 107601111, name: "Open All the Buds", image: null, rarity: 6, tier: 1, group_id: 10760111, version: "evolved",
	is_evolved: true, availability: "announced", uses_translation: false, cost: null, type: "speed", other_names: ["Full Bloom"],
	tags: [], owners: ["Sakura Laurel"], owner_umas: [], pair: null,
}

beforeEach(() => {
	asked.mockClear()
	resetSkillListForTests()
	loadSkillList.mockReset().mockReturnValue([EVOLVED])
	fetchSkillDetail.mockReset().mockReturnValue(null)
	vi.stubGlobal("fetch", vi.fn(async (input: string) => {
		const one = /\/skills\/(\d+)$/.exec(input)
		const body = one ? fetchSkillDetail(Number(one[1])) : loadSkillList()
		return new Response(JSON.stringify(body), { status: body ? 200 : 404 })
	}))
})

const show = (children: ReactNode) =>
	render(
		<TestQueryProvider>
			<MemoryRouter>{children}</MemoryRouter>
		</TestQueryProvider>
	)
const showNote = (text: string) =>
	show(
		<NoteMentions texts={[text]}>
			<p data-testid="note">
				<PlayerNote text={text} />
			</p>
		</NoteMentions>
	)

describe("PlayerNote", () => {
	it("draws bold, italic and the guide's red", () => {
		showNote("**Ace** or *maybe* ==Must have==")
		expect(screen.getByText("Ace").closest("strong")).not.toBeNull()
		expect(screen.getByText("maybe").closest("em")).not.toBeNull()
		expect(screen.getByText("Must have").closest("mark")).not.toBeNull()
		expect(screen.getByTestId("note")).toHaveTextContent("Ace or maybe Must have")
	})

	it("draws a skill as the guide's chip and an uma as her face, both with their popups", () => {
		showNote("Take [[encroaching shadow]] on ((Oguri Cap (Christmas)))")
		expect(screen.getByRole("group", { name: "Encroaching Shadow" })).toBeInTheDocument()
		// The attribute HoverCardLayer opens her card from.
		expect(screen.getByRole("img", { name: "Oguri Cap (Christmas)" })).toHaveAttribute("data-hover-card", "uma:43")
	})

	it("draws an evolved skill, which only the full list has, on the pink", async () => {
		showNote("Her [[open all the buds]] over [[Concentration]]")
		expect(await screen.findByRole("group", { name: "Open All the Buds" })).toHaveClass("skill-evolved")
		expect(screen.getByRole("group", { name: "Concentration" })).toBeInTheDocument()
	})

	it("asks for the full list only when the catalogue lacks a name", () => {
		showNote("[[Concentration]] on ((Oguri Cap))")
		expect(loadSkillList).not.toHaveBeenCalled()
	})

	it("opens the whole card on a skill, not the short one, without early access", async () => {
		fetchSkillDetail.mockReturnValue({
			...EVOLVED, description: "Raises velocity.", total_cost: null, versions: [], pair: null,
			readable: { wit_check: false, slots: [{ after: { all: [], any: [] }, when: { all: [{ text: "Mid-race", raw: false }], any: [] }, effects: [{ text: "Velocity +0.45", raw: false }], duration: null, cooldown: null }] },
			sources: { umas: [], cards: [] },
		})
		showNote("[[Open All the Buds]]")
		await userEvent.hover(await screen.findByRole("group", { name: "Open All the Buds" }))
		expect(await screen.findByText("Velocity +0.45")).toBeInTheDocument()
		expect(fetchSkillDetail).toHaveBeenCalledExactlyOnceWith(107601111)
	})

	it("shows a name nobody knows as plain text", () => {
		showNote("[[No Such Skill]] ((maybe)) [[constructor]] ((__proto__))")
		expect(screen.getByTestId("note")).toHaveTextContent("No Such Skill ((maybe)) constructor ((__proto__))")
		expect(screen.queryByRole("group")).toBeNull()
		expect(screen.queryByRole("img")).toBeNull()
	})

	it("never makes a link, a picture or HTML out of a player's text", () => {
		const note = "[x](https://example.com) [y](javascript:alert(1)) ![z](https://example.com/z.png) <img src=x onerror=alert(1)> <a href='/x'>w</a> https://example.com"
		showNote(note)
		const drawn = screen.getByTestId("note")
		expect(drawn.querySelector("a, img, script")).toBeNull()
		expect(drawn).toHaveTextContent(note)
	})

	it("asks for the catalogue only when a note names somebody", () => {
		const { unmount } = showNote("**plain** words")
		expect(asked).not.toHaveBeenCalledWith(true)
		unmount()
		showNote("((Oguri Cap))")
		expect(asked).toHaveBeenCalledWith(true)
	})

	it("draws a mention as its name where nobody looks names up (a picture)", () => {
		show(<p data-testid="note"><PlayerNote text="[[Concentration]] and ((Oguri Cap))" /></p>)
		expect(screen.getByTestId("note")).toHaveTextContent("Concentration and Oguri Cap")
	})
})

describe("the note box's tools", () => {
	const box = () => screen.getByLabelText<HTMLTextAreaElement>("Note for Mr. C.B.")
	const open = (note = "", onCommit = vi.fn()) => {
		show(<BannerNoteEditor note={note} bannerName="Mr. C.B." onCommit={onCommit} />)
		return onCommit
	}
	const select = (start: number, end: number) => {
		box().focus()
		box().setSelectionRange(start, end)
	}

	it("puts marks round what is selected, each line and never its end spaces, and saves only once left", async () => {
		const onCommit = open("one two \nthree")
		select(4, 14)
		await userEvent.click(screen.getByRole("button", { name: "Bold" }))
		expect(box()).toHaveValue("one **two** \n**three**")
		// Still in the box, so nothing was saved yet.
		expect(box()).toHaveFocus()
		expect(onCommit).not.toHaveBeenCalled()
		fireEvent.blur(box())
		expect(onCommit).toHaveBeenCalledExactlyOnceWith("one **two** \n**three**")
	})

	it("offers the names once one is being typed, and Enter takes the first", async () => {
		open()
		await userEvent.type(box(), "Take ")
		expect(asked).not.toHaveBeenCalledWith(true)
		await userEvent.type(box(), "[[[[encro")
		expect(within(screen.getByRole("listbox", { name: "Skill names" })).getAllByRole("option")).toHaveLength(1)
		await userEvent.keyboard("{Enter}")
		expect(box()).toHaveValue("Take [[Encroaching Shadow]]")
		expect(screen.queryByRole("listbox")).toBeNull()
		// With no list open, Enter is a new line and Tab leaves, as before.
		await userEvent.keyboard("{Enter}next")
		expect(box()).toHaveValue("Take [[Encroaching Shadow]]\nnext")
		await userEvent.tab()
		expect(box()).not.toHaveFocus()
	})

	it("offers an evolved skill, by any of its names", async () => {
		open()
		await userEvent.type(box(), "[[[[full bloom")
		await screen.findByRole("option", { name: /Open All the Buds/ })
		await userEvent.keyboard("{Enter}")
		expect(box()).toHaveValue("[[Open All the Buds]]")
	})

	it("opens the uma list from its button", async () => {
		open("Run ")
		select(4, 4)
		await userEvent.click(screen.getByRole("button", { name: "Uma mention" }))
		expect(box()).toHaveValue("Run ((")
		fireEvent.mouseDown(within(await screen.findByRole("listbox", { name: "Uma names" })).getByText("Oguri Cap"))
		expect(box()).toHaveValue("Run ((Oguri Cap))")
	})

	// The phone's banner card and a campaign's card clip: a floating list there
	// is cut off, and showing it slid the card's insides out of sight (WebKit).
	it.each([
		["takes its own space in a card that clips", false],
		["floats in the desktop drawer, which must not grow", true],
	])("the list of names %s", async (_name, fill) => {
		show(<BannerNoteEditor note="" bannerName="Mr. C.B." onCommit={vi.fn()} fill={fill} />)
		await userEvent.type(box(), "((o")
		expect(screen.getByRole("listbox").classList.contains("absolute")).toBe(fill)
	})

	it("brings the list above the phone's keyboard, also when the keyboard comes up after it", async () => {
		const shown = vi.fn()
		const visible = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 })
		vi.stubGlobal("visualViewport", visible)
		vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800)
		vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function (this: HTMLElement) {
			shown(this.style.scrollMarginBottom)
		})
		open()
		await userEvent.type(box(), "((o")
		expect(shown).toHaveBeenLastCalledWith("0px")
		visible.height = 460
		visible.dispatchEvent(new Event("resize"))
		expect(shown).toHaveBeenLastCalledWith("340px")
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it("never lets a tool take the note past the limit, which the save would leave out", async () => {
		const full = "x".repeat(FREE_NOTE_LENGTH - 2)
		open(full)
		select(0, 5)
		await userEvent.click(screen.getByRole("button", { name: "Bold" }))
		expect(box()).toHaveValue(full)
	})

	it("Preview draws the note in the box's place, and saves it on the way", async () => {
		const onCommit = open("")
		await userEvent.type(box(), "**Ace**")
		await userEvent.click(screen.getByRole("button", { name: "Preview" }))
		expect(onCommit).toHaveBeenCalledExactlyOnceWith("**Ace**")
		expect(screen.queryByLabelText("Note for Mr. C.B.")).toBeNull()
		expect(screen.getByText("Ace").closest("strong")).not.toBeNull()
		await userEvent.click(screen.getByRole("button", { name: "Back to editing" }))
		expect(box()).toHaveValue("**Ace**")
	})

	it("has a help window whose examples are drawn as a note draws them", async () => {
		open()
		await userEvent.click(screen.getByRole("button", { name: "Formatting help" }))
		const help = screen.getByRole("dialog", { name: "Formatting help" })
		expect(within(help).getByText("[[Concentration]]")).toBeInTheDocument()
		expect(within(help).getByRole("group", { name: "Concentration" })).toBeInTheDocument()
		expect(within(help).getByRole("img", { name: "Oguri Cap (Christmas)" })).toBeInTheDocument()
		expect(within(help).getByText("bold").closest("strong")).not.toBeNull()
	})
})

it("the row's button reads the note without its marks", () => {
	render(<BannerNoteButton note="**Ace** with [[Concentration]]" open={false} onToggle={vi.fn()} className="" />)
	expect(screen.getByRole("button")).toHaveAttribute("title", "Ace with Concentration")
})
