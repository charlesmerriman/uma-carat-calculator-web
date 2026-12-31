import { useState } from "react"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TeamGrid } from "../components/pvp/TeamGrid"
import { resetLineageSparksForTests } from "../services/lineageSparksStore"
import { resetVeteranFiltersForTests } from "../hooks/useVeteranFilters"
import { resetVeteranBatchForTests } from "../services/veteranBatch"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { RaceEvent } from "../types"
import type { PlannedParent } from "../types/parents"
import type { PvpTeamMember } from "../types/pvpTeam"
import type { TrainedUma } from "../types/trainedUma"
import { setMemberParents } from "../utils/pvpTeams"
import { ALL_A, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"

/**
 * An uma's parents on My team (components/pvp/MemberParents.tsx): the row in
 * her own panel, who can be picked where, the letters she would start with,
 * and what an edit sends.
 */

const UMAS = [
	makeUma(1, { name: "Oguri Cap", game_id: 100101, character_id: 1001, apt: { ...ALL_A, mile: 4 } }),
	makeUma(2, { name: "Gold Ship", game_id: 100701, character_id: 1007 }),
	makeUma(3, { name: "Smart Falcon", game_id: 104601, character_id: 1046 }),
	makeUma(4, { name: "Agnes Tachyon", game_id: 103201, character_id: 1032 }),
	makeUma(5, { name: "Oguri Cap (Christmas)", game_id: 100102, character_id: 1001 }),
	makeUma(6, { name: "Late Bloomer", game_id: 109901, character_id: 1099 }),
]
const VETERANS = [
	makeVeteran(11, 2, { has_game_data: true, label: "Speed parent" }),
	makeVeteran(12, 1, { has_game_data: true }),
	makeVeteran(13, 1, { has_game_data: false }),
	makeVeteran(14, 3, { has_game_data: false }),
]
const SPARKS = (
	[[1, "stat", "Speed"], [32, "aptitude", "Mile"], [20036, "skill", "Straightaway Adept"]] as const
).flatMap(([family, kind, name]) => [1, 2, 3].map((stars) => ({ id: family * 100 + stars, kind, stars, name })))
const factors = (...ids: number[]) => ids.map((factor_id) => ({ factor_id }))
/** Who holds what, for the filters: hers, then each parent's. */
const HELD: Record<number, number[][]> = { 21: [[3203], [101], []], 22: [[101], [3203], []] }
/** What the sparks route answers: the lists above, or the 404 an API without it gives. */
let sparksRoute = true
const GAME: Record<number, Record<string, unknown>> = {
	11: { factor_info_array: factors(103, 3203), win_saddle_id_array: [10], succession_chara_array: [{ position_id: 10, card_id: 104601, factor_info_array: factors(102) }, { position_id: 20, card_id: 103201, factor_info_array: factors(101) }] },
	12: { factor_info_array: factors(103), succession_chara_array: [{ position_id: 10, card_id: 100701, factor_info_array: factors(103, 2003601) }, { position_id: 20, card_id: 103201, factor_info_array: factors(3202) }] },
}
const NAMES = Object.fromEntries(SPARKS.map(({ id, ...spark }) => [String(id), spark]))
const AFFINITY = { relations: [{ type: 1, point: 8, members: [1001, 1007, 1046, 1032] }], ranks: [{ rank: 1, min: 0, max: 9999 }], saddles: [{ id: 10, group: 37, type: 3, grade: 100 }] }
const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
const COURSE = { surface_type: "Turf", distance: "Mile", length: "" } as RaceEvent

beforeEach(() => {
	sparksRoute = true
	vi.stubGlobal("fetch", (url: string) => {
		const { pathname: path, searchParams } = new URL(url, "http://test")
		if (path.endsWith("/trained-umas/sparks")) return sparksRoute ? json({ sparks: NAMES, veterans: HELD }) : Promise.resolve(new Response("{}", { status: 404 }))
		if (path.endsWith("/team-trials/sparks")) return json({ sparks: SPARKS })
		if (path.endsWith("/team-trials/affinity")) return json(AFFINITY)
		const ids = path.endsWith("/details") ? (searchParams.get("ids") ?? "").split(",").map(Number) : [Number(path.split("/").pop())]
		const records = ids.map((id) => ({ ...VETERANS.find((each) => each.id === id), game_data: GAME[id], sparks: NAMES }))
		return json(path.endsWith("/details") ? records : records[0])
	})
})
afterEach(() => {
	vi.unstubAllGlobals()
	localStorage.clear()
	resetLineageSparksForTests()
	resetVeteranBatchForTests()
	resetVeteranFiltersForTests()
})

const at = (position: PlannedParent["position"], uma: number, sparks: number[] = [], trained_uma: number | null = null): PlannedParent => ({ position, uma, trained_uma, sparks })

/** One Oguri Cap on My team. `sent` holds every edit's parents. */
function show(parents: PlannedParent[], { veterans, trained_uma = null }: { veterans?: TrainedUma[]; trained_uma?: number | null } = {}) {
	const sent: PlannedParent[][] = []
	function Team() {
		const [members, setMembers] = useState<PvpTeamMember[]>([{ position: 0, uma: 1, style: "late", cards: [], trained_uma, parents }])
		return (
			<TeamGrid
				members={members}
				umasById={new Map(UMAS.map((uma) => [uma.id, uma]))}
				cardsById={new Map()}
				course={COURSE}
				releaseFor={(_pool, id) => (id === 6 ? { kind: "after", date: "2030/1/1" } : { kind: "available" })}
				onPickUma={vi.fn()}
				onPickCard={vi.fn()}
				onStyleChange={vi.fn()}
				onClearUma={vi.fn()}
				onClearCard={vi.fn()}
				veterans={veterans}
				onVeteranChange={veterans ? vi.fn() : undefined}
				onParentsChange={(position, next) => {
					sent.push(next)
					setMembers(setMemberParents(members, position, next))
				}}
			/>
		)
	}
	render(
		<TestQueryProvider>
			<MemoryRouter>
				<Team />
			</MemoryRouter>
		</TestQueryProvider>
	)
	return sent
}

const panel = () => within(screen.getByRole("region", { name: "Oguri Cap" }))
const row = () => panel().getByRole("button", { name: "Parents of Oguri Cap" })
const window = () => within(screen.getByRole("dialog"))

describe("an uma's parents on My team", () => {
	it("is one button with nobody picked, which opens parent 1's window", () => {
		const sent = show([])
		fireEvent.click(panel().getByRole("button", { name: "Add parents for Oguri Cap" }))
		expect(screen.getByRole("dialog", { name: "Oguri Cap · Parent 1" })).toBeInTheDocument()
		// A guest has no veterans: no tabs. Her own character is never offered, in any outfit.
		expect(window().queryByRole("tab")).toBeNull()
		expect(window().queryByRole("button", { name: /Oguri Cap/ })).toBeNull()
		// Not out by the event: listed last, with the reason, and can't be pressed.
		const tiles = window().getAllByRole("listitem")
		expect(tiles.at(-1)).toHaveTextContent("Late BloomerOut 2030/1/1, after this event")
		expect(within(tiles.at(-1)!).getByRole("button")).toBeDisabled()
		fireEvent.click(window().getByRole("button", { name: /Gold Ship/ }))
		expect(sent).toEqual([[{ position: 1, uma: 2, trained_uma: null }]])
		expect(screen.queryByRole("dialog")).toBeNull()
	})

	it("reads her letters from all six legacies, and her own again once nobody is picked", async () => {
		// Mile D. Two parents alone: 3 + 1 stars, B. With the grandparents: 3+2+1+3, A.
		const sent = show([at(1, 2, [3203]), at(11, 4, [3202]), at(2, 3, [3201]), at(21, 4, [3203])])
		const letters = panel().getByLabelText("Aptitudes for this race")
		await waitFor(() => expect(letters).toHaveTextContent("Mile A"))
		expect(row()).toHaveTextContent("Mile 9★")
		fireEvent.click(row())
		for (const name of ["Gold Ship", "Smart Falcon"]) {
			fireEvent.click(panel().getByRole("button", { name: `Change ${name}` }))
			fireEvent.click(window().getByRole("button", { name: "Remove" }))
		}
		// Taking a parent out takes the two under her, and the last one sends an empty list, not no list.
		expect(sent.map((parents) => parents.map((parent) => parent.position))).toEqual([[2, 21], []])
		expect(letters).toHaveTextContent("Mile D")
	})

	it("offers two places under a parent with no game file, and types sparks for whoever is there", async () => {
		const sent = show([at(1, 2)])
		fireEvent.click(row())
		fireEvent.click(panel().getByRole("button", { name: "Add parent 2 of Gold Ship" }))
		expect(screen.getByRole("dialog", { name: "Gold Ship · Parent 2" })).toBeInTheDocument()
		// The trainee's own character may stand here; the parent herself may not.
		expect(window().queryByRole("button", { name: /Gold Ship/ })).toBeNull()
		fireEvent.click(window().getByRole("button", { name: /Oguri Cap \(Christmas\)/ }))
		expect(sent.at(-1)!.map((parent) => [parent.position, parent.uma])).toEqual([[1, 2], [12, 5]])
		fireEvent.click(panel().getByRole("button", { name: "Sparks of Oguri Cap (Christmas)" }))
		fireEvent.click(await window().findByRole("button", { name: "Mile" }))
		expect(sent.at(-1)!.find((parent) => parent.position === 12)?.sparks).toEqual([3203])
		await waitFor(() => expect(row()).toHaveTextContent("Mile 3★"))
	})

	it("reads a linked veteran's own two parents from her file, with nothing to pick under her", async () => {
		const sent = show([at(1, 2, [], 11)], { veterans: VETERANS })
		await waitFor(() => expect(row()).toHaveTextContent("Speed 6★"))
		fireEvent.click(row())
		expect(panel().getByText("Smart Falcon")).toBeInTheDocument()
		expect(panel().queryByRole("button", { name: /of Gold Ship/ })).toBeNull()
		expect(panel().queryByText("Her Parents")).toBeNull()
		// An account's window opens on its veterans.
		fireEvent.click(panel().getByRole("button", { name: "Add parent 2 of Oguri Cap" }))
		expect(window().getByRole("tab", { name: /My Veterans/ })).toHaveAttribute("aria-selected", "true")
		expect(sent).toEqual([])
	})

	it("shows a linked veteran's real parents read only, and none for one typed by hand", async () => {
		show([at(1, 3, [3203])], { veterans: VETERANS, trained_uma: 12 })
		await waitFor(() => expect(row()).toHaveTextContent("Speed 3★"))
		fireEvent.click(row())
		expect(panel().getByText("Gold Ship")).toBeInTheDocument()
		expect(panel().queryByText("Smart Falcon")).toBeNull()
		expect(panel().queryByRole("button", { name: /Change (Gold|Agnes)|Add parent|Sparks of/ })).toBeNull()
	})

	it("sorts and filters the veterans it offers, whoever can't be picked last", () => {
		const veterans = [
			makeVeteran(21, 2, { trained_at: "2026-12-03T00:00:00Z", rank_score: 9000, is_locked: true, favorite_icon: 3 }),
			makeVeteran(22, 6, { trained_at: "2026-12-02T00:00:00Z", rank_score: 20000, is_locked: true, favorite_icon: 5 }),
			makeVeteran(23, 4, { trained_at: "2026-12-01T00:00:00Z", rank_score: 15000, apt: { ...ALL_A, dirt: 5 } }),
		]
		show([], { veterans })
		fireEvent.click(panel().getByRole("button", { name: "Add parents for Oguri Cap" }))
		const names = () => window().queryAllByRole("button", { name: /Gold Ship|Late Bloomer|Agnes Tachyon/ }).map((tile) => /Gold Ship|Late Bloomer|Agnes Tachyon/.exec(tile.textContent!)![0])
		const press = (name: string) => fireEvent.click(window().getByRole("button", { name }))
		// Newest first, and the one not out by the event last whatever the sort.
		expect(names()).toEqual(["Gold Ship", "Agnes Tachyon", "Late Bloomer"])
		fireEvent.change(window().getByRole("combobox", { name: "Sort by" }), { target: { value: "score" } })
		expect(names()).toEqual(["Agnes Tachyon", "Gold Ship", "Late Bloomer"])
		press("Highest first")
		expect(names()).toEqual(["Gold Ship", "Agnes Tachyon", "Late Bloomer"])
		// Folded until it is asked for.
		expect(window().queryByRole("group", { name: "Surface" })).toBeNull()
		press("Filters")
		fireEvent.click(within(window().getByRole("group", { name: "Surface" })).getByRole("button", { name: "Dirt" }))
		expect(names()).toEqual(["Gold Ship", "Late Bloomer"])
		expect(window().getByText("Showing 2 of 3")).toBeInTheDocument()
		fireEvent.change(window().getByRole("combobox", { name: "Lowest Dirt grade" }), { target: { value: "5" } })
		expect(names()).toEqual(["Gold Ship", "Agnes Tachyon", "Late Bloomer"])
		press("Remove Dirt")
		// The icons and the Favorites switch are one state.
		press("Favorite 3")
		expect(window().getByRole("button", { name: "Favorites" })).toHaveAttribute("aria-pressed", "true")
		expect(names()).toEqual(["Gold Ship"])
		press("No icon")
		expect(window().getByRole("button", { name: "Favorites" })).toHaveAttribute("aria-pressed", "false")
		expect(names()).toEqual(["Gold Ship", "Agnes Tachyon"])
		press("Remove Favorite 3")
		expect(names()).toEqual(["Agnes Tachyon"])
		press("Favorites")
		expect(names()).toEqual(["Gold Ship", "Late Bloomer"])
		press("Favorites")
		expect(names()).toHaveLength(3)
	})

	it("keeps a parent's filters until the page reloads, apart from those of a place under a parent", () => {
		const veterans = [makeVeteran(21, 2, { is_locked: true, favorite_icon: 3 }), makeVeteran(23, 4)]
		show([at(1, 3)], { veterans })
		fireEvent.click(row())
		const lit = () => window().getByRole("button", { name: "Favorites" }).getAttribute("aria-pressed")
		const open = (name: string) => fireEvent.click(panel().getByRole("button", { name }))
		const close = () => fireEvent.click(window().getByRole("button", { name: "Close" }))
		open("Add parent 2 of Oguri Cap")
		fireEvent.click(window().getByRole("button", { name: "Favorites" }))
		close()
		open("Add parent 1 of Smart Falcon")
		expect(lit()).toBe("false")
		close()
		open("Add parent 2 of Oguri Cap")
		expect(lit()).toBe("true")
	})

	it("filters by who holds a spark, and says on the tile which of it is her parents'", async () => {
		// Mile 3 on Gold Ship herself, on a parent of Agnes Tachyon's, and one typed by hand.
		show([], { veterans: [makeVeteran(21, 2), makeVeteran(22, 4), makeVeteran(23, 3, { has_game_data: false })] })
		fireEvent.click(panel().getByRole("button", { name: "Add parents for Oguri Cap" }))
		const names = () => window().queryAllByRole("button", { name: /Gold Ship|Smart Falcon|Agnes Tachyon/ }).map((tile) => /Gold Ship|Smart Falcon|Agnes Tachyon/.exec(tile.textContent!)![0])
		const pick = (name: string, value: string) => fireEvent.change(window().getByRole("combobox", { name }), { target: { value } })
		fireEvent.click(window().getByRole("button", { name: "Filters" }))
		const pink = within(window().getByRole("group", { name: "Pink sparks" }))
		expect(window().getByRole("status")).toHaveTextContent("Loading")
		await waitFor(() => expect(window().queryByRole("status")).toBeNull())
		fireEvent.click(pink.getByRole("button", { name: "Mile" }))
		expect(names()).toEqual(["Gold Ship", "Agnes Tachyon"])
		expect(window().getByRole("button", { name: "Filters, 1 on" })).toBeInTheDocument()
		expect(window().getByRole("button", { name: /Agnes Tachyon/ })).toHaveTextContent("Her parentsMile")
		expect(window().getByRole("button", { name: /Gold Ship/ })).not.toHaveTextContent("Her parents")
		pick("Mile spark, fewest stars", "9")
		expect(names()).toEqual([])
		// A place that holds fewer stars lowers them.
		pick("Mile spark, whose", "her")
		expect(window().getByRole("combobox", { name: "Mile spark, fewest stars" })).toHaveValue("3")
		expect(names()).toEqual(["Gold Ship"])
		pick("Mile spark, whose", "parents")
		expect(names()).toEqual(["Agnes Tachyon"])
		fireEvent.click(window().getByRole("button", { name: "Remove the Mile spark" }))
		expect(names()).toHaveLength(3)
		// Nobody here holds a Turf spark: its chip lights and its line says why the list is empty.
		fireEvent.click(pink.getByRole("button", { name: "Turf" }))
		expect(pink.getByRole("button", { name: "Turf" })).toHaveAttribute("aria-pressed", "true")
		expect(names()).toEqual([])
		expect(window().getByRole("button", { name: "Remove the Turf spark" })).toBeInTheDocument()
	})

	it("counts only her own sparks for a place under a parent, with no place to choose", async () => {
		show([at(1, 3)], { veterans: [makeVeteran(21, 2), makeVeteran(22, 4)] })
		fireEvent.click(row())
		fireEvent.click(panel().getByRole("button", { name: "Add parent 1 of Smart Falcon" }))
		fireEvent.click(window().getByRole("button", { name: "Filters" }))
		await waitFor(() => expect(window().queryByRole("status")).toBeNull())
		fireEvent.click(within(window().getByRole("group", { name: "Pink sparks" })).getByRole("button", { name: "Mile" }))
		expect(window().queryByRole("button", { name: /Agnes Tachyon/ })).toBeNull()
		expect(window().getByRole("button", { name: /Gold Ship/ })).toBeInTheDocument()
		expect(window().getByRole("combobox", { name: "Mile spark, fewest stars" })).toBeInTheDocument()
		expect(window().queryByRole("combobox", { name: "Mile spark, whose" })).toBeNull()
	})

	it("holds the list for a spark still asked for, and lets it go when the sparks don't load", async () => {
		const open = () => fireEvent.click(panel().getByRole("button", { name: "Add parents for Oguri Cap" }))
		const veterans = [makeVeteran(21, 2), makeVeteran(22, 4, { apt: { ...ALL_A, dirt: 5 } })]
		show([], { veterans })
		open()
		fireEvent.click(window().getByRole("button", { name: "Filters" }))
		await waitFor(() => expect(window().queryByRole("status")).toBeNull())
		fireEvent.click(within(window().getByRole("group", { name: "Pink sparks" })).getByRole("button", { name: "Mile" }))
		// The same page again with an API that has no such route.
		cleanup()
		sparksRoute = false
		show([], { veterans })
		open()
		// Said once: by the panel, or by the list with it folded.
		expect(window().getByText("Loading")).toBeInTheDocument()
		fireEvent.click(window().getByRole("button", { name: "Filters, 1 on" }))
		expect(window().getByText("Loading")).toBeInTheDocument()
		fireEvent.click(window().getByRole("button", { name: "Filters, 1 on" }))
		expect(window().queryByRole("button", { name: /Gold Ship/ })).toBeNull()
		expect(await window().findByText("Didn't load")).toBeInTheDocument()
		expect(window().queryByRole("list", { name: "Sparks" })).toBeNull()
		expect(window().getByText("Showing 2 of 2")).toBeInTheDocument()
		fireEvent.click(within(window().getByRole("group", { name: "Surface" })).getByRole("button", { name: "Dirt" }))
		expect(window().getByText("Showing 1 of 2")).toBeInTheDocument()
	})

	it("goes back to the first thirty when a filter changes", () => {
		show([], { veterans: Array.from({ length: 40 }, (_, index) => makeVeteran(100 + index, 2)) })
		fireEvent.click(panel().getByRole("button", { name: "Add parents for Oguri Cap" }))
		const tiles = () => window().getAllByRole("button", { name: /Gold Ship/ }).length
		expect(tiles()).toBe(30)
		fireEvent.click(window().getByRole("button", { name: "Show more" }))
		expect(tiles()).toBe(40)
		fireEvent.click(window().getByRole("button", { name: "Newest first" }))
		expect(tiles()).toBe(30)
		expect(window().getByText("Showing 40 of 40")).toBeInTheDocument()
	})

	it("draws no row for a veteran with no game file", () => {
		show([at(1, 3)], { veterans: VETERANS, trained_uma: 13 })
		expect(panel().queryByRole("button", { name: /parents/i })).toBeNull()
	})
})
