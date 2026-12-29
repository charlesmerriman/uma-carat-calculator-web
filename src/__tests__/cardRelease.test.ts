import { describe, expect, it } from "vitest"
import { cardReleases, collectionCardRelease, earliestRelease, firstMeetingFor, releaseBlockReason, releaseNote, releaseStatus } from "../utils/cardRelease"
import type { BannerSupport, BannerUma } from "../types"

/** Libra Cup runs Nov 1 to Nov 8 (UTC noon, so local dates read the same). */
const EVENT = { start_date: "2026-11-01T12:00:00Z", end_date: "2026-11-08T12:00:00Z" }
const at = (iso: string) => Date.parse(iso)

describe("cardRelease", () => {
	it("takes a card's first banner, so a rerun never makes it new", () => {
		const banner = (start: string, ids: number[]) =>
			({ banner_timeline: { start_date: start }, umas: ids.map((id) => ({ id })) }) as unknown as BannerUma
		const supports = [
			{ banner_timeline: { start_date: "2026-10-01T12:00:00Z" }, support_cards: [{ id: 9 }] },
		] as unknown as BannerSupport[]
		const releases = cardReleases(
			[banner("2026-11-20T12:00:00Z", [1]), banner("2026-09-01T12:00:00Z", [1, 2])],
			supports
		)
		expect(releases.umas.get(1)).toBe(at("2026-09-01T12:00:00Z"))
		expect(releases.supports.get(9)).toBe(at("2026-10-01T12:00:00Z"))
		expect(releases.umas.has(3)).toBe(false)
	})

	it("dates a story event's free card by the event's start", () => {
		// The team, 2026-11-18: free SSR Tokai Teio comes from a story event before
		// CM 24, sits on no banner and isn't on global today, so it read as
		// "Not on global yet" for every future CM.
		const storyEvents = [
			{ start_date: "2026-10-25T12:00:00Z", cards: [{ id: 427 }] },
			{ start_date: "2026-11-04T12:00:00Z", cards: [{ id: 423 }] },
			{ start_date: null, cards: [{ id: 500 }] },
		] as unknown as Parameters<typeof cardReleases>[2]
		const releases = cardReleases([], [], storyEvents)

		expect(releaseStatus(releases.supports.get(427), EVENT, false)).toEqual({ kind: "available" })
		expect(releaseStatus(releases.supports.get(423), EVENT, false)).toEqual({ kind: "during", date: "2026/11/4" })
		// No date yet: still decided by on_global.
		expect(releases.supports.has(500)).toBe(false)
		// Without the story events (the Collection's call), nothing changes.
		expect(cardReleases([], []).supports.has(427)).toBe(false)
	})

	it("dates an event's uma outfit by the event's start, beside her banners", () => {
		// Rhein Kraft (Alt Version) comes from a main story chapter and is on no banner.
		const umaBanners = [
			{ banner_timeline: { start_date: "2026-09-01T12:00:00Z" }, umas: [{ id: 1 }] },
		] as unknown as BannerUma[]
		const storyEvents = [
			{ start_date: "2026-10-25T12:00:00Z", cards: [], umas: [{ id: 239 }, { id: 1 }] },
			// An API older than the kinds sends no `umas`.
			{ start_date: "2026-10-01T12:00:00Z", cards: [] },
		] as unknown as Parameters<typeof cardReleases>[2]
		const releases = cardReleases(umaBanners, [], storyEvents)

		expect(releases.umas.get(239)).toBe(at("2026-10-25T12:00:00Z"))
		// A banner before the event still wins.
		expect(releases.umas.get(1)).toBe(at("2026-09-01T12:00:00Z"))
		// The uma never lands among the support cards.
		expect(releases.supports.has(239)).toBe(false)
	})

	it("keeps the earlier of a banner date and a story event date", () => {
		const supports = [
			{ banner_timeline: { start_date: "2026-09-01T12:00:00Z" }, support_cards: [{ id: 9 }] },
		] as unknown as BannerSupport[]
		const storyEvents = [{ start_date: "2026-12-01T12:00:00Z", cards: [{ id: 9 }] }] as unknown as Parameters<
			typeof cardReleases
		>[2]
		expect(cardReleases([], supports, storyEvents).supports.get(9)).toBe(at("2026-09-01T12:00:00Z"))
	})

	it("is available before the start, during up to the end, after past it", () => {
		expect(releaseStatus(at("2026-10-20T12:00:00Z"), EVENT)).toEqual({ kind: "available" })
		expect(releaseStatus(at("2026-11-01T12:00:00Z"), EVENT)).toEqual({ kind: "available" })
		expect(releaseStatus(at("2026-11-05T12:00:00Z"), EVENT)).toEqual({ kind: "during", date: "2026/11/5" })
		expect(releaseStatus(at("2026-11-08T12:00:00Z"), EVENT).kind).toBe("during")
		expect(releaseStatus(at("2026-11-09T12:00:00Z"), EVENT)).toEqual({ kind: "after", date: "2026/11/9" })
	})

	it("decides a card on no banner by whether it is on global", () => {
		expect(releaseStatus(undefined, EVENT)).toEqual({ kind: "available" })
		expect(releaseStatus(undefined, EVENT, true)).toEqual({ kind: "available" })
		expect(releaseStatus(undefined, EVENT, false)).toEqual({ kind: "unreleased" })
		expect(releaseBlockReason({ kind: "unreleased" })).toBe("Not on global yet")
		// A banner date wins over the flag.
		expect(releaseStatus(Date.parse("2026-10-01T12:00:00Z"), EVENT, false)).toEqual({ kind: "available" })
	})

	it("words the block and the note", () => {
		expect(releaseBlockReason({ kind: "after", date: "2026/11/9" })).toBe("Out 2026/11/9, after this event")
		expect(releaseBlockReason({ kind: "during", date: "2026/11/5" })).toBeNull()
		expect(releaseNote({ kind: "during", date: "2026/11/5" })).toBe("Out 2026/11/5, during this event")
		expect(releaseNote({ kind: "available" })).toBeNull()
	})
})

