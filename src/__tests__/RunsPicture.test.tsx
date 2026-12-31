/**
 * A Champions Meeting's or a League of Heroes' results as a picture: what it
 * prints, and the button on the Runs page (whether the button shows at all is in RunsView.test.tsx). The
 * drawing itself (html-to-image) needs a real browser, so it is stubbed; it was
 * checked by hand in headless Chrome.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { RunsPicture } from "../components/pvp/share/RunsPicture"
import { ShareRunsButton } from "../components/pvp/share/ShareRunsButton"
import type { RaceEvent } from "../types"
import type { CatalogueUma } from "../types/pvpTeam"
import type { PvpRun, PvpRunRace, PvpRunRunner } from "../types/pvpRun"
import { lohFigures, runsKey, runsPictureFilename, titleMetal } from "../utils/runsPicture"
import { downloadImage, renderNodeToPng } from "../utils/shareImage"
import { GOLD_SHIP, MARUZENSKY, OGURI, UNNAMED_WINS_DAY } from "../test/unnamedWins"
import { makeVeteran } from "./fixtures/teamTrialsFixture"

vi.mock("../utils/shareImage", () => ({
	renderNodeToPng: vi.fn(() => Promise.resolve({ blob: new Blob(["png"], { type: "image/png" }), missingArt: 0 })),
	shareSupport: () => ({ copy: false, share: false, preferShare: false }),
	newDrawCache: () => ({ fonts: new Map(), images: new Map() }),
	copyImage: vi.fn(),
	shareImageFile: vi.fn(),
	downloadImage: vi.fn(),
}))
let displayName = ""
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ account: displayName ? { display_name: displayName, avatar_url: null } : null, isLoggedIn: !!displayName }),
}))

const NOW = new Date("2026-12-23T12:00:00Z")
const EVENT = {
	id: 22, event_type: "champions_meeting", cm_number: 22, name: "Champions Meeting 22 Aquarius Cup",
	start_date: "2026-11-23T22:00:00Z", end_date: "2026-11-29T21:59:59Z", image: "https://example.test/cm22.jpg",
} as unknown as RaceEvent

const uma = (id: number, name: string) => ({ id, name, image: null, portrait: null }) as unknown as CatalogueUma
const UMAS = new Map([uma(1, "Oguri Cap (Christmas)"), uma(2, "Maruzensky"), uma(3, "Gold Ship"), uma(4, "Never Raced")].map((entry) => [entry.id, entry]))

/** Oguri with the veteran given, Maruzensky and Gold Ship. */
const lineup = (veteran: number | null = null): PvpRunRunner[] => [
	{ position: 0, uma: 1, style: "pace", trained_uma: veteran },
	{ position: 1, uma: 2, style: "front", trained_uma: null },
	{ position: 2, uma: 3, style: "end", trained_uma: null },
]
/** "01-" is a win by spot 0, one by spot 1 and a loss. */
const races = (wins: string): PvpRunRace[] => [...wins].map((win, index) => ({ race: index + 1, winner: win === "-" ? null : Number(win) }))
const ticket = (day: number, number: number, wins: string, extra: Partial<PvpRun> = {}): PvpRun => ({
	kind: "cm", event: 22, stage: "day", day, ticket: number, runners: lineup(), races: races(wins),
	finals_group: "", placement: null, note: "", skipped: false, team: null, updated_at: "", ...extra,
})
const final = (extra: Partial<PvpRun> = {}): PvpRun => ticket(1, 1, "1", { stage: "final", day: null, ticket: null, finals_group: "A", placement: 1, ...extra })

const placed = (race: PvpRunRace, place: number): PvpRunRace => ({ ...race, places: [{ position: 0, place }] })

/**
 * 8 of 13 races over three raced tickets: Oguri 4, Maruzensky 3, Gold Ship 1.
 * Oguri ran the first two with veteran 50 and the third with 51, and has a
 * place in two races (1st and 4th).
 */
