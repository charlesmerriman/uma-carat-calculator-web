// @vitest-environment node
//
// The pure half of site content: what a page reads, what a build-time render records,
// and what a document embeds. Node environment because entry-server.ts uses these.
import { describe, expect, it } from "vitest"
import { buildSiteContentValue, homepageFaqItems, sameContent, selectEmbedded } from "../services/siteContent"
import type { ContentKey } from "../services/siteContent"
import type { SiteContent } from "../types/siteContent"

const CONTENT: SiteContent = {
	pages: [
		{ slug: "about", title: "About", meta_description: "d", body: "About body", updated_at: "2026-09-15T10:00:00Z" },
		{ slug: "carat-income-guide", title: "Guide", meta_description: "d", body: "Guide body", updated_at: "2026-09-15T10:00:00Z" },
	],
	faq: [
		{
			slug: "one",
			title: "One",
			items: [
				{ slug: "a", question: "A?", answer: "a", show_on_homepage: false },
				{ slug: "b", question: "B?", answer: "b", show_on_homepage: true },
			],
		},
		{ slug: "two", title: "Two", items: [{ slug: "c", question: "C?", answer: "c", show_on_homepage: true }] },
	],
}

describe("buildSiteContentValue", () => {
	it("finds a page by slug and the FAQ, and reports each key it was asked for", () => {
		const read: ContentKey[] = []
		const value = buildSiteContentValue(CONTENT, { onRead: (key) => read.push(key) })
		expect(value.page("about")?.body).toBe("About body")
		expect(value.faq()?.length).toBe(2)
		expect(read).toEqual(["page:about", "faq"])
	})

	it("returns null for what is not loaded here, which is the browser's loading state", () => {
		const value = buildSiteContentValue({ pages: [CONTENT.pages![0]] })
		expect(value.page("carat-income-guide")).toBeNull()
		expect(value.faq()).toBeNull()
		expect(buildSiteContentValue(null).page("about")).toBeNull()
	})

	it("throws instead when strict, so a build cannot bake a loading state", () => {
		const value = buildSiteContentValue({ pages: [CONTENT.pages![0]] }, { strict: true })
		expect(value.page("about")?.title).toBe("About")
		expect(() => value.page("carat-income-guide")).toThrow(/no page "carat-income-guide"/)
		expect(() => value.faq()).toThrow(/no FAQ/)
	})

	it("returns null for an optional read even when strict, and still records it", () => {
		const read: string[] = []
		const value = buildSiteContentValue(
			{ pages: [CONTENT.pages![0]] },
			{ strict: true, onRead: (key) => read.push(key) },
		)
		expect(value.page("daily-legend-races", { optional: true })).toBeNull()
		expect(read).toEqual(["page:daily-legend-races"])
	})
})

describe("selectEmbedded", () => {
	it("keeps only the rows that were read, and leaves unread keys out entirely", () => {
		expect(selectEmbedded(CONTENT, ["page:about"])).toEqual({ pages: [CONTENT.pages![0]] })
		expect(selectEmbedded(CONTENT, ["faq"])).toEqual({ faq: CONTENT.faq })
		expect(selectEmbedded(CONTENT, [])).toEqual({})
	})

	it("does not invent a row the content lacks", () => {
		expect(selectEmbedded({ pages: [] }, ["page:about", "faq"])).toEqual({})
	})

	it("embeds the latest video the home page read, null included, and nothing when absent", () => {
		const video = { video_id: "aaaaaaaaaaa", title: "Pisces Cup guide", published_at: "2026-12-06T17:00:12Z" }
		expect(selectEmbedded({ ...CONTENT, latest_video: video }, ["latest_video"])).toEqual({ latest_video: video })
		expect(selectEmbedded({ ...CONTENT, latest_video: null }, ["latest_video"])).toEqual({ latest_video: null })
		expect(selectEmbedded(CONTENT, ["latest_video"])).toEqual({})
	})
})

describe("latestVideo", () => {
	it("is the video, or null with no throw even when strict, and records its key", () => {
		const read: ContentKey[] = []
		const video = { video_id: "aaaaaaaaaaa", title: "Pisces Cup guide", published_at: "2026-12-06T17:00:12Z" }
		expect(buildSiteContentValue({ latest_video: video }, { onRead: (key) => read.push(key) }).latestVideo()).toEqual(video)
		expect(read).toEqual(["latest_video"])
		// A snapshot build has no such key: the fallback video, never a failed build.
		expect(buildSiteContentValue(CONTENT, { strict: true }).latestVideo()).toBeNull()
		expect(buildSiteContentValue(null).latestVideo()).toBeNull()
	})
})

describe("changelogDate", () => {
	it("is never in a build, nor recorded for its document to embed", () => {
		const read: ContentKey[] = []
		const content = { ...CONTENT, changelog_date: "2026-12-29" }
		expect(buildSiteContentValue(content, { strict: true, onRead: (key) => read.push(key) }).changelogDate()).toBeNull()
		expect(read).toEqual([])
		expect(buildSiteContentValue(content).changelogDate()).toBe("2026-12-29")
		// An API older than the field.
		expect(buildSiteContentValue(CONTENT).changelogDate()).toBeNull()
	})
})

describe("homepageFaqItems", () => {
	it("is the ticked questions across every category, in FAQ order", () => {
		expect(homepageFaqItems(CONTENT.faq!).map((item) => item.slug)).toEqual(["b", "c"])
	})
})

describe("sameContent", () => {
	it("compares by value, so a revalidation fetch that changed nothing is a no-op", () => {
		expect(sameContent(CONTENT, JSON.parse(JSON.stringify(CONTENT)))).toBe(true)
		expect(sameContent(CONTENT, { ...CONTENT, faq: [] })).toBe(false)
		expect(sameContent(null, {})).toBe(false)
	})
})
