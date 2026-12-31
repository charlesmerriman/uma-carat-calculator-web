/**
 * A tile of the Encyclopedia's lists and the Collection's grids draws again
 * only when something it shows changed, always does then, and keeps its element
 * whatever is searched, filtered or sorted round it.
 *
 * The last part is for animation as much as for speed: a tile made again can't
 * move from where it was. As in timelineRedraws.test.tsx, the "follows" tests
 * change each thing a tile shows AFTER the first draw. A new one belongs here.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { useEffect, useState, type ReactNode } from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CardListPage } from "../components/encyclopedia/CardListPage"
import { EncyclopediaScreenTabs } from "../components/encyclopedia/EncyclopediaScreenTabs"
import { UmaListPage } from "../components/encyclopedia/UmaListPage"
import { SkillsPage } from "../components/skills/SkillsPage"
import { clearAdminFlags, resetAdminModeStoreForTests, setAdminMode, setAdminView } from "../services/adminModeStore"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { CalculatorContext } from "../services/CalculatorContext"
import { resetSkillListForTests } from "../services/skillsFetchCalls"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { CalculatorContextType } from "../types/calculator"
import type { CardEffectsData } from "../types/encyclopedia"
import type { PvpCatalogue } from "../types/pvpTeam"
import type { Roster } from "../types/roster"
import type { SkillListRow } from "../types/skills"

// ── What was drawn ────────────────────────────────────────────────────────────

// Each tile draws one of these once, and none is memo'd: a draw of the tile is
// a draw of its picture (a skill row's name), whatever the reason.
const drawn = vi.hoisted(() => [] as string[])
vi.mock("../components/FramedCard", async (original) => {
	const real = await original<typeof import("../components/FramedCard")>()
	return {
		...real,
		FramedCard: (props: Parameters<typeof real.FramedCard>[0]) => {
			drawn.push(String(props.card.image))
			return <real.FramedCard {...props} />
		},
	}
})
vi.mock("../components/FramedUma", async (original) => {
	const real = await original<typeof import("../components/FramedUma")>()
	return {
		FramedUma: (props: Parameters<typeof real.FramedUma>[0]) => {
			drawn.push(String(props.src))
			return <real.FramedUma {...props} />
		},
	}
})
vi.mock("../utils/skillList", async (original) => {
	const real = await original<typeof import("../utils/skillList")>()
	return { ...real, nameLang: (name: string) => (drawn.push(name), real.nameLang(name)) }
})

// ── Fixtures: enough for headings, which start at fifty tiles ─────────────────

const COUNT = 60
const letter = (n: number) => String.fromCharCode(65 + (n % 20))
const numbers = Array.from({ length: COUNT }, (_, i) => i + 1)
const APT = { turf: 8, dirt: 1, short: 3, mile: 7, medium: 7, long: 6, front: 2, pace: 7, late: 7, end: 4 }
const CATALOGUE = {
	umas: numbers.map((n) => ({
		id: n, game_id: 100000 + n * 100 + 1, name: `${letter(n)}uma ${n}`, portrait: `uma-${n}`, image: `uma-${n}`, rarity: 3, on_global: true,
		character_id: 1000 + n, is_variant: false, apt: { ...APT, turf: (n % 8) + 1 }, skills: [], growth: { speed: n === 1 ? 20 : 0 },
	})),
	support_cards: numbers.map((n) => ({
		id: n, game_id: 30000 + n, name: `${letter(n)}card ${n}`, title: "", image: `card-${n}`, image_borderless: null, card_type: n % 2 ? "speed" : "wit",
		rarity: 3, on_global: true, skills: [],
	})),
	skills: [],
	character_colours: { 1001: ["#112233", "#445566"] },
} as unknown as PvpCatalogue

/** Held back when a test wants the catalogue to arrive late. */
let catalogue: Promise<PvpCatalogue> = Promise.resolve(CATALOGUE)
vi.mock("../services/pvpTeamFetchCalls", () => ({ loadPvpCatalogue: () => catalogue }))