const RUNS: PvpRun[] = [
	ticket(1, 1, "01-0-", { runners: lineup(50), races: [placed(races("0")[0], 1), { race: 2, winner: 1 }, placed({ race: 3, winner: null }, 4), { race: 4, winner: 0 }, { race: 5, winner: null }], note: "Private note" }),
	ticket(1, 2, "0112-", { runners: lineup(50) }),
	ticket(1, 3, "", { runners: [], skipped: true }),
	// Stopped after three.
	ticket(2, 1, "--0", { runners: lineup(51), skipped: true }),
	// A lineup and nothing raced: no card for the uma who only stood here.
	ticket(2, 2, "", { runners: [{ position: 0, uma: 4, style: "late", trained_uma: null }] }),
]
const VETERANS = [makeVeteran(50, 1, { label: "Main Oguri", rank_score: 17020, rank_grade: 14 }), makeVeteran(51, 1, { label: "Spare Oguri", rank_score: 15000, rank_grade: 14 })]

function renderPicture(props: Partial<Parameters<typeof RunsPicture>[0]> = {}) {
	return render(
		<RunsPicture event={EVENT} runs={RUNS} umasById={UMAS} isFavorite={() => false} veterans={null} ownerName={null} ownerPicture={null} now={NOW} {...props} />
	)
}
const block = (name: string) => within(screen.getByRole("region", { name }))
const day = (number: number) => screen.getByRole("region", { name: `Day ${number}` })
const ticketLine = (dayNumber: number, number: number) => within(day(dayNumber)).getByRole("group", { name: `Ticket ${number}` })