describe("the Collection's release dates", () => {
	const MARCH = Date.parse("2026-03-12T00:00:00Z")

	it("uses the first banner when there is one", () => {
		const releases = new Map([[1, MARCH]])
		expect(collectionCardRelease({ id: 1, released_at: "2021-02-24T00:00:00Z" }, releases)).toBe(MARCH)
	})

	it("falls back to the game's date for a card on no banner", () => {
		expect(collectionCardRelease({ id: 2, released_at: "2026-03-12T00:00:00Z" }, new Map())).toBe(MARCH)
	})

	it("has nothing for a card with neither", () => {
		expect(collectionCardRelease({ id: 3, released_at: null }, new Map())).toBeUndefined()
		expect(collectionCardRelease({ id: 3 }, new Map())).toBeUndefined()
	})

	it("finds Global's launch from the banners", () => {
		expect(earliestRelease(new Map([[1, MARCH], [2, 5]]))).toBe(5)
		expect(earliestRelease(new Map())).toBeUndefined()
	})
})

describe("firstMeetingFor", () => {
	// Listed out of order on purpose: the earliest qualifying CM wins, not the first listed.
	const meetings = [
		{ id: 3, start_date: "2026-03-10T00:00:00Z", end_date: "2026-03-15T00:00:00Z" },
		{ id: 1, start_date: "2026-01-10T00:00:00Z", end_date: "2026-01-15T00:00:00Z" },
		{ id: 2, start_date: "2026-02-10T00:00:00Z", end_date: "2026-02-15T00:00:00Z" },
	]

	it("names the first CM the card is out by the last day of", () => {
		// Out before CM 2 starts.
		expect(firstMeetingFor("2026-02-01T00:00:00Z", meetings)?.id).toBe(2)
		// Out mid CM 1: pickable there, by the PvP picker's rule.
		expect(firstMeetingFor("2026-01-12T00:00:00Z", meetings)?.id).toBe(1)
		// Out the day after CM 2 ends: CM 3.
		expect(firstMeetingFor("2026-02-16T00:00:00Z", meetings)?.id).toBe(3)
	})

	it("gives no answer without a date, or after every known CM", () => {
		expect(firstMeetingFor(null, meetings)).toBeUndefined()
		expect(firstMeetingFor("2026-04-01T00:00:00Z", meetings)).toBeUndefined()
		expect(firstMeetingFor("2026-01-01T00:00:00Z", [])).toBeUndefined()
	})
})
