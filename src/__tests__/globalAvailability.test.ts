import { describe, expect, it } from "vitest"
import { availabilityTag, COMING_SOON_MONTHS, globalAvailability, passesGlobalFilter, type GlobalAvailability } from "../utils/globalAvailability"

/** The rule in utils/globalAvailability.ts: out on Global, due within six months, or JP only. */
describe("globalAvailability", () => {
	const now = Date.UTC(2026, 11, 19, 12)
	const at = (year: number, month: number, date: number) => Date.UTC(year, month - 1, date, 12)

	it("is six calendar months", () => {
		expect(COMING_SOON_MONTHS).toBe(6)
	})

	it("reads on_global true as out, even with a later first banner (a rerun of a launch outfit)", () => {
		expect(globalAvailability(undefined, true, now)).toBe("global")
		expect(globalAvailability(at(2027, 3, 1), true, now)).toBe("global")
	})

	it("calls a first banner up to six months ahead soon, and one past that JP only", () => {
		expect(globalAvailability(at(2027, 1, 20), false, now)).toBe("soon")
		expect(globalAvailability(at(2027, 6, 19), false, now)).toBe("soon")
		expect(globalAvailability(at(2027, 6, 20), false, now)).toBe("jp")
		expect(globalAvailability(at(2029, 3, 5), false, now)).toBe("jp")
		expect(globalAvailability(at(2027, 6, 20), false, now, 12)).toBe("soon")
	})

	it("keeps a past predicted banner that has not come soon, never out", () => {
		expect(globalAvailability(at(2026, 12, 1), false, now)).toBe("soon")
	})

	it("reads no date as JP only when the catalogue says so, and never guesses one", () => {
		expect(globalAvailability(undefined, false, now)).toBe("jp")
	})

	it("reads an unknown on_global (an older API) as out unless a future date says otherwise", () => {
		expect(globalAvailability(undefined, undefined, now)).toBe("global")
		expect(globalAvailability(at(2026, 1, 1), undefined, now)).toBe("global")
		expect(globalAvailability(at(2027, 2, 1), undefined, now)).toBe("soon")
		expect(globalAvailability(at(2028, 2, 1), undefined, now)).toBe("jp")
	})
})

describe("passesGlobalFilter", () => {
	const kinds: GlobalAvailability[] = ["global", "soon", "jp"]
	const passing = (filter: "global" | "soon" | "all") => kinds.filter((kind) => passesGlobalFilter(filter, kind))

	it("holds the choice before it in each", () => {
		expect(passing("global")).toEqual(["global"])
		expect(passing("soon")).toEqual(["global", "soon"])
		expect(passing("all")).toEqual(["global", "soon", "jp"])
	})
})

/** The tag the uma list and the card picker put on an entry not out on Global. */
describe("availabilityTag", () => {
	const now = Date.UTC(2026, 11, 19, 12)

	it("is nothing for one out, the date for one coming, and says why there is no date otherwise", () => {
		expect(availabilityTag("global", Date.UTC(2027, 0, 15, 12), now)).toBeNull()
		expect(availabilityTag("soon", Date.UTC(2027, 0, 15, 12), now)).toBe("Out 2027/1/15")
		expect(availabilityTag("soon", Date.UTC(2026, 11, 1, 12), now)).toBe("Not on global yet")
		expect(availabilityTag("jp", undefined, now)).toBe("JP only")
	})
})