describe("RunsPicture", () => {
	it("prints the win rate over the day tickets, never the Finals race", () => {
		const { container } = renderPicture({ runs: [...RUNS, final()] })
		expect(screen.getByRole("heading", { name: "My Aquarius Cup Results" })).toBeInTheDocument()
		expect(screen.getByText("Champions Meeting 22")).toBeInTheDocument()
		expect(block("Win rate").getByText("62%")).toBeInTheDocument()
		expect(block("Win rate").getByText("8 of 13 races")).toBeInTheDocument()
		expect(container.querySelector("img.share-picture-art")).toHaveAttribute("src", "https://example.test/cm22.jpg")
		// The ad network fills every footer on the page, and a note is the player's own.
		expect(container.querySelector("footer")).toBeNull()
		expect(screen.queryByText("Private note")).not.toBeInTheDocument()
	})

	it("gives each uma that raced a card, with places only where some are logged", () => {
		renderPicture()
		const oguri = block("Oguri Cap")
		expect(oguri.getByText("Christmas")).toBeInTheDocument()
		expect(oguri.getByText("Pace")).toBeInTheDocument()
		expect(oguri.getByText("31%")).toBeInTheDocument()
		expect(oguri.getByText("4 of 13 won")).toBeInTheDocument()
		expect(oguri.getByText("Average place 2.5 · top 3 in 1 of 2")).toBeInTheDocument()
		expect(block("Maruzensky").getByText("3 of 13 won")).toBeInTheDocument()
		expect(block("Maruzensky").queryByText(/Average place/)).not.toBeInTheDocument()
		expect(screen.queryByText("Never Raced")).not.toBeInTheDocument()
	})

	it("gives the wins nobody was named for a card and a check of their own", () => {
		renderPicture({ runs: UNNAMED_WINS_DAY, umasById: new Map([uma(OGURI, "Oguri Cap"), uma(MARUZENSKY, "Maruzensky"), uma(GOLD_SHIP, "Gold Ship")].map((entry) => [entry.id, entry])) })
		expect(block("Win rate").getByText("10 of 18 races")).toBeInTheDocument()
		expect(block("Oguri Cap").getByText("3 of 18 won")).toBeInTheDocument()
		expect(block("Not sure who").getByText("22%")).toBeInTheDocument()
		expect(block("Not sure who").getByText("4 of 18 won")).toBeInTheDocument()
		expect(within(ticketLine(1, 2)).getAllByRole("img", { name: "Won, not sure who" })).toHaveLength(3)
		expect(ticketLine(1, 2)).toHaveTextContent("3/5")
	})

	it("draws every ticket of a round in each of its states", () => {
		renderPicture()
		expect(block("Round 1").getByText("4 of 5")).toBeInTheDocument()
		expect(within(day(1)).getByText("7 of 10 won")).toBeInTheDocument()
		const squares = (line: HTMLElement) => within(line).queryAllByRole("img").map((square) => square.getAttribute("aria-label") ?? "Won")
		expect(ticketLine(1, 1)).toHaveTextContent("3/5")
		expect(squares(ticketLine(1, 1)).filter((square) => square === "Lost")).toHaveLength(2)
		expect(ticketLine(1, 3)).toHaveTextContent("Ticket 3Skipped")
		// Stopped after three: two races never ran. Not logged: five empty squares.
		expect(ticketLine(2, 1)).toHaveTextContent("1/3")
		expect(squares(ticketLine(2, 1)).filter((square) => square === "Never ran")).toHaveLength(2)
		expect(squares(ticketLine(2, 4))).toEqual(Array(5).fill("Not run"))
		expect(ticketLine(2, 4)).toHaveTextContent("–")
		// Round 2 hasn't begun: forty empty squares say nothing.
		expect(screen.queryByRole("region", { name: "Round 2" })).not.toBeInTheDocument()
	})

	it("shows the Finals only once it has a result", () => {
		const { rerender } = renderPicture()
		const show = (runs: PvpRun[]) =>
			rerender(<RunsPicture event={EVENT} runs={runs} umasById={UMAS} isFavorite={() => false} veterans={null} ownerName={null} ownerPicture={null} now={NOW} />)
		expect(screen.queryByRole("region", { name: "Finals" })).not.toBeInTheDocument()
		show([...RUNS, final({ races: [], placement: null })])
		expect(screen.queryByRole("region", { name: "Finals" })).not.toBeInTheDocument()

		show([...RUNS, final()])
		expect(block("Finals").getByText("1st")).toBeInTheDocument()
		// The game's own lettering, so its words are the image's alt text.
		expect(block("Finals").getByRole("img", { name: "Group A" })).toBeInTheDocument()

		// A race without a placement, and a group never set.
		show([...RUNS, final({ races: races("-"), placement: null, finals_group: "" })])
		expect(block("Finals").getByText("Lost")).toBeInTheDocument()
		expect(block("Finals").queryByRole("img", { name: /Group/ })).not.toBeInTheDocument()

		// Missed is a result, unlike not logged: said in words, with no faces under it.
		show([...RUNS, final({ races: [], placement: null, finals_group: "", missed_finals: true })])
		expect(block("Finals").getByText("Did not qualify")).toBeInTheDocument()
		expect(block("Finals").queryAllByRole("img")).toHaveLength(0)
	})

	it("crowns the Finals winner in either group, but not one a 2nd place contradicts", () => {
		for (const [group, placement, crowns] of [["A", 1, 1], ["B", 1, 1], ["A", 2, 0]] as const) {
			const { unmount } = renderPicture({ runs: [...RUNS, final({ finals_group: group, placement })] })
			// The crown is the block's only drawn icon.
			expect(screen.getByRole("region", { name: "Finals" }).querySelectorAll("svg")).toHaveLength(crowns)
			unmount()
		}
	})

	it("gives the Finals box the metal of a Group A title, and leaves every other box plain", () => {
		const metal = (extra: Partial<PvpRun>) => {
			const { unmount } = renderPicture({ runs: [...RUNS, final(extra)] })
			const drawn = screen.getByRole("region", { name: "Finals" }).getAttribute("data-metal")
			unmount()
			return drawn
		}
		expect(metal({ finals_league: "graded" })).toBe("platinum")
		expect(metal({ finals_league: "open", placement: 3, races: races("-") })).toBe("bronze")
		expect(metal({ finals_league: "graded", finals_group: "B" })).toBeNull()
		// An API from before the field sends none.
		expect(metal({})).toBeNull()
		// Won, with no placement logged: not a title the site may guess.
		expect(metal({ finals_league: "graded", placement: null })).toBeNull()
	})

	it("is the Finals alone when nothing else is logged", () => {
		renderPicture({ runs: [final()] })
		const finals = block("Finals")
		expect(finals.getByText("1st")).toBeInTheDocument()
		// No cards below to name them, so the block does.
		expect(finals.getByText("Maruzensky")).toBeInTheDocument()
		expect(screen.queryByText("Win rate")).not.toBeInTheDocument()
		expect(screen.queryByText("By Uma")).not.toBeInTheDocument()
		expect(screen.queryByText(/^Round/)).not.toBeInTheDocument()
		expect(screen.queryByText("–")).not.toBeInTheDocument()
		expect(screen.queryByText(/0 of 0/)).not.toBeInTheDocument()
	})

	it("adds up two veterans of one uma while they are hidden, and tells them apart when shown", () => {
		const { unmount } = renderPicture()
		expect(screen.getAllByRole("region", { name: "Oguri Cap" })).toHaveLength(1)
		unmount()
		renderPicture({ veterans: VETERANS })
		const cards = screen.getAllByRole("region", { name: "Oguri Cap" })
		expect(cards).toHaveLength(2)
		expect(within(cards[0]).getByText("Main Oguri · A+ 17,020")).toBeInTheDocument()
		expect(within(cards[0]).getByText("3 of 10 won")).toBeInTheDocument()
		expect(within(cards[1]).getByText("Spare Oguri · A+ 15,000")).toBeInTheDocument()
		expect(within(cards[1]).getByText("1 of 3 won")).toBeInTheDocument()
	})

	it("says which card had no veteran, a deleted one included", () => {
		// Veteran 51 is gone from the list.
		renderPicture({ veterans: [VETERANS[0]] })
		const cards = screen.getAllByRole("region", { name: "Oguri Cap" })
		expect(within(cards[1]).getByText("No veteran picked")).toBeInTheDocument()
		// Only where an uma has two cards: Maruzensky's needs no explaining.
		expect(block("Maruzensky").queryByText("No veteran picked")).not.toBeInTheDocument()
	})

	it("names the owner only when asked to", () => {
		renderPicture({ ownerName: "CarrotRun" })
		expect(screen.getByRole("heading", { name: "CarrotRun's Aquarius Cup Results" })).toBeInTheDocument()
	})
})

