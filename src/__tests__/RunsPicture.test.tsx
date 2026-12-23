/**
 * A Champions Meeting's results as a picture: what it prints, and the button
 * on CM Runs (whether the button shows at all is in RunsView.test.tsx). The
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
import { runsKey, runsPictureFilename } from "../utils/runsPicture"
import { downloadImage, renderNodeToPng } from "../utils/shareImage"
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
const day = (number: number) => screen.getByText(`Day ${number}`).parentElement?.parentElement as HTMLElement
const ticketLine = (dayNumber: number, number: number) => within(day(dayNumber)).getByRole("group", { name: `Ticket ${number}` })

describe("RunsPicture", () => {
	it("prints the win rate over the day tickets, never the Finals race", () => {
		const { container } = renderPicture({ runs: [...RUNS, final()] })
		expect(screen.getByRole("heading", { name: "My Aquarius Cup results" })).toBeInTheDocument()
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
		expect(block("Finals").getByText("Group A")).toBeInTheDocument()

		// A race without a placement, and a group never set.
		show([...RUNS, final({ races: races("-"), placement: null, finals_group: "" })])
		expect(block("Finals").getByText("Lost")).toBeInTheDocument()
		expect(block("Finals").queryByText(/Group/)).not.toBeInTheDocument()
	})

	it("rings the Finals winner, but not one a 2nd place contradicts", () => {
		const { container, unmount } = renderPicture({ runs: [...RUNS, final()] })
		expect(container.querySelectorAll(".ring-brand")).toHaveLength(1)
		unmount()
		const second = renderPicture({ runs: [...RUNS, final({ placement: 2 })] })
		expect(block("Finals").getByText("2nd")).toBeInTheDocument()
		expect(second.container.querySelectorAll(".ring-brand")).toHaveLength(0)
	})

	it("is the Finals alone when nothing else is logged", () => {
		renderPicture({ runs: [final()] })
		const finals = block("Finals")
		expect(finals.getByText("1st")).toBeInTheDocument()
		// No cards below to name them, so the block does.
		expect(finals.getByText("Maruzensky")).toBeInTheDocument()
		expect(screen.queryByText("Win rate")).not.toBeInTheDocument()
		expect(screen.queryByText("By uma")).not.toBeInTheDocument()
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
		expect(screen.getByRole("heading", { name: "CarrotRun's Aquarius Cup results" })).toBeInTheDocument()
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

describe("the picture's key and file name", () => {
	it("changes with a race, a place or a skip, and not with a note", () => {
		const key = runsKey([ticket(1, 1, "0")])
		expect(runsKey([ticket(1, 1, "0", { note: "Rain", updated_at: "later" })])).toBe(key)
		expect(runsKey([ticket(1, 1, "-")])).not.toBe(key)
		expect(runsKey([ticket(1, 1, "0", { skipped: true })])).not.toBe(key)
		expect(runsKey([ticket(1, 1, "0", { races: [placed(races("0")[0], 1)] })])).not.toBe(key)
	})

	it("names the event, the player when given, and the minute", () => {
		expect(runsPictureFilename(EVENT, "2026-12-23-1615")).toBe("uma-results-cm22-2026-12-23-1615.png")
		expect(runsPictureFilename(EVENT, "2026-12-23-1615", "Carrot Run")).toBe("uma-results-cm22-carrot-run-2026-12-23-1615.png")
	})
})
