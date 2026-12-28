import { describe, expect, it } from "vitest"
import type { SparkKind, SparkName, TrainedUma } from "../types/trainedUma"
import {
	NO_VETERAN_PICKS, askedSparks, changeNeed, findSparks, knownVeteranPicks, mostStars, onlyFavorites, parentsSparks, readSparksHeld,
	sortVeterans, tileSparks, toggleNeed, veteranOffer, veteranPasses,
	type SparkNeed, type SparksHeld, type VeteranOrder, type VeteranPicks,
} from "../utils/veteranFilters"
import { ALL_A, BLANK, makeVeteran } from "./fixtures/teamTrialsFixture"

/** What the windows that pick a veteran filter and sort by (utils/veteranFilters.ts). */

/** Nobody's sparks: what a test that asks for none reads. */
const NONE: SparksHeld = new Map()

const picks = (next: Partial<VeteranPicks>): VeteranPicks => ({ ...NO_VETERAN_PICKS, ...next })

describe("sorting veterans", () => {
	const row = (name: string, extra: Partial<TrainedUma>) => ({ uma: { name }, veteran: makeVeteran(1, 1, extra) })
	// As the API sends them: newest first, an undated one by the day she was added.
	const ROWS = [
		row("Rice Shower", { trained_at: "2026-12-20T10:00:00Z", rank_score: 14102 }),
		row("Typed by hand", { trained_at: null, created_at: "2026-12-15T10:00:00Z", rank_score: null }),
		row("Agnes Digital", { trained_at: "2026-12-10T10:00:00Z", created_at: "2026-12-26T10:00:00Z", rank_score: 16240 }),
		row("Oguri Cap", { trained_at: "2026-12-01T10:00:00Z", rank_score: 15820 }),
	]
	const names = (order: VeteranOrder, reversed = false, rows = ROWS) => sortVeterans(rows, order, reversed).map(({ uma }) => uma.name)

	it("goes by date, one with no training date by the day she was added", () => {
		expect(names("trained")).toEqual(["Rice Shower", "Typed by hand", "Agnes Digital", "Oguri Cap"])
		expect(names("trained", true)).toEqual(["Oguri Cap", "Agnes Digital", "Typed by hand", "Rice Shower"])
	})

	it("goes by rating, one with none last both ways round", () => {
		expect(names("score")).toEqual(["Agnes Digital", "Oguri Cap", "Rice Shower", "Typed by hand"])
		expect(names("score", true)).toEqual(["Rice Shower", "Oguri Cap", "Agnes Digital", "Typed by hand"])
	})

	it("goes by a window's own figure, one with none last both ways round", () => {
		const figure = ({ uma }: { uma: { name: string } }) => ({ "Rice Shower": 700, "Oguri Cap": 1200, "Agnes Digital": 0 })[uma.name] ?? null
		const named = (reversed: boolean) => sortVeterans(ROWS, "offer", reversed, figure).map(({ uma }) => uma.name)
		expect(named(false)).toEqual(["Oguri Cap", "Rice Shower", "Agnes Digital", "Typed by hand"])
		expect(named(true)).toEqual(["Agnes Digital", "Rice Shower", "Oguri Cap", "Typed by hand"])
	})

	it("goes by name", () => {
		expect(names("name")).toEqual(["Agnes Digital", "Oguri Cap", "Rice Shower", "Typed by hand"])
		expect(names("name", true)).toEqual(["Typed by hand", "Rice Shower", "Oguri Cap", "Agnes Digital"])
	})

	it("goes by a stat, highest first, not by rating", () => {
		const rows = [row("A", { speed: 900, wit: 500, rank_score: 3 }), row("B", { speed: 1100, wit: 400, rank_score: 1 }), row("C", { speed: 1000, wit: 600, rank_score: 2 })]
		expect(names("speed", false, rows)).toEqual(["B", "C", "A"])
		expect(names("speed", true, rows)).toEqual(["A", "C", "B"])
		expect(names("wit", false, rows)).toEqual(["C", "A", "B"])
	})

	it("leaves equal ones in the order they came, both ways round, and the list it was given alone", () => {
		const same = [row("B", { trained_at: null, created_at: "" }), row("A", { trained_at: null, created_at: "" })]
		for (const order of ["trained", "score"] as const) {
			expect(names(order, false, same)).toEqual(["B", "A"])
			expect(names(order, true, same)).toEqual(["B", "A"])
		}
		expect(same.map(({ uma }) => uma.name)).toEqual(["B", "A"])
	})
})

