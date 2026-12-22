import type { ReactNode } from "react"
import { renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import {
	EARLY_ACCESS_TEXT,
	canStartFromSiteGuide,
	earlyAccessText,
	guideForSupporters,
	guideOpenToEveryone,
	nearestFreeGuideEvent,
	usePvpAccess,
} from "../hooks/usePvpAccess"
import type { Account, AccountStatus } from "../types/account"
import type { RaceEvent } from "../types"

function accessFor(status: AccountStatus, account: Partial<Account> | null) {
	const value = { isLoggedIn: status !== "anonymous", status, account } as unknown as AuthContextType
	const wrapper = ({ children }: { children: ReactNode }) => <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
	return renderHook(() => usePvpAccess(), { wrapper }).result.current
}

/** An event as /calculator-data sends it, with its guide's setting. */
const event = (id: number, start: string, guide: Partial<RaceEvent> = {}): RaceEvent =>
	({
		id,
		name: `Cup ${id}`,
		event_type: "champions_meeting",
		cm_number: id,
		start_date: start,
		end_date: start.replace(/T.*/, "T23:00:00Z"),
		...guide,
	}) as RaceEvent

describe("usePvpAccess: who is early", () => {
	it("opens for an account the server says is early (a supporter or staff)", () => {
		expect(accessFor("ready", { early_access: true })).toBe("open")
	})

	it("stays closed to a guest, an account without it, and one that didn't load", () => {
		expect(accessFor("anonymous", null)).toBe("locked")
		expect(accessFor("ready", { early_access: false })).toBe("locked")
		expect(accessFor("error", null)).toBe("locked")
	})

	it("waits while the account loads", () => {
		expect(accessFor("loading", null)).toBe("pending")
	})
})

describe("what each guide's setting holds back (guide-visibility-plan-2.md)", () => {
	const none = event(1, "2099-01-01T00:00:00Z")
	const supporters = event(2, "2099-02-01T00:00:00Z", { has_guide: true, guide_visibility: "supporters" })
	const publicGuide = event(3, "2099-03-01T00:00:00Z", { has_guide: true, guide_visibility: "public" })
	const laterPublic = event(4, "2099-04-01T00:00:00Z", { has_guide: true, guide_visibility: "public" })
	const all = [none, supporters, publicGuide, laterPublic]

	it("holds back a Supporters guide and nothing else", () => {
		expect(all.map(guideForSupporters)).toEqual([false, true, false, false])
		expect(all.map(guideOpenToEveryone)).toEqual([false, false, true, true])
	})

	it("starts a community guide from the site's guide only while it is Public", () => {
		expect(all.map(canStartFromSiteGuide)).toEqual([false, false, true, true])
	})

	it("says a guide is being updated only when its editors marked it so", () => {
		expect(earlyAccessText({ ...supporters, guide_under_construction: true })).toMatch(/^This guide is currently being updated\./)
		expect(earlyAccessText({ ...supporters, guide_under_construction: false })).toBe(EARLY_ACCESS_TEXT)
		// An older API leaves the flag out: today's words.
		expect(earlyAccessText(supporters)).toBe(EARLY_ACCESS_TEXT)
	})

	it("links the card to the nearest Public guide, or nowhere", () => {
		const now = new Date("2099-01-15T00:00:00Z")
		expect(nearestFreeGuideEvent(all, now)).toBe(publicGuide)
		expect(nearestFreeGuideEvent([none, supporters], now)).toBeNull()
		// Every Public guide over: the latest one.
		expect(nearestFreeGuideEvent(all, new Date("2100-01-01T00:00:00Z"))).toBe(laterPublic)
	})
})
