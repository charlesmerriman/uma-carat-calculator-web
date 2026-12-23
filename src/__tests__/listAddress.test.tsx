import { act, fireEvent, render, screen } from "@testing-library/react"
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useListAddress } from "../hooks/useListAddress"
import { resetRememberedFilters, useRememberedFilter, useRememberedPicks } from "../hooks/useRememberedFilter"
import { CARD_ADDRESS, SKILL_ADDRESS, UMA_ADDRESS } from "../utils/encyclopediaFilters"
import { readListAddress, writeListAddress } from "../utils/listAddress"

/** A list's filters in its address (utils/listAddress.ts), and the hook that keeps the two the same. */

const written = (filters: typeof CARD_ADDRESS, values: Record<string, string>, search = "") =>
	writeListAddress(search, filters, (key) => values[key] ?? null)

describe("the address", () => {
	it("round-trips every kind of filter, readable as it goes", () => {
		const cards = {
			"cards:query": "kitasan black", "cards:type": "speed,wit", "cards:rarity": "3", "cards:has-effect": "15,30",
			"cards:effect-match": "any", "cards:gold": "recovery", "cards:year": "2026,2027", "shared:where": "global",
			"cards:sort": "effect", "cards:sort-reversed": "1", "cards:effect": "15",
		}
		const search = written(CARD_ADDRESS, cards)
		expect(search).toBe("?q=kitasan+black&type=speed,wit&rarity=3&effect=15,30&match=any&gold=recovery&year=2026,2027&where=global&sort=effect&reverse=1&by=15")
		expect(readListAddress(search, CARD_ADDRESS)).toEqual(cards)
		const umas = { "umas:stars": "3", "umas:apt-distance": "mile,long", "umas:apt-mins": "mile:6", "umas:growth": "speed" }
		expect(readListAddress(written(UMA_ADDRESS, umas), UMA_ADDRESS)).toMatchObject(umas)
		const skills = { "skills:colour": "gold", "skills:type": "stat_speed", "skills:when": "final-corner" }
		expect(readListAddress(written(SKILL_ADDRESS, skills), SKILL_ADDRESS)).toMatchObject(skills)
	})

	it("says nothing for an old link, and everything once it names one filter", () => {
		expect(readListAddress("", CARD_ADDRESS)).toBeNull()
		expect(readListAddress("?utm_source=discord", CARD_ADDRESS)).toBeNull()
		expect(readListAddress("?type=speed", CARD_ADDRESS)).toMatchObject({ "cards:type": "speed", "cards:rarity": "", "shared:where": "" })
	})

	it("drops what isn't a choice, and never writes a default", () => {
		expect(readListAddress("?type=speed,pizza&rarity=9&effect=<b>", CARD_ADDRESS)).toMatchObject({ "cards:type": "speed", "cards:rarity": "", "cards:has-effect": "" })
		expect(readListAddress("?type=pizza", CARD_ADDRESS)).toBeNull()
		expect(written(CARD_ADDRESS, { "cards:sort": "name", "shared:where": "all" })).toBe("")
	})

	it("keeps the rest of the address, and never takes a name that means something else", () => {
		expect(written(CARD_ADDRESS, { "cards:type": "wit" }, "?utm_source=discord&type=speed")).toBe("?utm_source=discord&type=wit")
		for (const filter of [...CARD_ADDRESS, ...UMA_ADDRESS, ...SKILL_ADDRESS]) expect(["skill", "focus", "campaign"]).not.toContain(filter.param)
	})
})

function List() {
	useListAddress(CARD_ADDRESS)
	const [query, setQuery] = useRememberedFilter<string>("cards:query", "")
	const [types, setTypes] = useRememberedPicks("cards:type", ["speed", "wit"])
	const navigate = useNavigate()
	return (
		<>
			<p>types: {types.join() || "none"}</p>
			<input aria-label="query" value={query} onChange={(event) => setQuery(event.target.value)} />
			<button onClick={() => setTypes(["speed"])}>pick speed</button>
			<button onClick={() => setTypes(["speed", "wit"])}>pick both</button>
			<Link to="/card">a card</Link>
			<button onClick={() => void navigate("/app/cards?type=wit")}>a link</button>
		</>
	)
}

function Card() {
	const navigate = useNavigate()
	return (
		<>
			<button onClick={() => void navigate(-1)}>back</button>
			<Link to="/app/cards">breadcrumb</Link>
		</>
	)
}

const Address = () => <output>{useLocation().search}</output>
const address = () => screen.getByRole("status").textContent
const press = (name: string) => fireEvent.click(screen.getByText(name))

const open = (at: string) => render(
	<MemoryRouter initialEntries={["/start", at]}>
		<Address />
		<Routes>
			<Route path="/app/cards" element={<List />} />
			<Route path="/card" element={<Card />} />
			<Route path="/start" element={<p>the page before</p>} />
		</Routes>
	</MemoryRouter>
)

describe("useListAddress", () => {
	afterEach(() => vi.useRealTimers())

	it("opens a link with its filters on, in place of the tab's own", () => {
		sessionStorage.setItem("enc-filter:cards:rarity", "2")
		open("/app/cards?type=speed,wit")
		expect(screen.getByText("types: speed,wit")).toBeInTheDocument()
		expect(sessionStorage.getItem("enc-filter:cards:rarity")).toBeNull()
	})

	it("opens an old link with the tab's own filters, and writes them in", () => {
		sessionStorage.setItem("enc-filter:cards:type", "wit")
		open("/app/cards")
		expect(screen.getByText("types: wit")).toBeInTheDocument()
		expect(address()).toBe("?type=wit")
	})

	it("follows the filters without filling the history: Back leaves the list", () => {
		open("/app/cards")
		press("pick speed")
		expect(address()).toBe("?type=speed")
		press("pick both")
		expect(address()).toBe("?type=speed,wit")
		press("a card")
		press("back")
		expect(screen.getByText("types: speed,wit")).toBeInTheDocument()
		press("a card")
		press("breadcrumb")
		expect(screen.getByText("types: speed,wit")).toBeInTheDocument()
		expect(address()).toBe("?type=speed,wit")
		act(() => resetRememberedFilters("cards"))
		expect(address()).toBe("")
		expect(screen.getByText("types: none")).toBeInTheDocument()
	})

	it("takes a link followed while already on the list", () => {
		open("/app/cards?type=speed")
		press("a link")
		expect(screen.getByText("types: wit")).toBeInTheDocument()
		expect(address()).toBe("?type=wit")
	})

	it("keeps a setting another list changed since, on the way back", () => {
		open("/app/cards?type=speed&where=jp")
		press("a card")
		// "Where" is every list's: set on the Umas list in between.
		sessionStorage.setItem("enc-filter:shared:where", "global")
		press("back")
		expect(address()).toBe("?type=speed&where=global")
	})

	it("waits for a pause in typing before writing the search", () => {
		vi.useFakeTimers()
		open("/app/cards")
		for (const text of ["k", "ki", "kit"]) fireEvent.change(screen.getByLabelText("query"), { target: { value: text } })
		expect(address()).toBe("")
		act(() => vi.advanceTimersByTime(500))
		expect(address()).toBe("?q=kit")
	})
})