const caps = [30, 35, 40, 45, 50]
const EFFECTS = {
	types: [{ type: 15, name: "Race Bonus", format: "percent" }, { type: 30, name: "Skill Point Bonus", format: "number" }],
	cards: Object.fromEntries(numbers.map((n) => [String(n), { caps, effects: { "15": [1, 2, 3, 4, 5], ...(n === 1 && { "30": [1, 1, 2, 2, 3] }) }, unique: null }])),
} as unknown as CardEffectsData

const SKILLS = Array.from({ length: 150 }, (_, i) => ({
	id: i + 1, game_id: 200000 + i, name: `${letter(i)}skill ${i + 1}`, image: null, rarity: i === 0 ? 5 : 1, tier: 1, group_id: i, version: "○ white",
	is_evolved: false, availability: "global", uses_translation: false, other_names: [],
	...(i === 0 && { owners: ["Auma 1"], owner_umas: [{ id: 1, game_id: 100101, name: "Auma 1", portrait: "face-1" }] }),
})) as unknown as SkillListRow[]

let roster: Roster
let veterans: object[]
const banner = (id: number, start: string) => ({ id, banner_timeline: { id, start_date: start, is_predicted: false }, umas: [{ id: 1, first_jp_date: null }], support_cards: [{ id: 1, first_jp_date: null }] })

// ── The page, over an account and a calculator the tests can change ───────────

let setAccount: (account: object | null) => void
let setCalculator: (data: object) => void

function World({ children, address }: { children: ReactNode; address: string }) {
	const [account, setAccountState] = useState<object | null>(null)
	const [data, setData] = useState<object>({ umaBannerData: [], supportBannerData: [], storyEventData: [] })
	useEffect(() => {
		setAccount = (next) => act(() => setAccountState(next))
		setCalculator = (next) => act(() => setData((prev) => ({ ...prev, ...next })))
	}, [])
	const auth = { isLoggedIn: account !== null, status: account ? "ready" : "anonymous", account } as unknown as AuthContextType
	return (
		<AuthContext.Provider value={auth}>
			<CalculatorContext.Provider value={{ ...data } as CalculatorContextType}>
				<TestQueryProvider>
					<MemoryRouter initialEntries={[address]}>{children}</MemoryRouter>
				</TestQueryProvider>
			</CalculatorContext.Provider>
		</AuthContext.Provider>
	)
}

const ACCOUNT = { early_access: false, oshis: [], oshi_slots: 1, oshi_uma_ids: [] as number[] }
const forget = () => { drawn.length = 0 }
const LISTS = {
	cards: { page: <CardListPage />, box: "Search support cards", tile: ".enc-grid > li:has(a)" },
	umas: { page: <UmaListPage />, box: "Search umas", tile: ".enc-grid > li:has(a)" },
	skills: { page: <SkillsPage />, box: "Search skills", tile: ".enc-skills > li:has(a)" },
}
let list: (typeof LISTS)[keyof typeof LISTS]

async function open(which: keyof typeof LISTS, tiles = COUNT) {
	list = LISTS[which]
	render(<World address={`/app/${which}`}><EncyclopediaScreenTabs />{list.page}</World>)
	await waitFor(() => expect(tileEls()).toHaveLength(tiles))
	// Whatever else was on its way (the hover cards' index) has landed.
	await act(async () => {})
	forget()
}
const tileEls = () => [...document.querySelectorAll<HTMLElement>(list.tile)]
const tile = (name: string) => {
	const found = tileEls().find((element) => new RegExp(`${name}(?!\\d)`).test(element.textContent ?? ""))
	expect(found, `no tile for ${name}`).toBeDefined()
	return found!
}
const headings = () => document.querySelectorAll(".enc-letter").length
const search = (value: string) => fireEvent.change(screen.getByRole("searchbox", { name: list.box }), { target: { value } })
const sortBy = (value: string) => fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value } })

