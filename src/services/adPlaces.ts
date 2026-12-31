/**
 * The class text Raptive matches to find a page's in-content ad places.
 *
 * Raptive's layout names an element by its WHOLE class attribute, for example
 * `main > div[class="mx-auto w-full max-w-[80rem] ..."] > *`, and puts ads
 * between that element's direct children. So one class added, removed or moved
 * makes the rule match nothing, and the page shows no in-content ads with no
 * error anywhere. That happened on 2026-12-30, when the pages were widened.
 *
 * These strings are on file with Raptive. Use one as the element's entire
 * `className`, and never edit it for a change of look: style the element through
 * its `data-ad-places` attribute instead ("AD PLACES" in App.css), which wins
 * over the utilities here. adPlaces.test.ts pins the strings.
 */
export const AD_PLACES_CLASS = {
	/** The home page's sections, directly inside <main>. */
	home: "mx-auto w-full max-w-[80rem] px-4 py-5 sm:px-6 lg:px-8 lg:py-5",
	/** The Legend Races page's sections. */
	legendRaces: "mx-auto my-3 flex w-[calc(100%-1rem)] max-w-5xl flex-col gap-4 sm:w-[calc(100%-2rem)]",
	/** The Selectors page's campaign cards: this rule counts only its `.card-panel` children. */
	selectors: "flex flex-col gap-4",
} as const
