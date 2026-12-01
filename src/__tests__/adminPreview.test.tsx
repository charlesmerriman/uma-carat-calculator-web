/**
 * See it before you save (notes/admin-mode-plan.md, PR 13): an admin form's
 * unsaved values become previews (only what the page draws straight from a
 * value), the catalogue is handed out with them laid over it (the right rows,
 * nested ones included, everything else untouched), and a previewed record is
 * marked "Not saved". The provider's own proof (a preview never arms a save)
 * is in calculatorProviderPlans.test.tsx.
 */
import { act, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AdminLayer } from "../components/admin/AdminLayer"
import { EMPTY_DRAFT, setField, setRowField } from "../components/admin/form/draft"
import { previewsOf } from "../components/admin/form/previewValues"
import { resetPreviewsForTests, setPreviews, type RecordPreview } from "../services/adminPreviewStore"
import type { BannerUma } from "../types/banner"
import type { OrganizedTimelineData } from "../types/calculator"
import type { AdminRecord } from "../types/siteAdmin"
import { overlayCatalogue, patchRow, type CatalogueSlices } from "../utils/adminPreviewOverlay"
import BANNER from "./fixtures/siteAdmin/record_bannertimeline.json"

const banner = BANNER as unknown as AdminRecord

afterEach(() => resetPreviewsForTests())

describe("a form's previews", () => {
	it("hold only what the page draws straight from a value, the window's banners as their own records", () => {
		let draft = setField(banner, EMPTY_DRAFT, "name", "Renamed window")
		draft = setField(banner, draft, "global_start_date", "2026-12-01T22:00:00Z")
		draft = setField(banner, draft, "schedule_offset_days", 3)
		const row = banner.rows.uma_banners[0]
		draft = setRowField(banner, draft, "uma_banners", row.id, "is_recommended", !row.values.is_recommended)
		const previews = previewsOf(banner, draft, {})
		expect(previews).toEqual([
			{ resource: "bannertimeline", id: banner.id, values: { name: "Renamed window" } },
			{ resource: "banneruma", id: row.id, values: { is_recommended: !row.values.is_recommended } },
		])
	})

	it("show a picture by the address of the one picked, and never an unknown one", () => {
		const picked = setField(banner, EMPTY_DRAFT, "image", "banner_timelines/new.png")
		expect(previewsOf(banner, picked, { image: "https://cdn.test/banner_timelines/new.png" })[0].values)
			.toEqual({ image: "https://cdn.test/banner_timelines/new.png" })
		expect(previewsOf(banner, picked, {})).toEqual([])
	})
})

describe("the catalogue with previews laid over it", () => {
	const uma = { id: 198, name: "Kitasan Black", purpose: "", image: "a.png" }
	const umaBanner = { id: 40, name: "Kitasan banner", free_pulls: 0, is_recommended: false, umas: [uma] } as unknown as BannerUma
	const slices = {
		umaBannerData: [umaBanner],
		supportBannerData: [],
		stepUpBannerData: [],
		gameEventsData: [],
		championsMeetingData: [{ id: 5, name: "Taurus Cup" }],
		leagueOfHeroesData: [],
		organizedTimelineData: [
			{ event_type: "banner_timeline", id: 5, name: "Window five", banner_umas: [umaBanner], banner_supports: [] },
			{ event_type: "champions_meeting", id: 5, name: "Taurus Cup" },
		] as unknown as OrganizedTimelineData,
		storyEventData: [],
		dailyLegendRaceData: [],
		anniversaryEventData: [],
		scenarioData: [],
	} as unknown as CatalogueSlices
	const preview = (resource: string, id: number, values: Record<string, unknown>): [string, RecordPreview] => [`${resource}:${id}`, { resource, id, values }]

	it("sets only keys a row has, and a decimal as the number the catalogue holds", () => {
		expect(patchRow({ id: 1, free_pulls: 0 }, { free_pulls: "10", jp_link: "x" })).toEqual({ id: 1, free_pulls: 10 })
		const row = { id: 1, name: "Same" }
		expect(patchRow(row, { name: "Same" })).toBe(row)
	})

	it("reaches an uma inside its banners, everywhere they are drawn, and leaves the rest alone", () => {
		const shown = overlayCatalogue(slices, new Map([preview("uma", 198, { purpose: "Speed debuffer" })]))
		expect(shown.umaBannerData[0].umas[0]).toMatchObject({ name: "Kitasan Black", purpose: "Speed debuffer" })
		const window = shown.organizedTimelineData[0] as unknown as { banner_umas: BannerUma[] }
		expect(window.banner_umas[0].umas[0]).toMatchObject({ purpose: "Speed debuffer" })
		expect(shown.championsMeetingData).toBe(slices.championsMeetingData)
	})

	it("tells a CM from a window with the same id on the Timeline", () => {
		const shown = overlayCatalogue(slices, new Map([preview("championsmeeting", 5, { name: "Gemini Cup" })]))
		expect(shown.organizedTimelineData.map((row) => row.name)).toEqual(["Window five", "Gemini Cup"])
		expect(shown.championsMeetingData[0].name).toBe("Gemini Cup")
		expect(shown.umaBannerData).toBe(slices.umaBannerData)
	})

	it("shows a banner's free pulls, which the projection reads", () => {
		const shown = overlayCatalogue(slices, new Map([preview("banneruma", 40, { free_pulls: 10 })]))
		expect(shown.umaBannerData[0].free_pulls).toBe(10)
	})
})

describe("the Not saved mark", () => {
	it("marks a record drawn with unsaved values, and takes the mark off after", async () => {
		render(
			<>
				<AdminLayer />
				<div data-admin="bannertimeline:5">Window five</div>
				<div data-admin="bannertimeline:6">Window six</div>
			</>,
		)
		const owner = Symbol("form")
		act(() => setPreviews(owner, [{ resource: "bannertimeline", id: 5, values: { name: "Renamed" } }]))
		await waitFor(() => expect(screen.getByText("Window five")).toHaveAttribute("data-admin-preview"))
		expect(screen.getByText("Window six")).not.toHaveAttribute("data-admin-preview")
		act(() => setPreviews(owner, []))
		await waitFor(() => expect(screen.getByText("Window five")).not.toHaveAttribute("data-admin-preview"))
	})
})