const LOH = { id: 1, event_type: "league_of_heroes", loh_number: 1, name: "League of Heroes 1", start_date: "2027-01-23T22:00:00Z", end_date: "2027-02-01T21:59:59Z", image: null } as unknown as RaceEvent
/** A LoH race: the three places, spot 0 first. The winner is whoever was 1st. */
const scored = (race: number, ...finish: number[]): PvpRunRace => ({
	race, winner: finish.includes(1) ? finish.indexOf(1) : null, places: finish.map((place, position) => ({ position, place })),
})
const lohTicket = (five: number, number: number, list: PvpRunRace[], extra: Partial<PvpRun> = {}) => ticket(five, number, "", { kind: "loh", event: 1, races: list, ...extra })
/**
 * Ticket 1: 100+30+10 = 140, then a lost 60+40+20 = 120, so 260 of two races.
 * Ticket 7: Gold Ship's 100+20+10 = 130, stopped there.
 * 390 points on two tickets: Maruzensky 100+40+20 = 160, Oguri 30+60+10 = 100, Gold Ship 10+20+100 = 130.
 */
const LOH_RUNS = [
	lohTicket(1, 1, [scored(1, 4, 1, 11), scored(2, 2, 3, 5)]),
	lohTicket(2, 2, [scored(1, 12, 5, 1)], { skipped: true }),
	ticket(1, 1, "", { kind: "loh", event: 1, stage: "final", day: null, ticket: null, placement: 12345 }),
]
/** A won race's face has no picture in this catalogue, so FramedUma draws it with no role: it's the square the names leave out. */
const squares = (name: string) => within(screen.getByRole("group", { name })).queryAllByRole("img").map((square) => square.getAttribute("aria-label"))