beforeEach(() => {
	localStorage.clear()
	resetAdminModeStoreForTests()
	resetSkillListForTests()
	catalogue = Promise.resolve(CATALOGUE)
	roster = {
		umas: [2, 3, 4].map((uma) => ({ uma, stars: 3, talent_level: 2, source: "manual", obtained_at: null })),
		support_cards: [2, 3, 4].map((support_card) => ({ support_card, limit_break: 1, spare_copies: 0, source: "manual", obtained_at: null })),
	} as Roster
	veterans = []
	vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
		const path = new URL(String(url), "http://api").pathname
		const answer = path.endsWith("/roster") && (init?.method ?? "GET") === "GET" ? roster
			: path.endsWith("/trained-umas") ? veterans
			: path.endsWith("/encyclopedia/card-effects") ? EFFECTS
			: path.endsWith("/skills") ? SKILLS
			: path.endsWith("/roster") ? roster : path.endsWith("/pvp-runs") ? [] : null
		return new Response(JSON.stringify(answer ?? {}), { status: answer ? 200 : 404 })
	}))
})
afterEach(() => {
	act(() => clearAdminFlags())
	vi.unstubAllGlobals()
})

// ── The Encyclopedia ──────────────────────────────────────────────────────────

describe.each([["cards", "card", "30001"], ["umas", "uma", "100101"]] as const)("the %s list", (which, word, gameId) => {
	it("keeps a tile, undrawn and in its element, through a search and back", async () => {
		await open(which)
		expect(headings()).toBeGreaterThan(0)
		const kept = tile(`B${word} 1`)
		// Down to one tile: too few for headings, which are what used to make it again.
		search(gameId)
		expect(tileEls()).toEqual([kept])
		expect(headings()).toBe(0)
		expect(drawn).toEqual([])
		search("")
		expect(tileEls()).toHaveLength(COUNT)
		expect(tile(`B${word} 1`)).toBe(kept)
		// The other fifty nine come back; the one that stayed is not drawn with them.
		expect(drawn).toHaveLength(COUNT - 1)
	})

	it("keeps every element through a sort, and draws none again when only its direction turns", async () => {
		await open(which)
		const first = tile(`B${word} 1`)
		const all = new Set(tileEls())
		sortBy("game_id")
		expect(first).toHaveTextContent(/ID \d/)
		expect(tileEls().every((element) => all.has(element))).toBe(true)
		forget()
		fireEvent.click(screen.getByRole("button", { name: /first/i }))
		expect(tileEls().at(-1)).toBe(first)
		expect(drawn).toEqual([])
	})

	it("draws nothing again for a letter typed that every tile still matches", async () => {
		await open(which)
		search(word)
		expect(tileEls()).toHaveLength(COUNT)
		expect(drawn).toEqual([])
	})

	it("follows the release dates as they load, and Admin view", async () => {
		await open(which)
		sortBy("release")
		expect(tile(`B${word} 1`)).not.toHaveTextContent("2025")
		setCalculator({ umaBannerData: [banner(1, "2025-07-01T00:00:00Z")], supportBannerData: [banner(1, "2025-07-01T00:00:00Z")] })
		expect(tile(`B${word} 1`)).toHaveTextContent("2025")
		act(() => { setAdminMode(true); setAdminView(true) })
		expect(tile(`B${word} 1`).querySelector("[data-admin]")).not.toBeNull()
	})

	it("follows the Collection once the account and the roster load, one tick a tile", async () => {
		await open(which)
		setAccount(ACCOUNT)
		const ticked = () => tileEls().filter((element) => element.querySelector(".enc-tile__owned"))
		await waitFor(() => expect(ticked()).toHaveLength(3))
		expect(new Set(drawn)).toEqual(new Set([2, 3, 4].map((n) => `${word}-${n}`)))
		setAccount(null)
		expect(ticked()).toHaveLength(0)
	})
})

