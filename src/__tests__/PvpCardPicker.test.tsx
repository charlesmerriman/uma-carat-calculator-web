import { cleanup, fireEvent, render as renderBare, screen, within } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { PvpCardPicker } from "../components/pvp/PvpCardPicker"
import type { CatalogueSkill, CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"

/**
 * The team builder's picker: search by name or skill, skill chips that pin,
 * the aptitude badges, the guide's ring, and blocked tiles that stay visible.
 */

/** The picker asks for the cards' effects, so it needs a query client. */
const render = (ui: ReactElement) => renderBare(ui, { wrapper: TestQueryProvider })

const skill = (id: number, name: string): CatalogueSkill => ({
	id, name, description: `${name} does a thing.`, image: null, rarity: 1, tier: 1, group_id: null, cost: null,
})
const SKILLS = new Map([skill(1, "Lead the Pack"), skill(2, "Groundwork"), skill(3, "Leader's Pride")].map((s) => [s.id, s]))

const card = (id: number, name: string, skills: number[], card_type = "speed", rarity: number | null = 3): CatalogueSupportCard => ({
	id, name, image: null, card_type, rarity, title: "", skills: skills.map((s) => ({ skill: s, source: "hint" })),
})
const CARDS = [
	card(10, "Fine Motion", [2], "wit"),
	card(11, "Kitasan Black", [1, 2]),
	card(12, "Super Creek", [3], "stamina", 2),
]

const apt = (front: number, medium: number) => ({
	turf: 8, dirt: 1, short: 3, mile: 6, medium, long: 4, front, pace: 5, late: 2, end: 1,
})
const uma = (id: number, name: string, front: number, medium: number): CatalogueUma => ({
	id, name, image: null, portrait: null, rarity: 3, running_style: 1, character_id: id, is_variant: false,
	apt: apt(front, medium), skills: [],
})

const COURSE = { surface_type: "Turf", distance: "Medium", length: "2000" }

function renderSupportPicker(props: Partial<Parameters<typeof PvpCardPicker>[0]> = {}) {
	const onPick = vi.fn()
	render(
		<PvpCardPicker
			pool="support"
			items={CARDS}
			title="Card 1 for Maruzensky"
			skillsById={SKILLS}
			event={COURSE}
			style="front"
			recommended={new Set()}
			blockReason={() => null}
			selectedId={null}
			onPick={onPick}
			onClose={() => {}}
			{...(props as object)}
		/>
	)
	return { onPick }
}

const tileNames = () =>
	within(screen.getByRole("dialog"))
		.getAllByRole("listitem")
		.map((item) => item.querySelector("button span.line-clamp-2")?.textContent)
		// The active filters are list items too.
		.filter((name) => name !== undefined)

describe("PvpCardPicker", () => {
	it("finds cards by a skill they teach and offers the skill as a chip", () => {
		renderSupportPicker()
		fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "lead" } })
		expect(tileNames()).toEqual(["Kitasan Black", "Super Creek"])
		const chips = within(screen.getByRole("group", { name: "Has skill" }))
		expect(chips.getAllByRole("button").map((chip) => chip.textContent)).toEqual(["Lead the Pack", "Leader's Pride"])
	})

	it("pins a chip as a filter that outlasts the search", () => {
		renderSupportPicker()
		fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "ground" } })
		fireEvent.click(screen.getByRole("button", { name: "Groundwork" }))
		fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "" } })
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black"])
		expect(screen.getByRole("button", { name: "Groundwork" })).toHaveAttribute("aria-pressed", "true")
	})

	it("draws a tile's extra beside its button, with the reason under it, and hands the foot what is listed", () => {
		const onChip = vi.fn()
		const { onPick } = renderSupportPicker({
			tileExtra: (id: number) => <button type="button" onClick={onChip}>{`Extra ${id}`}</button>,
			blockReason: (id: number) => (id === 12 ? "Already in this deck" : null),
			foot: (shown: number[]) => `Listed: ${shown.join(", ")}`,
		} as object)
		// A press on the extra is its own, on a blocked tile too.
		fireEvent.click(screen.getByRole("button", { name: "Extra 10" }))
		fireEvent.click(screen.getByRole("button", { name: "Extra 12" }))
		expect(onChip).toHaveBeenCalledTimes(2)
		expect(onPick).not.toHaveBeenCalled()
		const blocked = screen.getByRole("button", { name: "Super Creek" })
		expect(blocked).toBeDisabled()
		expect(blocked).toHaveAccessibleDescription("Already in this deck")
		fireEvent.click(screen.getByRole("button", { name: "Fine Motion" }))
		expect(onPick).toHaveBeenCalledWith(10, undefined)
		expect(screen.getByText("Listed: 10, 11, 12")).toBeInTheDocument()
	})

	it("keeps a tile whole inside its button when nothing is added to it", () => {
		renderSupportPicker({ blockReason: (id: number) => (id === 12 ? "Already in this deck" : null) })
		const blocked = screen.getByRole("button", { name: /Super Creek/ })
		expect(within(blocked).getByText("Already in this deck")).toBeInTheDocument()
		expect(blocked.parentElement?.children).toHaveLength(1)
	})

	it("treats a white's ○ and ◎ as one skill, and keeps its gold apart", () => {
		// A green skill's family as the game files it. No card teaches the ◎,
		// which is the version the guides recommend.
		const green = (id: number, name: string, rarity: number, tier: number): CatalogueSkill => ({
			id, name, description: "", image: null, rarity, tier, group_id: 20001, cost: null,
		})
		const skills = new Map([
			green(20, "Right-Handed ○", 1, 1),
			green(21, "Right-Handed ◎", 1, 2),
			green(22, "Right-Handed Demon", 2, 3),
			green(23, "Right-Handed ×", 1, -1),
		].map((s) => [s.id, s]))
		renderSupportPicker({
			skillsById: skills,
			items: [card(30, "Fine Motion", [20]), card(31, "Kitasan Black", [21]), card(32, "Super Creek", [22])],
		})
		const search = screen.getByRole("searchbox", { name: "Search" })

		fireEvent.change(search, { target: { value: "Right-Handed ◎" } })
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black"])
		fireEvent.change(search, { target: { value: "Right-Handed Demon" } })
		expect(tileNames()).toEqual(["Super Creek"])

		// A pinned ○ is met by a card teaching the ◎ too, and the gold stays out.
		fireEvent.change(search, { target: { value: "Right-Handed ○" } })
		fireEvent.click(screen.getByRole("button", { name: "Right-Handed ○" }))
		fireEvent.change(search, { target: { value: "" } })
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black"])
	})

	it("filters by card type", () => {
		renderSupportPicker()
		fireEvent.click(within(screen.getByRole("group", { name: "Card type" })).getByRole("button", { name: "Stamina" }))
		expect(tileNames()).toEqual(["Super Creek"])
	})

	it("filters by rarity, starting on All", () => {
		renderSupportPicker({ items: [...CARDS, card(13, "Sakura Bakushin O", [], "speed", 1), card(14, "No Rarity Yet", [], "speed", null)] })
		const rarity = within(screen.getByRole("group", { name: "Rarity" }))
		expect(rarity.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true")
		expect(tileNames()).toHaveLength(5)
		fireEvent.click(rarity.getByRole("button", { name: "SR" }))
		expect(tileNames()).toEqual(["Super Creek"])
		// Several at once; a second press takes one off again.
		fireEvent.click(rarity.getByRole("button", { name: "R" }))
		expect(tileNames()).toEqual(["Super Creek", "Sakura Bakushin O"])
		fireEvent.click(rarity.getByRole("button", { name: "SR" }))
		expect(tileNames()).toEqual(["Sakura Bakushin O"])
		fireEvent.click(rarity.getByRole("button", { name: "R" }))
		// A card with no rarity reads as SSR.
		fireEvent.click(rarity.getByRole("button", { name: "SSR" }))
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black", "No Rarity Yet"])
		expect(rarity.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false")
		fireEvent.click(rarity.getByRole("button", { name: "All" }))
		expect(tileNames()).toHaveLength(5)
	})

	it("says the filters, not the search, emptied the grid", () => {
		renderSupportPicker()
		fireEvent.click(within(screen.getByRole("group", { name: "Rarity" })).getByRole("button", { name: "R" }))
		expect(screen.getByText("Nothing matches these filters.")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Reset filters" }))
		expect(tileNames()).toHaveLength(3)
	})

	it("keeps the card filters off the umas when a skill search switches tabs", () => {
		const shared = {
			title: "Find", skillsById: SKILLS, event: COURSE, style: "front" as const, recommended: new Set<number>(),
			blockReason: () => null, selectedId: null, onPick: () => {}, onClose: () => {},
		}
		const { rerender } = render(<PvpCardPicker {...shared} pool="support" items={CARDS} />)
		fireEvent.click(within(screen.getByRole("group", { name: "Rarity" })).getByRole("button", { name: "SR" }))
		fireEvent.click(within(screen.getByRole("group", { name: "Card type" })).getByRole("button", { name: "Stamina" }))
		rerender(<PvpCardPicker {...shared} pool="uma" items={[uma(1, "Maruzensky", 8, 7)]} />)
		expect(tileNames()).toEqual(["Maruzensky"])
		// Back on the cards, both are still set.
		rerender(<PvpCardPicker {...shared} pool="support" items={CARDS} />)
		expect(tileNames()).toEqual(["Super Creek"])
		expect(within(screen.getByRole("group", { name: "Rarity" })).getByRole("button", { name: "SR" })).toHaveAttribute("aria-pressed", "true")
	})

	it("rings the guide's picks, puts them first, and can show them alone", () => {
		renderSupportPicker({ recommended: new Set([12]) })
		expect(tileNames()[0]).toBe("Super Creek")
		expect(screen.getAllByText("Recommended by the guide")).toHaveLength(1)
		expect(screen.getByTitle("Super Creek: recommended by the guide")).toHaveClass("ring-recommended")
		fireEvent.click(screen.getByRole("button", { name: /Recommended only/ }))
		expect(tileNames()).toEqual(["Super Creek"])
	})

	it("with no style yet, shows every style's picks a section each, and picks with that style", () => {
		const onPick = vi.fn()
		render(
			<PvpCardPicker
				pool="uma"
				items={[uma(1, "Maruzensky", 8, 7), uma(2, "Oguri Cap", 5, 8), uma(3, "Gold Ship", 1, 6)]}
				title="Uma 3"
				skillsById={SKILLS}
				event={COURSE}
				style={null}
				recommended={new Set([1, 2])}
				recommendedByStyle={[
					{ style: "front", ids: new Set([1]) },
					{ style: "pace", ids: new Set([1, 2]) },
				]}
				blockReason={() => null}
				selectedId={null}
				onPick={onPick}
				onClose={() => {}}
			/>
		)
		// Off: one grid, every uma.
		expect(tileNames()).toEqual(["Maruzensky", "Oguri Cap", "Gold Ship"])
		fireEvent.click(screen.getByRole("button", { name: /Recommended only/ }))
		const front = within(screen.getByRole("region", { name: "Recommended for Front" }))
		const pace = within(screen.getByRole("region", { name: "Recommended for Pace" }))
		expect(front.getAllByRole("button").map((tile) => tile.textContent)).toEqual([expect.stringContaining("Maruzensky")])
		expect(pace.getAllByRole("button")).toHaveLength(2)
		fireEvent.click(pace.getByTitle("Maruzensky: recommended by the guide"))
		expect(onPick).toHaveBeenCalledWith(1, "pace")
	})

	it("offers no Recommended only without a guide's picks", () => {
		renderSupportPicker({})
		expect(screen.queryByRole("button", { name: /Recommended only/ })).toBeNull()
	})

	it("keeps a blocked card in the grid, disabled, with the reason", () => {
		const { onPick } = renderSupportPicker({ blockReason: (id: number) => (id === 11 ? "Already in this deck" : null) })
		const blocked = screen.getByTitle("Already in this deck")
		expect(blocked).toBeDisabled()
		fireEvent.click(blocked)
		expect(onPick).not.toHaveBeenCalled()
		fireEvent.click(screen.getByTitle("Fine Motion"))
		expect(onPick).toHaveBeenCalledWith(10, undefined)
	})

	it("badges umas with the race's surface, distance and style letters", () => {
		render(
			<PvpCardPicker
				pool="uma"
				items={[uma(1, "Maruzensky", 8, 7)]}
				title="Uma 1"
				skillsById={SKILLS}
				event={COURSE}
				style="front"
				recommended={new Set()}
				blockReason={() => null}
				selectedId={null}
				onPick={() => {}}
				onClose={() => {}}
			/>
		)
		const badges = screen.getByLabelText("Aptitudes for this race")
		expect([...badges.children].map((badge) => `${badge.getAttribute("title")} ${badge.textContent}`)).toEqual([
			"Turf S",
			"Medium A",
			"Front S",
		])
	})

	it("closes on Escape", () => {
		const onClose = vi.fn()
		renderSupportPicker({ onClose })
		fireEvent.keyDown(window, { key: "Escape" })
		expect(onClose).toHaveBeenCalled()
	})

	it("starts with a skill search already typed, from the skills panel", () => {
		renderSupportPicker({ initialSearch: "Groundwork" })
		expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("Groundwork")
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black"])
	})

	it("sorts what can't be picked last and notes what lands mid-event", () => {
		renderSupportPicker({
			blockReason: (id: number) => (id === 10 ? "Out 2026/12/1, after this event" : null),
			noteFor: (id: number) => (id === 12 ? "Out 2026/11/5, during this event" : null),
		})
		expect(tileNames()).toEqual(["Kitasan Black", "Super Creek", "Fine Motion"])
		expect(screen.getByText("Out 2026/11/5, during this event")).toBeInTheDocument()
		expect(screen.getByTitle("Out 2026/12/1, after this event")).toBeDisabled()
	})
})

describe("the Owned filter (the player's Collection)", () => {
	const owned = { ids: new Set([11]), limitBreaks: new Map([[11, 4]]) }

	it("shows only owned cards by default, with their limit break, and everything once switched off", () => {
		renderSupportPicker({ owned })
		expect(tileNames()).toEqual(["Kitasan Black"])
		expect(within(screen.getByRole("dialog")).getByText("In your collection, MLB")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: /Owned only/ }))
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black", "Super Creek"])
	})

	it("starts Compare on every card, owned or not, and draws no placeholder switch for a list without one", () => {
		const owned = { ids: new Set([11]), limitBreaks: new Map([[11, 2]]) }
		renderSupportPicker({ owned, place: "compare" })
		expect(tileNames()).toHaveLength(3)
		expect(screen.getByRole("button", { name: "Owned only" })).toHaveAttribute("aria-pressed", "false")
		expect(screen.queryByRole("button", { name: "Placeholder" })).toBeNull()
	})

	it("keeps placeholders under their own switch, out of All, and never behind Owned only", () => {
		const anySpeed = { ...card(40, "Your best SSR Speed card", [], "speed"), placeholder: true }
		const anyWit = { ...card(41, "Your best SR Wit card", [], "wit", 2), placeholder: true }
		renderSupportPicker({ owned, items: [anySpeed, anyWit, ...CARDS] })
		expect(tileNames()).toEqual(["Kitasan Black"])
		fireEvent.click(screen.getByRole("button", { name: /Owned only/ }))
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black", "Super Creek"])
		fireEvent.click(screen.getByRole("button", { name: "SSR" }))
		expect(tileNames()).not.toContain("Your best SSR Speed card")
		const placeholder = screen.getByRole("button", { name: "Placeholder" })
		fireEvent.click(placeholder)
		expect(placeholder).toHaveAttribute("aria-pressed", "true")
		expect(tileNames()).toEqual(["Your best SSR Speed card", "Your best SR Wit card"])
		// The type chips still narrow them; Owned only never hides them.
		fireEvent.click(screen.getByRole("button", { name: /Owned only/ }))
		fireEvent.click(screen.getByRole("button", { name: "Wit" }))
		expect(tileNames()).toEqual(["Your best SR Wit card"])
		// A second click goes back to All.
		fireEvent.click(placeholder)
		expect(within(screen.getByRole("group", { name: "Rarity" })).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true")
	})

	it("starts switched off when nothing is owned", () => {
		renderSupportPicker({ owned: { ids: new Set(), limitBreaks: new Map() } })
		expect(screen.getByRole("button", { name: /Owned only/ })).toHaveAttribute("aria-pressed", "false")
		expect(tileNames()).toHaveLength(3)
	})

	it("is absent without a collection (a guest)", () => {
		renderSupportPicker()
		expect(screen.queryByRole("button", { name: /Owned only/ })).toBeNull()
	})

	describe("in a team slot", () => {
		const owned = { ids: new Set([10]), limitBreaks: new Map() }
		const ownedOnly = () => screen.getByRole("button", { name: /Owned only/ })

		it("starts the borrow slot on the full list, with its own choice", () => {
			renderSupportPicker({ owned, place: "borrow" })
			expect(ownedOnly()).toHaveAttribute("aria-pressed", "false")
			fireEvent.click(ownedOnly())
			cleanup()
			renderSupportPicker({ owned, place: "borrow" })
			expect(ownedOnly()).toHaveAttribute("aria-pressed", "true")
			fireEvent.click(ownedOnly())
			cleanup()
			// The other slots never took that choice.
			renderSupportPicker({ owned, place: "card" })
			expect(ownedOnly()).toHaveAttribute("aria-pressed", "true")
		})

		it("remembers the switch, the type and the rarity across openings", () => {
			renderSupportPicker({ owned, place: "card" })
			fireEvent.click(ownedOnly())
			fireEvent.click(screen.getByRole("button", { name: "SSR" }))
			fireEvent.click(screen.getByRole("button", { name: "Wit" }))
			cleanup()

			renderSupportPicker({ owned, place: "card" })
			expect(ownedOnly()).toHaveAttribute("aria-pressed", "false")
			expect(screen.getByRole("button", { name: "SSR" })).toHaveAttribute("aria-pressed", "true")
			expect(screen.getByRole("button", { name: "Wit" })).toHaveAttribute("aria-pressed", "true")
		})

		it("leaves a picker with no place alone", () => {
			renderSupportPicker({ owned })
			expect(ownedOnly()).toHaveAttribute("aria-pressed", "true")
			expect(screen.getByRole("button", { name: "Wit" })).toHaveAttribute("aria-pressed", "false")
		})
	})
})

