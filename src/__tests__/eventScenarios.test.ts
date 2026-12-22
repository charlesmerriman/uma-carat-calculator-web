import { describe, expect, it } from "vitest"
import type { Scenario } from "../types"
import { groupByScenario } from "../utils/eventScenarios"

const scenario = (id: number, name: string, start_date: string | null) => ({ id, name, start_date }) as Scenario
const at = (start_date: string) => ({ start_date })

const TRACKBLAZER = scenario(1, "Trackblazer", "2026-03-12T22:00:00Z")
const CONCERT = scenario(2, "Our Grand Concert", "2026-07-22T22:00:00Z")

describe("groupByScenario", () => {
	it("gives an event the newest scenario started by its own start", () => {
		const events = [at("2026-03-30T22:00:00Z"), at("2026-07-22T21:59:59Z"), at("2026-07-22T22:00:00Z")]
		const groups = groupByScenario(events, [CONCERT, TRACKBLAZER])
		expect(groups.map((group) => [group.scenario?.name, group.events.length])).toEqual([["Trackblazer", 2], ["Our Grand Concert", 1]])
	})

	it("keeps the order, and leaves events before the first scenario without a heading", () => {
		const events = [at("2025-01-01T00:00:00Z"), at("2026-04-01T00:00:00Z"), at("2026-08-01T00:00:00Z")]
		const groups = groupByScenario(events, [TRACKBLAZER, CONCERT])
		expect(groups[0].scenario).toBeNull()
		expect(groups.flatMap((group) => group.events)).toEqual(events)
	})

	it("ignores a scenario with no date, and groups nothing without scenarios", () => {
		const events = [at("2026-04-01T00:00:00Z")]
		expect(groupByScenario(events, [scenario(3, "Undated", null)])).toEqual([{ scenario: null, events }])
		expect(groupByScenario([], [TRACKBLAZER])).toEqual([])
	})
})