describe("the cards list", () => {
	it("follows the effect it is sorted by, and the ones it is filtered by", async () => {
		await open("cards")
		sortBy("effect")
		expect(await within(tile("Bcard 1")).findByText("Race Bonus 5%")).toBeInTheDocument()
		fireEvent.change(screen.getByRole("combobox", { name: "Effect to sort by" }), { target: { value: "30" } })
		expect(tile("Bcard 1")).toHaveTextContent("Skill Point Bonus 3")
		expect(tile("Ccard 2")).not.toHaveTextContent("Race Bonus")
		fireEvent.change(screen.getByRole("combobox", { name: "Add an effect" }), { target: { value: "15" } })
		expect(tile("Ccard 2")).toHaveTextContent("Race Bonus 5%")
	})

	it("follows the limit break an effect is read at", async () => {
		await open("cards")
		setAccount(ACCOUNT)
		sortBy("effect")
		expect(await within(tile("Ccard 2")).findByText("Race Bonus 5%")).toBeInTheDocument()
		fireEvent.click(await screen.findByRole("button", { name: /my limit break/i }))
		expect(tile("Ccard 2")).toHaveTextContent("Race Bonus 2%")
		expect(tile("Bcard 1")).not.toHaveTextContent("Race Bonus")
	})
})

describe("the umas list", () => {
	it("follows a favorite and an aptitude, and has her colours", async () => {
		await open("umas")
		// Signed in first, ticks and all: those change the list's answer, and would bring the favorite along with it.
		setAccount(ACCOUNT)
		await waitFor(() => expect(screen.getAllByTitle("Owned")).toHaveLength(3))
		expect(document.querySelectorAll("[data-oshi]")).toHaveLength(0)
		forget()
		setAccount({ ...ACCOUNT, oshi_uma_ids: [1] })
		expect(drawn).toEqual(["uma-1"])
		expect(tile("Buma 1").querySelector("[data-oshi]")).not.toBeNull()
		expect(document.querySelectorAll("[data-oshi]")).toHaveLength(1)
		expect(tile("Buma 1").innerHTML).toContain("#112233")
		sortBy("apt_turf")
		expect(tile("Buma 1")).toHaveTextContent(/Turf/)
	})
})

describe("the skills list", () => {
	it("draws only the new rows when it grows", async () => {
		await open("skills", 60)
		const before = tileEls()
		fireEvent.click(screen.getByRole("button", { name: "Show more" }))
		expect(tileEls()).toHaveLength(120)
		expect(tileEls().slice(0, 60)).toEqual(before)
		// A new row draws more than once as its popup sets itself up; the first sixty not at all.
		expect(new Set(drawn).size).toBe(60)
		expect(before.some((element) => drawn.some((name) => element.textContent?.includes(name)))).toBe(false)
	})

	it("follows the sort's own line, her colours once the catalogue lands, and a favorite", async () => {
		let land: (value: PvpCatalogue) => void = () => {}
		catalogue = new Promise((resolve) => { land = resolve })
		await open("skills", 60)
		const row = tile("Askill 1")
		expect(row.innerHTML).not.toContain("#112233")
		await act(async () => land(CATALOGUE))
		expect(row.innerHTML).toContain("#112233")
		expect(new Set(drawn)).toEqual(new Set(["Askill 1", "face-1"]))
		setAccount({ ...ACCOUNT, oshi_uma_ids: [1] })
		expect(row.querySelector("[data-oshi]")).not.toBeNull()
		expect(row).not.toHaveTextContent("ID 200000")
		sortBy("game_id")
		expect(tile("Askill 1")).toHaveTextContent("ID 200000")
	})
})

// ── The Collection ────────────────────────────────────────────────────────────