describe("the filters behind the button, and Sort", () => {
	const EFFECTS = {
		types: [{ type: 1, name: "Friendship Bonus", format: "percent" }, { type: 15, name: "Race Bonus", format: "percent" }],
		cards: {
			"10": { caps: [30, 35, 40, 45, 50], effects: { "1": [10, 10, 10, 10, 20] }, unique: null },
			"11": { caps: [30, 35, 40, 45, 50], effects: { "1": [10, 10, 10, 10, 35], "15": [5, 5, 5, 5, 5] }, unique: null },
		},
	}
	beforeEach(() => {
		vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(
			String(url).endsWith("/encyclopedia/card-effects") ? new Response(JSON.stringify(EFFECTS)) : new Response("{}", { status: 404 })
		)))
	})
	afterEach(() => vi.unstubAllGlobals())

	const golds = [{ ...CARDS[0], gold_types: ["recovery"] }, { ...CARDS[1], gold_types: ["speed"] }, CARDS[2]] as CatalogueSupportCard[]
	const button = (name: string | RegExp) => screen.getByRole("button", { name })
	const sortBy = (value: string) => fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value } })

	it("takes several types at once", () => {
		renderSupportPicker()
		const types = within(screen.getByRole("group", { name: "Card type" }))
		fireEvent.click(types.getByRole("button", { name: "Stamina" }))
		fireEvent.click(types.getByRole("button", { name: "Wit" }))
		expect(tileNames()).toEqual(["Fine Motion", "Super Creek"])
	})

	it("opens the rest under Filters, counts what is on there, and keeps it on when folded", () => {
		renderSupportPicker({ items: golds })
		expect(screen.queryByRole("group", { name: "Gold skill" })).toBeNull()
		fireEvent.click(button("Filters"))
		fireEvent.click(within(screen.getByRole("group", { name: "Gold skill" })).getByRole("button", { name: "Recovery" }))
		expect(tileNames()).toContain("Fine Motion")
		expect(tileNames()).not.toContain("Kitasan Black")
		fireEvent.click(button("Filters, 1 on"))
		expect(screen.queryByRole("group", { name: "Gold skill" })).toBeNull()
		expect(tileNames()).not.toContain("Kitasan Black")
		fireEvent.click(button("Remove Gold: Recovery"))
		expect(tileNames()).toHaveLength(3)
	})

	it("sorts by an effect at max limit break, says it on the tile, and turns round with the cards without it last", async () => {
		renderSupportPicker()
		sortBy("effect")
		expect(await screen.findByText("Friendship Bonus 35%")).toBeInTheDocument()
		expect(tileNames()).toEqual(["Kitasan Black", "Fine Motion", "Super Creek"])
		fireEvent.click(button("Highest first"))
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black", "Super Creek"])
	})

	it("filters by an effect", async () => {
		renderSupportPicker()
		fireEvent.click(button("Filters"))
		await screen.findByRole("option", { name: "Race Bonus" })
		fireEvent.change(screen.getByRole("combobox", { name: "Add an effect" }), { target: { value: "15" } })
		expect(tileNames()).toContain("Kitasan Black")
		expect(tileNames()).not.toContain("Fine Motion")
	})

	it("sorts the other way round and keeps the blocked cards last", () => {
		renderSupportPicker({ blockReason: (id: number) => (id === 12 ? "Already in this deck" : null) })
		fireEvent.click(button("A to Z"))
		expect(tileNames()).toEqual(["Kitasan Black", "Fine Motion", "Super Creek"])
	})

	it("puts the picks first until another sort is chosen", () => {
		renderSupportPicker({ recommended: new Set([12]) })
		expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("recommended")
		expect(tileNames()).toEqual(["Super Creek", "Fine Motion", "Kitasan Black"])
		sortBy("name")
		expect(tileNames()).toEqual(["Fine Motion", "Kitasan Black", "Super Creek"])
	})

	it("filters umas by an aptitude at A, or a lower grade, and sorts by one", () => {
		render(
			<PvpCardPicker
				pool="uma" title="Uma 1" skillsById={SKILLS} event={COURSE} style={null} recommended={new Set()}
				items={[uma(1, "Gold Ship", 1, 7), uma(2, "Maruzensky", 8, 5), uma(3, "Oguri Cap", 6, 8)]}
				blockReason={() => null} selectedId={null} onPick={() => {}} onClose={() => {}}
			/>
		)
		fireEvent.click(within(screen.getByRole("group", { name: "Distance" })).getByRole("button", { name: "Medium" }))
		expect(tileNames()).toEqual(expect.arrayContaining(["Gold Ship", "Oguri Cap"]))
		expect(tileNames()).not.toContain("Maruzensky")
		fireEvent.change(screen.getByRole("combobox", { name: "Lowest Medium grade" }), { target: { value: "5" } })
		expect(tileNames()).toContain("Maruzensky")
		sortBy("apt_front")
		expect(tileNames().filter(Boolean)).toEqual(["Maruzensky", "Oguri Cap", "Gold Ship"])
		expect(screen.getByText("Front S")).toBeInTheDocument()
	})
})