describe("RunsPicture of a League of Heroes", () => {
	it("leads with the points, the best ticket and the placement, with no Finals", () => {
		renderPicture({ event: LOH, runs: LOH_RUNS })
		expect(screen.getByRole("heading", { name: "My League of Heroes 1 Results" })).toBeInTheDocument()
		// The 4,000 every player starts with is in the total, as on the page.
		expect(block("Points").getByText("4,390")).toBeInTheDocument()
		expect(block("Points").getByText("195 per ticket")).toBeInTheDocument()
		expect(block("Best ticket").getByText("260")).toBeInTheDocument()
		expect(block("Placement").getByText("12,345th")).toBeInTheDocument()
		expect(screen.queryByRole("region", { name: "Finals" })).not.toBeInTheDocument()
		expect(screen.queryByText(/Win rate|Round|Champions Meeting/)).not.toBeInTheDocument()
	})

	it("leaves out the best ticket and the placement until there is one", () => {
		renderPicture({ event: LOH, runs: [lohTicket(1, 1, races("0-"))] })
		expect(screen.queryByRole("region", { name: "Best ticket" })).not.toBeInTheDocument()
		expect(screen.queryByRole("region", { name: "Placement" })).not.toBeInTheDocument()
	})

	it("lists the umas by their points", () => {
		expect(lohFigures(LOH_RUNS, null).umas.map(({ uma: id, figure, detail }) => [id, figure, detail])).toEqual([
			[2, "160", "53 a race"],
			[3, "130", "43 a race"],
			[1, "100", "33 a race"],
		])
	})

	it("prints the points a lost race scored, and the page's fives with something in them", () => {
		renderPicture({ event: LOH, runs: LOH_RUNS })
		expect(squares("Ticket 1")).toEqual(["120 points", "Not run", "Not run", "Not run"])
		expect(screen.getByRole("group", { name: "Ticket 1" })).toHaveTextContent("260")
		expect(squares("Ticket 7")).toEqual(Array(4).fill("Never ran"))
		expect(block("Tickets 1-5").getByText("260 points")).toBeInTheDocument()
		expect(block("Tickets 6-10").getByText("130 points")).toBeInTheDocument()
		expect(screen.queryByRole("region", { name: "Tickets 11-15" })).not.toBeInTheDocument()
	})

	it("draws a race without all three places as the page does, and adds nothing for it", () => {
		const half: PvpRunRace = { race: 2, winner: null, places: [{ position: 0, place: 4 }] }
		renderPicture({ event: LOH, runs: [lohTicket(1, 1, [scored(1, 2, 3, 5), half]), lohTicket(1, 2, races("1-"))] })
		expect(squares("Ticket 1").slice(0, 2)).toEqual(["120 points", "Lost"])
		expect(screen.getByRole("group", { name: "Ticket 1" })).toHaveTextContent("120")
		expect(squares("Ticket 2")).toEqual(["Lost", "Not run", "Not run", "Not run"])
		expect(screen.getByRole("group", { name: "Ticket 2" })).toHaveTextContent("–")
		expect(block("Tickets 1-5").getByText("120 points")).toBeInTheDocument()
	})

	it("says so when no places are logged at all, and never a bare unit", () => {
		renderPicture({ event: LOH, runs: [lohTicket(1, 1, races("0-1"))] })
		expect(block("Points").getByText("4,000")).toBeInTheDocument()
		expect(block("Points").getByText("No places yet")).toBeInTheDocument()
		expect(block("Oguri Cap").getByText("–")).toBeInTheDocument()
		expect(screen.queryByText(/– points|per ticket|a race/)).not.toBeInTheDocument()
		// Said once, not on every uma's card too.
		expect(screen.getAllByText("No places yet")).toHaveLength(1)
	})

	it("keeps each five's total and none of its tickets in the short version", () => {
		renderPicture({ event: LOH, runs: LOH_RUNS, short: true })
		expect(screen.getByRole("heading", { name: "Tickets 6-10" }).parentElement).toHaveTextContent("Tickets 6-10130")
		expect(screen.getByRole("region", { name: "Maruzensky" })).toBeInTheDocument()
		expect(screen.queryByRole("group", { name: /^Ticket/ })).not.toBeInTheDocument()
		expect(screen.queryByText("Tickets 11-15")).not.toBeInTheDocument()
	})
})

describe("titleMetal", () => {
	it("follows the league and the place, in Group A only", () => {
		const metals = (league: "graded" | "open" | "", group: "A" | "B" | "") => [1, 2, 3].map((place) => titleMetal(league, group, place))
		expect(metals("graded", "A")).toEqual(["platinum", "gold", "gold"])
		expect(metals("open", "A")).toEqual(["gold", "silver", "bronze"])
		for (const plain of [metals("graded", "B"), metals("open", "B"), metals("graded", ""), metals("", "A")]) expect(plain).toEqual([null, null, null])
		expect(titleMetal("graded", "A", null)).toBeNull()
	})
})