describe("filtering veterans", () => {
	it("holds every letter asked for, each at its own lowest grade, and never passes one that isn't known", () => {
		const mile = makeVeteran(1, 1, { apt: { ...ALL_A, dirt: 5 } })
		expect(veteranPasses(mile, NO_VETERAN_PICKS, NONE)).toBe(true)
		expect(veteranPasses(mile, picks({ aptitudes: ["mile"] }), NONE)).toBe(true)
		expect(veteranPasses(mile, picks({ aptitudes: ["mile"], mins: { mile: "8" } }), NONE)).toBe(false)
		expect(veteranPasses(mile, picks({ aptitudes: ["mile", "dirt"] }), NONE)).toBe(false)
		expect(veteranPasses(mile, picks({ aptitudes: ["mile", "dirt"], mins: { dirt: "5" } }), NONE)).toBe(true)
		expect(veteranPasses(makeVeteran(2, 1, { apt: BLANK }), picks({ aptitudes: ["mile"], mins: { mile: "1" } }), NONE)).toBe(false)
	})

	const carrot = makeVeteran(1, 1, { is_locked: true, favorite_icon: 1 })
	const heart = makeVeteran(2, 1, { is_locked: true, favorite_icon: 2 })
	const noIcon = makeVeteran(3, 1, { is_locked: true, favorite_icon: null })
	const plain = makeVeteran(4, 1, { is_locked: false, favorite_icon: null })
	const older = makeVeteran(5, 1)
	const ALL = [carrot, heart, noIcon, plain, older]
	const kept = (...favorites: VeteranPicks["favorites"]) => ALL.filter((veteran) => veteranPasses(veteran, picks({ favorites }), NONE)).map(({ id }) => id)

	it("reads the lock for the switch and the icon for the chips", () => {
		expect(kept("any")).toEqual([1, 2, 3])
		expect(kept("1")).toEqual([1])
		expect(kept("1", "2")).toEqual([1, 2])
		// A favorite with no icon we can read is both a favorite and without an icon.
		expect(kept("none")).toEqual([3, 4, 5])
		expect(kept("1", "none")).toEqual([1, 3, 4, 5])
	})

	it("lights the switch while only favorites are listed", () => {
		expect(onlyFavorites([])).toBe(false)
		expect(onlyFavorites(["any"])).toBe(true)
		expect(onlyFavorites(["1", "2"])).toBe(true)
		expect(onlyFavorites(["1", "none"])).toBe(false)
	})

	it("offers the icons in use, and drops a remembered pick nobody has any more", () => {
		const offer = veteranOffer([heart, plain, carrot, heart], "parent", NONE)
		expect(offer).toEqual({ favorites: true, icons: [1, 2], sparks: [] })
		expect(knownVeteranPicks(picks({ favorites: ["1", "7", "none"] }), offer).favorites).toEqual(["1", "none"])
		expect(knownVeteranPicks(picks({ favorites: ["any"] }), offer).favorites).toEqual(["any"])
		const nobody = veteranOffer([plain, older], "parent", NONE)
		expect(nobody).toEqual({ favorites: false, icons: [], sparks: [] })
		expect(knownVeteranPicks(picks({ aptitudes: ["mile"], favorites: ["any", "none", "1"] }), nobody)).toEqual(picks({ aptitudes: ["mile"] }))
	})
})

