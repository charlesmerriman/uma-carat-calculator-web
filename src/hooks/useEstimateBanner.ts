import { useState } from "react"
import type { BannerSupport, BannerUma } from "../types"
import { isSelectableBanner } from "../utils/bannerHelpers"

export interface EstimateBannerOption<T extends BannerUma | BannerSupport = BannerUma | BannerSupport> {
	/** The banner's id, not its end date: two banners can share an end date, and
	 *  a duplicated value would make the second one select as the first. */
	value: string
	label: string
	banner: T
}

// Both accessors can throw in hardened private modes, hence the try/catch. Not
// remembering the pick is harmless: the select still works.
const read = (key: string): string | null => {
	try {
		return sessionStorage.getItem(key)
	} catch {
		return null
	}
}

const write = (key: string, value: string | null) => {
	try {
		if (value === null) sessionStorage.removeItem(key)
		else sessionStorage.setItem(key, value)
	} catch {
		// See above.
	}
}

/** A choice remembered for the visit, as text. */
export function useVisitChoice(key: string): [string | null, (next: string | null) => void] {
	// Lazy initialiser: read storage once, on mount, not on every render.
	const [value, setValue] = useState<string | null>(() => read(key))
	return [value, (next) => {
		setValue(next)
		write(key, next)
	}]
}

/**
 * The banner an estimate runs to (Uncap Crystals, Hint Books): the ones that
 * can be picked, the one that is, and how to change it.
 *
 * THE CHOICE OUTLIVES THE PANEL. Switching to Timeline or Selectors, or off
 * /app altogether, unmounts it, and a plain useState came back empty every
 * time. sessionStorage rather than the provider because the provider only lives
 * under /app/*, and rather than localStorage because this is a view preference
 * for the visit, not part of the plan. Only the id is kept; the name and end
 * date are re-read from the live catalogue on the way back in.
 *
 * `banners` arrives already sorted by effective date, and isSelectableBanner is
 * the still-open rule the planner's dropdowns use, so the lists can't disagree
 * about what's still pullable. `now` is where the projection starts.
 */
export function useEstimateBanner<T extends BannerUma | BannerSupport>(key: string, banners: T[], now: Date) {
	const [id, select] = useVisitChoice(key)
	const options: EstimateBannerOption<T>[] = banners
		.filter((banner) => isSelectableBanner(banner, now))
		.map((banner) => ({ value: String(banner.id), label: banner.name, banner }))
	// Resolved against the options rather than stored whole, so a remembered
	// banner that has since closed (or left the catalogue) quietly drops back
	// to the placeholder instead of estimating against a stale end date.
	const selected = options.find((option) => option.value === id) ?? null
	return { options, selected, select }
}
