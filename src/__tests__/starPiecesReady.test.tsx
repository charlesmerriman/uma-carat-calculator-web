/**
 * The card for a marked uma who has her Star Pieces (motion/max/StarPiecesReady.tsx):
 * one a visit, one for each uma, never over somebody who has begun to do something.
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { MarkedLine } from "../hooks/useStarPieces"
import { StarPiecesReady } from "../motion/max/StarPiecesReady"
import { forgetShown } from "../motion/max/onceEver"

const NOW = new Date("2026-12-31T18:00:00Z")
/** An uma whose count gets to 150 on that day. */
const line = (id: number, name: string, done: string | null, now: number | null = 150) => ({
	uma: { id, name, portrait: null, image: null, rarity: 3, game_id: null }, goal: 150,
	row: { uma: id, pieces: now }, estimate: { now, done: done && new Date(done), runs: [] },
}) as unknown as MarkedLine

beforeEach(() => {
	Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel: () => {} }) as unknown as Animation
})
afterEach(() => {
	Reflect.deleteProperty(Element.prototype, "animate")
	localStorage.clear()
	forgetShown()
})

const wait = (ms = 60) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))
const page = (lines: MarkedLine[]) => <><input aria-label="Search umas" /><StarPiecesReady lines={lines} now={NOW} oshiIds={new Set()} /></>
const visit = (lines: MarkedLine[]) => render(page(lines))
const card = () => screen.queryByRole("status")

describe("the card", () => {
	it("is the latest uma's to be ready, and the others count as shown", async () => {
		const lines = [line(1, "Hishi Amazon", "2026-12-20T15:00:00Z"), line(2, "Agnes Digital", "2026-12-30T15:00:00Z"), line(3, "Gold City", "2027-02-01T15:00:00Z", 110)]
		const first = visit(lines)
		await wait()
		expect(card()).toHaveTextContent("Agnes Digital")
		first.unmount()
		const second = visit(lines)
		await wait()
		expect(card()).toBeNull()
		second.unmount()
		// Her own day comes later.
		visit([...lines.slice(0, 2), line(3, "Gold City", "2026-12-31T15:00:00Z")])
		await wait()
		expect(card()).toHaveTextContent("Gold City")
	})

	it("isn't there for an uma without a count, or for a count typed with the page open", async () => {
		const { rerender } = visit([line(1, "Hishi Amazon", null, null)])
		rerender(page([line(1, "Hishi Amazon", "2026-12-31T15:00:00Z")]))
		await wait()
		expect(card()).toBeNull()
	})

	it("gives way to somebody who has begun to type, and comes the next time", async () => {
		const lines = [line(1, "Hishi Amazon", "2026-12-30T15:00:00Z")]
		const first = visit(lines)
		fireEvent.keyDown(screen.getByLabelText("Search umas"), { key: "g" })
		await wait()
		expect(card()).toBeNull()
		first.unmount()
		visit(lines)
		await wait()
		expect(card()).toHaveTextContent("138 / 150")
	})

	it("counts up to what she has, and shows it at once when it is closed", async () => {
		visit([line(1, "Hishi Amazon", "2026-12-30T15:00:00Z", 153)])
		await wait()
		expect(card()).toHaveTextContent("141 / 150")
		fireEvent.click(card()!)
		await wait()
		expect(card()).toBeNull()
	})
})
