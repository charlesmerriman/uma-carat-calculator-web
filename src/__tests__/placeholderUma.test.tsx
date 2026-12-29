/**
 * The stand-in uma ("NPC uma", the catalogue's `placeholder_umas`): she fills a
 * team slot when any filler will do, as often as wanted, and nothing that
 * lists umas offers her but the team builder. The stand-in cards are in
 * pvpPlaceholders.test.ts.
 */

import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PvpCardPicker } from "../components/pvp/PvpCardPicker"
import { TeamGrid } from "../components/pvp/TeamGrid"
import { useCardReleases } from "../hooks/useCardReleases"
import { usePvpCatalogue } from "../hooks/usePvpCatalogue"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { CatalogueUma, PvpTeamMember } from "../types/pvpTeam"
import { canBeParent } from "../utils/parents"
import { sameUmasAndStyles } from "../utils/pvpRuns"
import { setMemberParents, setMemberUma, standInWord, umaBlockReason, umasForTeam } from "../utils/pvpTeams"

vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ umaBannerData: [], supportBannerData: [] }),
	useCalculatorDataSafe: () => null,
}))

const apt = { turf: 7, dirt: 1, short: 3, mile: 7, medium: 6, long: 4, front: 7, pace: 7, late: 7, end: 3 }
const uma = (id: number, name: string): CatalogueUma => ({
	id, name, image: null, portrait: null, rarity: 3, running_style: 1, character_id: 1000 + id, is_variant: false, apt, skills: [],
})
const NO_APT = { turf: null, dirt: null, short: null, mile: null, medium: null, long: null, front: null, pace: null, late: null, end: null }
const NPC: CatalogueUma = {
	...uma(285, "NPC uma"), game_id: null, rarity: null, running_style: null, character_id: null, apt: NO_APT, on_global: false, placeholder: true,
}
const OGURI = uma(1, "Oguri Cap")
const MARU = uma(2, "Maruzensky")
const LOOKUPS = { umasById: new Map([OGURI, MARU, NPC].map((each) => [each.id, each])), cardsById: new Map() }
const COURSE = { surface_type: "Turf", distance: "Medium", length: "2000" }

afterEach(() => {
	cleanup()
	vi.unstubAllGlobals()
})

describe("the stand-in uma", () => {
	it("goes in any number of spots, and drops the parents of whoever she replaces", () => {
		const parents = [{ position: 1 as const, uma: MARU.id, trained_uma: null, sparks: [] }]
		let members = setMemberParents(setMemberUma([], 0, OGURI), 0, parents)
		for (const position of [0, 1, 2]) {
			expect(umaBlockReason(members, position, NPC, LOOKUPS)).toBeNull()
			members = setMemberUma(members, position, NPC)
		}
		expect(members.map((member) => [member.uma, member.style, member.parents])).toEqual([[285, "front", []], [285, "front", []], [285, "front", []]])
		// The others keep their rules beside her.
		expect(umaBlockReason(setMemberUma(members, 0, OGURI), 1, OGURI, LOOKUPS)).toBe("Already on this team")
	})

	it("is found by the team's lookups and is in no other list, from an old API too", async () => {
		expect(umasForTeam({ umas: [OGURI] })).toEqual([OGURI])
		vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ umas: [OGURI], placeholder_umas: [NPC], support_cards: [], skills: [] }))))
		const { result } = renderHook(() => usePvpCatalogue())
		await waitFor(() => expect(result.current.status).toBe("ready"))
		if (result.current.status !== "ready") throw new Error("not ready")
		expect(result.current.umasById.get(NPC.id)?.name).toBe("NPC uma")
		expect(result.current.catalogue.umas.map((each) => each.name)).toEqual(["Oguri Cap"])
	})

	it("is out for every event and is nobody's parent", () => {
		const event = { start_date: "2026-11-01T00:00:00Z", end_date: "2026-11-08T00:00:00Z" }
		const { result } = renderHook(() => useCardReleases(event, LOOKUPS))
		expect(result.current("uma", NPC.id)).toEqual({ kind: "available" })
		expect(canBeParent(NPC, OGURI, undefined)).toBe(false)
	})

	it("has a word for a frame with no name beside it, and no real uma does", () => {
		expect(standInWord(NPC)).toBe("NPC")
		expect(standInWord(OGURI)).toBeUndefined()
	})

	it("is counted when two teams are compared", () => {
		const run = (...ids: number[]) => ids.map((id) => ({ uma: id, style: "front" as const }))
		expect(sameUmasAndStyles(run(1, 285, 285), run(285, 1, 285))).toBe(true)
		expect(sameUmasAndStyles(run(1, 1, 285), run(285, 1, 285))).toBe(false)
	})
})