describe.each([["cards", "card", "limit break"], ["umas", "uma", "stars"]] as const)("the Collection's %s", (tab, word, edits) => {
	const buttons = () => [...document.querySelectorAll<HTMLElement>("[data-tile]")]
	const button = (n: number) => buttons().find((element) => new RegExp(`${word} ${n}(,|$)`).test(element.getAttribute("aria-label") ?? ""))!
	const box = () => screen.getByRole("searchbox")
	const type = (value: string) => fireEvent.change(box(), { target: { value } })
	const editor = () => screen.getByRole("dialog", { name: new RegExp(edits) })

	async function openTab() {
		const { CollectionPage } = await import("../components/collection/CollectionPage")
		render(<World address={`/app/collection?tab=${tab}`}><CollectionPage /></World>)
		setAccount(ACCOUNT)
		await waitFor(() => expect(buttons()).toHaveLength(COUNT))
		await act(async () => {})
		forget()
	}

	it("draws one tile again for one opened, changed, added and removed", async () => {
		await openTab()
		const all = new Set(buttons())
		fireEvent.click(button(2))
		expect(editor()).toBeInTheDocument()
		expect(drawn).toEqual([`${word}-2`])

		// The row it changes goes to the end of the roster, and the others move up.
		forget()
		fireEvent.click(within(editor()).getByRole("button", { name: tab === "cards" ? "MLB" : "5 stars" }))
		expect(new Set(drawn)).toEqual(new Set([`${word}-2`]))
		if (tab === "cards") {
			fireEvent.click(within(editor()).getByRole("button", { name: "One more spare copy" }))
			expect(button(2)).toHaveTextContent("+1")
			fireEvent.click(within(editor()).getByRole("button", { name: "One more spare copy" }))
			expect(button(2)).toHaveTextContent("+2")
		} else {
			expect(button(2).querySelectorAll(".art-on")).toHaveLength(5)
			fireEvent.click(within(editor()).getByRole("button", { name: "Potential 4" }))
			expect(button(2)).toHaveTextContent("P4")
		}

		forget()
		fireEvent.click(within(editor()).getByRole("button", { name: "Remove" }))
		expect(button(2)).toHaveAccessibleName(new RegExp(`${word} 2$`))
		expect(screen.queryByRole("dialog")).toBeNull()
		expect(new Set(drawn)).toEqual(new Set([`${word}-2`]))

		forget()
		fireEvent.click(button(7))
		expect(button(7)).toHaveAccessibleName(/, owned$/)
		expect(new Set(drawn)).toEqual(new Set([`${word}-7`]))
		expect(buttons().every((element) => all.has(element))).toBe(true)
	})

	it("opens one editor at a time, and draws nothing for a letter typed", async () => {
		await openTab()
		fireEvent.click(button(3))
		fireEvent.pointerDown(button(4))
		fireEvent.click(button(4))
		expect(screen.getAllByRole("dialog")).toHaveLength(1)
		expect(button(4)).toHaveAttribute("aria-expanded", "true")
		expect(button(3)).toHaveAttribute("aria-expanded", "false")
		fireEvent.keyDown(document, { key: "Escape" })
		expect(screen.queryByRole("dialog")).toBeNull()

		forget()
		const kept = button(3)
		type(word)
		expect(buttons()).toHaveLength(COUNT)
		type(`${word} 3`)
		expect(buttons()).toContain(kept)
		expect(drawn).toEqual([])
		type("")
		expect(button(3)).toBe(kept)
		expect(drawn).not.toContain(`${word}-3`)
	})

	it("follows what the player owns while it is filtered and sorted by it", async () => {
		await openTab()
		fireEvent.click(screen.getByRole("button", { name: /^Missing/ }))
		expect(buttons()).toHaveLength(COUNT - 3)
		fireEvent.click(button(9))
		expect(buttons()).toHaveLength(COUNT - 4)
		fireEvent.click(screen.getByRole("button", { name: /^Owned/ }))
		expect(buttons()).toHaveLength(4)
	})
})

describe("the Collection's umas", () => {
	it("follows a favorite and her count of veterans", async () => {
		const { CollectionPage } = await import("../components/collection/CollectionPage")
		veterans = [{ id: 1, uma: 5 }, { id: 2, uma: 5 }].map((row) => ({
			label: "", speed: 1, stamina: 1, power: 1, guts: 1, wit: 1, apt: APT, skills: [], rank_score: null, rank_grade: null, source: "manual",
			import_key: null, missing_from_import: false, memo: "", is_borrowed: false, trained_at: null, has_game_data: false,
			created_at: "2026-10-26T00:00:00Z", updated_at: "2026-10-26T00:00:00Z", ...row,
		}))
		render(<World address="/app/collection?tab=umas"><CollectionPage /></World>)
		setAccount(ACCOUNT)
		expect(await screen.findByRole("link", { name: "2 veterans" })).toHaveAttribute("href", "/app/collection?uma=5")
		expect(document.querySelector("[data-oshi]")).toBeNull()
		setAccount({ ...ACCOUNT, oshi_uma_ids: [6] })
		expect(document.querySelectorAll("[data-oshi]")).toHaveLength(1)
	})
})