describe("ShareRunsButton", () => {
	afterEach(() => {
		displayName = ""
		vi.clearAllMocks()
	})
	const button = (runs = RUNS, veterans = VETERANS) => (
		<ShareRunsButton event={EVENT} runs={runs} umasById={UMAS} oshiIds={new Set()} veterans={veterans} />
	)
	const open = () => fireEvent.click(screen.getByRole("button", { name: "Share picture" }))
	const download = async () => {
		await waitFor(() => expect(screen.getByRole("button", { name: "Download" })).toBeEnabled())
		fireEvent.click(screen.getByRole("button", { name: "Download" }))
	}

	it("starts with the name and the veterans off, and puts the name in the file only once shown", async () => {
		displayName = "CarrotRun"
		render(button())
		open()
		const name = screen.getByRole("checkbox", { name: "Show my name (CarrotRun)" })
		expect(name).not.toBeChecked()
		expect(screen.getByRole("checkbox", { name: "Show my veterans" })).not.toBeChecked()
		await download()
		expect(downloadImage).toHaveBeenLastCalledWith(expect.any(Blob), expect.stringMatching(/^uma-results-cm22-\d{4}-\d{2}-\d{2}-\d{4}\.png$/))
		fireEvent.click(name)
		await download()
		expect(downloadImage).toHaveBeenLastCalledWith(expect.any(Blob), expect.stringMatching(/^uma-results-cm22-carrotrun-/))
	})

	it("offers no box that would change nothing", () => {
		// Signed in with no name yet, and the one linked veteran only stood on an unraced ticket.
		render(button([ticket(1, 1, "0"), ticket(1, 2, "", { runners: lineup(50) })]))
		open()
		expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
	})

	it("draws again when a save lands while it is open", async () => {
		const { rerender } = render(button())
		open()
		await waitFor(() => expect(renderNodeToPng).toHaveBeenCalledTimes(1))
		rerender(button([...RUNS, ticket(2, 3, "0")]))
		await waitFor(() => expect(renderNodeToPng).toHaveBeenCalledTimes(2))
	})
})

describe("ShareRunsButton on a League of Heroes", () => {
	afterEach(() => vi.clearAllMocks())

	it("offers the short version, off to start, and draws again for it", async () => {
		render(<ShareRunsButton event={LOH} runs={LOH_RUNS} umasById={UMAS} oshiIds={new Set()} veterans={[]} />)
		fireEvent.click(screen.getByRole("button", { name: "Share picture" }))
		const short = screen.getByRole("checkbox", { name: "Short version" })
		expect(short).not.toBeChecked()
		await waitFor(() => expect(renderNodeToPng).toHaveBeenCalledTimes(1))
		fireEvent.click(short)
		await waitFor(() => expect(renderNodeToPng).toHaveBeenCalledTimes(2))
		await waitFor(() => expect(screen.getByRole("button", { name: "Download" })).toBeEnabled())
		fireEvent.click(screen.getByRole("button", { name: "Download" }))
		expect(downloadImage).toHaveBeenLastCalledWith(expect.any(Blob), expect.stringMatching(/^uma-results-loh1-/))
	})
})

describe("the picture's key and file name", () => {
	it("changes with a race, a place or a skip, and not with a note", () => {
		const key = runsKey([ticket(1, 1, "0")])
		expect(runsKey([ticket(1, 1, "0", { note: "Rain", updated_at: "later" })])).toBe(key)
		expect(runsKey([ticket(1, 1, "-")])).not.toBe(key)
		expect(runsKey([ticket(1, 1, "0", { skipped: true })])).not.toBe(key)
		expect(runsKey([ticket(1, 1, "0", { races: [placed(races("0")[0], 1)] })])).not.toBe(key)
		// The league is the Finals box's metal; an API without the field reads as none chosen.
		expect(runsKey([final({ finals_league: "open" })])).not.toBe(runsKey([final({ finals_league: "graded" })]))
		expect(runsKey([final()])).toBe(runsKey([final({ finals_league: "" })]))
		expect(runsKey([final({ missed_finals: true })])).not.toBe(runsKey([final()]))
		expect(runsKey([final({ missed_finals: false })])).toBe(runsKey([final()]))
	})

	it("names the event, the player when given, and the minute", () => {
		expect(runsPictureFilename(EVENT, "2026-12-23-1615")).toBe("uma-results-cm22-2026-12-23-1615.png")
		expect(runsPictureFilename(EVENT, "2026-12-23-1615", "Carrot Run")).toBe("uma-results-cm22-carrot-run-2026-12-23-1615.png")
	})
})