describe("her place in the picker", () => {
	const pick = (items: CatalogueUma[]) => {
		const onPick = vi.fn()
		render(
			<PvpCardPicker
				pool="uma" place="uma" items={items} title="Uma 1" skillsById={new Map()} event={COURSE} style="front"
				owned={{ ids: new Set([OGURI.id]), limitBreaks: new Map() }} recommended={new Set()}
				blockReason={() => null} selectedId={null} onPick={onPick} onClose={() => {}}
			/>,
			{ wrapper: TestQueryProvider }
		)
		return onPick
	}
	const names = () =>
		within(screen.getByRole("dialog"))
			.getAllByRole("listitem")
			.map((item) => item.querySelector("button span.line-clamp-2")?.textContent)
			.filter((name) => name !== undefined)

	it("is under its own switch alone, whatever is owned or filtered, with no letters", () => {
		const onPick = pick([NPC, OGURI, MARU])
		expect(names()).toEqual(["Oguri Cap"])
		fireEvent.click(screen.getByRole("button", { name: "Medium" }))
		const placeholder = screen.getByRole("button", { name: "Placeholder" })
		fireEvent.click(placeholder)
		expect(names()).toEqual(["NPC uma"])
		expect(screen.queryByLabelText("Aptitudes for this race")).toBeNull()
		fireEvent.click(screen.getByTitle("NPC uma"))
		expect(onPick).toHaveBeenCalledWith(NPC.id, undefined)
		cleanup()
		// The next spot opens on the umas again.
		pick([NPC, OGURI, MARU])
		expect(names()).toEqual(["Oguri Cap"])
	})

	it("has no switch in a list without her", () => {
		pick([OGURI, MARU])
		expect(screen.queryByRole("button", { name: "Placeholder" })).toBeNull()
	})
})

describe("her spot on My team", () => {
	const grid = (members: PvpTeamMember[]) =>
		render(
			<TeamGrid
				members={members} umasById={LOOKUPS.umasById} cardsById={new Map()} course={COURSE} veterans={[]}
				onPickUma={vi.fn()} onPickCard={vi.fn()} onStyleChange={vi.fn()} onClearUma={vi.fn()} onClearCard={vi.fn()}
				onVeteranChange={vi.fn()} onParentsChange={vi.fn()}
			/>,
			{ wrapper: TestQueryProvider }
		)

	it("has her name and style, and no letters, veteran or parents", () => {
		grid([
			{ position: 0, uma: OGURI.id, style: "front", cards: [], parents: [] },
			{ position: 1, uma: NPC.id, style: "front", cards: [], parents: [] },
			{ position: 2, uma: NPC.id, style: "late", cards: [], parents: [] },
		])
		const [oguri, first, second] = [screen.getByRole("region", { name: "Oguri Cap" }), ...screen.getAllByRole("region", { name: "NPC uma" })]
		expect(within(second).getByRole("combobox")).toHaveValue("late")
		expect(oguri.textContent).toMatch(/parents/i)
		expect(first.textContent).not.toMatch(/parents|veteran|\?/i)
	})
})