describe("filtering veterans by their sparks", () => {
	/** "p:Medium:3" as the API's own row. */
	const KINDS: Record<string, SparkKind> = { b: "stat", p: "aptitude", g: "unique", w: "skill", r: "race", c: "carnival" }
	/** What GET /trained-umas/sparks answers for these veterans, each written as [hers, one parent's, the other's]. */
	function held(veterans: Record<number, [string, string, string]>): SparksHeld {
		const ids = new Map<string, number>()
		const sparks: Record<string, SparkName> = {}
		const idOf = (text: string) => {
			if (!ids.has(text)) {
				const [kind, name, stars] = text.split(":")
				ids.set(text, 100 + ids.size)
				sparks[String(ids.get(text))] = { kind: KINDS[kind], name, stars: Number(stars) }
			}
			return ids.get(text)!
		}
		const lists = Object.entries(veterans).map(([id, each]) => [id, each.map((list) => (list ? list.split(", ").map(idOf) : []))])
		return readSparksHeld({ sparks, veterans: Object.fromEntries(lists) })
	}
	const need = (name: string, stars: number, where: SparkNeed["where"], kind: SparkKind = "aptitude"): SparkNeed => ({ kind, name, stars, where })

	const OGURI = 1, RICE = 2, DIGITAL = 3, MCQUEEN = 4, FALCON = 5, HAND = 6
	const HELD = held({
		[OGURI]: ["b:Speed:3, p:Medium:3, g:Triumphant Pulse:2, w:Corner Recovery:2, r:Arima Kinen:2", "p:Dirt:2, w:Corner Recovery:1", "p:Long:1"],
		[RICE]: ["p:Medium:3, w:Corner Recovery:3", "p:Long:2", "p:Dirt:1"],
		[DIGITAL]: ["p:Dirt:3", "p:Medium:3", "p:Long:1"],
		[MCQUEEN]: ["p:Long:3", "p:Medium:2", "p:Long:2"],
		[FALCON]: ["p:Dirt:3, c:Carnival Bonus:1", "p:Dirt:3, w:Tail Held High:1", "p:Dirt:3"],
	})
	// The last one typed by hand: the answer doesn't have her.
	const VETERANS = [OGURI, RICE, DIGITAL, MCQUEEN, FALCON, HAND].map((id) => makeVeteran(id, id))
	const listed = (...needs: SparkNeed[]) => VETERANS.filter((veteran) => veteranPasses(veteran, picks({ needs }), HELD)).map(({ id }) => id)

	const ON_HER = need("Medium", 3, "her")
	const ANY_DIRT = need("Dirt", 1, "all")
	const ANY_LONG = need("Long", 1, "all")

	it.each([
		["Oguri Cap", OGURI, true, true, true, true],
		["Rice Shower", RICE, true, true, true, true],
		// The same three sparks as Oguri Cap, but the Medium is one step further back.
		["Agnes Digital", DIGITAL, false, true, true, false],
		["Mejiro McQueen", MCQUEEN, false, false, true, false],
	])("reads the plan's example: %s", (_name, id, medium, dirt, long, all) => {
		expect([listed(ON_HER), listed(ANY_DIRT), listed(ANY_LONG), listed(ON_HER, ANY_DIRT, ANY_LONG)].map((ids) => ids.includes(id))).toEqual([medium, dirt, long, all])
	})

	it("adds the stars up over the place asked for", () => {
		// 3 on each of the three: the only way to nine.
		expect(listed(need("Dirt", 9, "all"))).toEqual([FALCON])
		expect(listed(need("Dirt", 6, "parents"))).toEqual([FALCON])
		expect(listed(need("Medium", 3, "parents"))).toEqual([DIGITAL])
		expect(listed(need("Long", 5, "all"))).toEqual([MCQUEEN])
		// A white one the same way: 2 on her and 1 on a parent, or 3 on her.
		expect(listed(need("Corner Recovery", 3, "all", "skill"))).toEqual([OGURI, RICE])
		expect(listed(need("Corner Recovery", 3, "her", "skill"))).toEqual([RICE])
	})

	it("never passes one whose sparks aren't known, and lists her again once nothing is asked", () => {
		expect(listed(need("Dirt", 1, "all"))).not.toContain(HAND)
		expect(listed()).toContain(HAND)
	})

	it("starts a spark at the window's widest place, and takes it off when asked for again", () => {
		const dirt = { kind: "aptitude", name: "Dirt" } as const
		expect(toggleNeed([ON_HER], dirt, "parent")).toEqual([ON_HER, ANY_DIRT])
		expect(toggleNeed([ON_HER, ANY_DIRT], dirt, "parent")).toEqual([ON_HER])
		// Under a parent only her own sparks reach the trainee.
		expect(toggleNeed([], dirt, "under")).toEqual([need("Dirt", 1, "her")])
	})

	it("lowers the stars to what a smaller place can hold, and leaves them in a bigger one", () => {
		const nine = need("Dirt", 9, "all")
		expect(changeNeed([ON_HER, nine], nine, { where: "parents" })).toEqual([ON_HER, need("Dirt", 6, "parents")])
		expect(changeNeed([nine], nine, { where: "her" })).toEqual([need("Dirt", 3, "her")])
		expect(changeNeed([ON_HER], ON_HER, { where: "all" })).toEqual([need("Medium", 3, "all")])
	})

	it("stops a green spark at three stars wherever it sits: it is one outfit's own", () => {
		expect((["all", "her", "parents"] as const).map((where) => mostStars("unique", where))).toEqual([3, 3, 3])
		expect((["all", "her", "parents"] as const).map((where) => mostStars("skill", where))).toEqual([9, 3, 6])
	})

	it("offers the green and white sparks they hold where the window counts them", () => {
		const names = (window: "parent" | "under", veterans = VETERANS) => {
			const { sparks } = veteranOffer(veterans, window, HELD)
			return typeof sparks === "string" ? sparks : sparks.map(({ name }) => name)
		}
		// By name, each once, and never the carnival bonus.
		expect(names("parent")).toEqual(["Arima Kinen", "Corner Recovery", "Tail Held High", "Triumphant Pulse"])
		// Tail Held High is only on Smart Falcon's parent.
		expect(names("under")).toEqual(["Arima Kinen", "Corner Recovery", "Triumphant Pulse"])
		// Only what the window's own veterans hold.
		expect(names("parent", VETERANS.filter(({ id }) => id !== OGURI))).toEqual(["Corner Recovery", "Tail Held High"])
	})

	it("finds them by the site's name search, eight at most, without the ones asked for", () => {
		const choices = ["Corner Recovery", "Swinging Maestro", "Arima Kinen", "OMG! (ﾟ∀ﾟ) The Final Sprint!"].map((name) => ({ kind: "skill" as const, name }))
		const found = (query: string, needs: SparkNeed[] = []) => findSparks(choices, query, needs).map(({ name }) => name)
		expect(found("ma")).toEqual(["Swinging Maestro", "Arima Kinen"])
		expect(found("omg final")).toHaveLength(1)
		expect(found("ma", [need("Arima Kinen", 1, "all", "skill")])).toEqual(["Swinging Maestro"])
		expect([found(""), found(" ! ")]).toEqual([[], []])
		expect(findSparks(Array.from({ length: 20 }, (_, index) => ({ kind: "race" as const, name: `Race ${index}` })), "race", [])).toHaveLength(8)
	})

	it("drops a remembered white spark nobody holds any more, and keeps a blue or pink one, whose chip is always there", () => {
		const gone = need("Tail Held High", 1, "all", "skill")
		const turf = need("Turf", 1, "all")
		const needs = [ON_HER, gone, turf]
		const left = (sparks: ReturnType<typeof veteranOffer>["sparks"]) => knownVeteranPicks(picks({ needs }), { favorites: false, icons: [], sparks }).needs
		expect(left([{ kind: "skill", name: "Corner Recovery" }])).toEqual([ON_HER, turf])
		// Not in yet: they all stand. Didn't load: none of them filters.
		expect(left("loading")).toEqual(needs)
		expect(left("failed")).toEqual([])
	})

	it("names on her tile what was asked for, and what her parents carry of it", () => {
		const oguri = HELD.get(OGURI)!.her
		const read = (...needs: SparkNeed[]) => {
			const { named, whites } = tileSparks(oguri, needs)
			return [named.map(({ name }) => name), whites]
		}
		expect(read()).toEqual([["Speed", "Medium", "Triumphant Pulse"], 2])
		expect(read(need("Corner Recovery", 3, "all", "skill"))).toEqual([["Speed", "Medium", "Triumphant Pulse", "Corner Recovery"], 1])
		const theirs = (id: number, ...needs: SparkNeed[]) => parentsSparks(HELD, id, needs).map(({ name, stars }) => `${name} ${stars}`)
		expect(theirs(OGURI, ON_HER, ANY_DIRT, ANY_LONG)).toEqual(["Dirt 2", "Long 1"])
		expect(theirs(FALCON, need("Dirt", 9, "all"))).toEqual(["Dirt 3", "Dirt 3"])
		// Asked for on her: her parents' don't count, so they aren't why she is here.
		expect(theirs(DIGITAL, need("Medium", 1, "her"))).toEqual([])
		expect(theirs(HAND, ANY_DIRT)).toEqual([])
	})

	it("says what she is listed for alone, hers and her parents', each where it was asked for", () => {
		const said = (id: number, ...needs: SparkNeed[]) => {
			const { her, parents } = askedSparks(HELD, id, needs)
			return [her, parents].map((sparks) => sparks.map(({ name, stars }) => `${name} ${stars}`))
		}
		expect(said(OGURI, ON_HER, ANY_DIRT)).toEqual([["Medium 3"], ["Dirt 2"]])
		expect(said(FALCON, need("Dirt", 6, "parents"))).toEqual([[], ["Dirt 3", "Dirt 3"]])
		expect(said(HAND, ANY_DIRT)).toEqual([[], []])
	})
})
