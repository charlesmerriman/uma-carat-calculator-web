/** What the forecast's Events layer marks (utils/forecastEvents.ts). */
import { describe, expect, it } from "vitest"
import type { AnniversaryEvent, ChampionsMeeting, LeagueOfHeroes, Scenario } from "../types"
import { eventsOn, forecastEvents } from "../utils/forecastEvents"

const at = (iso: string) => new Date(iso).getTime()
const dated = (id: number, name: string, start_date: string | null, end_date: string | null, extra = {}) => ({ id, name, start_date, end_date, ...extra })

const CALENDAR = {
	anniversaryEventData: [
		dated(1, "2nd Anniversary", "2026-11-21T22:00:00Z", "2026-12-29T21:59:59Z", { event_type: "anniversary" }),
		dated(2, "New Years 2024", "2027-07-01T22:00:00Z", "2027-07-18T21:59:59Z", { event_type: "new_year" }),
		dated(3, "Trainer Support Pack", "2027-05-04T22:00:00Z", "2027-05-15T21:59:59Z", { event_type: "campaign" }),
		dated(4, "Undated Anniversary", null, null, { event_type: "anniversary" }),
		dated(5, "Open Anniversary", "2027-04-01T22:00:00Z", null, { event_type: "anniversary" }),
	] as unknown as AnniversaryEvent[],
	championsMeetingData: [
		dated(1, "CM over", "2026-08-20T22:00:00Z", "2026-08-26T21:59:59Z"),
		dated(2, "CM 20", "2027-01-06T22:00:00Z", "2027-01-12T21:59:59Z"),
	] as unknown as ChampionsMeeting[],
	leagueOfHeroesData: [dated(2, "League of Heroes 2", "2027-01-23T22:00:00Z", "2027-02-01T21:59:59Z")] as unknown as LeagueOfHeroes[],
	scenarioData: [
		dated(1, "Project Arc", "2027-04-20T22:00:00Z", null), dated(2, "No date", null, null), dated(3, "Later", "2030-01-01T22:00:00Z", null),
	] as unknown as Scenario[],
}
const START = at("2026-12-27T00:00:00Z")
const END = at("2027-08-01T00:00:00Z")

describe("the events on the forecast", () => {
	it("are those that touch the chart, in order, without the other sales campaigns", () => {
		expect(forecastEvents(CALENDAR, START, END).map((event) => [event.kind, event.name])).toEqual([
			["campaign", "2nd Anniversary"], ["race", "CM 20"], ["race", "League of Heroes 2"],
			["campaign", "Open Anniversary"], ["scenario", "Project Arc"], ["campaign", "New Years 2024"],
		])
	})

	it("keep their own dates; one with no end is its first day, and one with no date is not there", () => {
		const events = forecastEvents(CALENDAR, START, END)
		expect(events[0]).toMatchObject({ from: at("2026-11-21T22:00:00Z"), to: at("2026-12-29T21:59:59Z") })
		expect(events.find((event) => event.name === "Open Anniversary")?.to).toBe(at("2027-04-01T23:59:59.999Z"))
		const scenario = events.find((event) => event.kind === "scenario")
		expect(scenario?.to).toBe(scenario?.from)
	})

	it("have a key each, though a Champions Meeting and a League of Heroes can share an id", () => {
		const keys = forecastEvents(CALENDAR, START, END).map((event) => event.key)
		expect(new Set(keys).size).toBe(keys.length)
	})

	it("follow the part that is drawn", () => {
		expect(forecastEvents(CALENDAR, at("2027-01-12T21:59:59Z"), at("2027-01-23T22:00:00Z")).map((event) => event.name)).toEqual(["CM 20", "League of Heroes 2"])
		expect(forecastEvents(CALENDAR, at("2027-02-02T00:00:00Z"), at("2027-03-01T00:00:00Z"))).toEqual([])
	})
})

describe("what was on at a point", () => {
	const events = forecastEvents(CALENDAR, START, END)
	const daily = ["2027-01-05", "2027-01-06", "2027-01-12", "2027-01-13"].map((day) => ({ t: at(`${day}T23:59:59.999Z`) }))
	const on = (vertices: { t: number }[], iso: string) => eventsOn(events, vertices, at(iso)).map((event) => event.name)

	it("is what ran at any time of that day, the first and last included", () => {
		expect(on(daily, "2027-01-05T23:59:59.999Z")).toEqual([])
		expect(on(daily, "2027-01-06T23:59:59.999Z")).toEqual(["CM 20"])
		expect(on([{ t: at("2027-01-11T23:59:59.999Z") }], "2027-01-12T23:59:59.999Z")).toEqual(["CM 20"])
		expect(on(daily, "2027-01-13T23:59:59.999Z")).toEqual([])
	})

	it("takes in the days since the point before it, where a long plan skips some", () => {
		const sparse = [{ t: at("2027-04-18T23:59:59.999Z") }, { t: at("2027-04-21T23:59:59.999Z") }]
		// Launched on the 20th, between two points.
		expect(on(sparse, "2027-04-21T23:59:59.999Z")).toEqual(["Project Arc"])
		expect(on(sparse, "2027-04-18T23:59:59.999Z")).toEqual([])
	})
})
