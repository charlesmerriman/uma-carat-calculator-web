// Raptive places in-content ads by an element's whole class attribute, so a
// tidy-up of that class text silently turns a page's ads off (2026-12-30).
// These are the rules as they stand in Raptive's site config: if one has to
// change, Raptive must be told first.
import { beforeAll, describe, expect, it } from "vitest"
import SNAPSHOT from "../content/snapshot.json"
import { loadEveryPage, render } from "../entry-server"
import { AD_PLACES_CLASS } from "../services/adPlaces"
import type { SiteContent } from "../types/siteContent"

// Each page is a file of its own (views/pages.ts); the build loads them all first too.
beforeAll(loadEveryPage, 60_000)

/** A page exactly as the build prerenders it, which is what Raptive's script reads. */
function pageDom(path: string): HTMLElement {
	const root = document.createElement("div")
	root.innerHTML = render(path, SNAPSHOT as SiteContent).html
	return root
}

describe("the ad places Raptive looks for", () => {
	it("are spelled exactly as Raptive has them on file", () => {
		expect(AD_PLACES_CLASS).toEqual({
			home: "mx-auto w-full max-w-[80rem] px-4 py-5 sm:px-6 lg:px-8 lg:py-5",
			legendRaces: "mx-auto my-3 flex w-[calc(100%-1rem)] max-w-5xl flex-col gap-4 sm:w-[calc(100%-2rem)]",
			selectors: "flex flex-col gap-4",
		})
	})

	it("exist on the home page, with room for two ads", () => {
		const places = pageDom("/").querySelectorAll(`main > div[class="${AD_PLACES_CLASS.home}"] > *`)
		// Raptive skips the first place and fills up to two after it.
		expect(places.length).toBeGreaterThanOrEqual(3)
	})
})
