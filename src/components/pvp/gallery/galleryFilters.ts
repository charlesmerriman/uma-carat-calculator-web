/**
 * The feed's filters in the address (`?uma=12&card=302&styles=front,front,late
 * &supporters=all&won=1`) and in words. The API reads the same five parameters
 * (backend gallery_filters.py); a value it could not read is no filter here
 * either, so the fields never show one the feed ignored.
 */

import { MEMBER_STYLES } from "../../../utils/pvpTeams"
import type { PvpEventRef } from "../../../utils/pvpEvent"
import { STYLE_LABELS } from "../../../utils/pvpGuide"
import type { GalleryFilters } from "../../../types/gallery"
import type { MemberStyle } from "../../../types/pvpTeam"

function readId(value: string | null): number | null {
	const id = Number(value)
	return value && Number.isInteger(id) && id > 0 ? id : null
}

/** The styles in the site's order (runaway to end), so one mix has one address and one cache entry. */
function inStyleOrder(styles: readonly string[]): MemberStyle[] {
	return MEMBER_STYLES.flatMap((style) => styles.filter((each): each is MemberStyle => each === style))
}

/** `kind` is the event's: a League of Heroes has no Finals to win, so `won=1` carried over from a CM is no filter there. */
export function readFilters(params: URLSearchParams, kind: PvpEventRef["kind"]): GalleryFilters {
	return {
		uma: readId(params.get("uma")),
		card: readId(params.get("card")),
		styles: inStyleOrder((params.get("styles") ?? "").split(",")),
		supporters: params.get("supporters") || null,
		won: kind === "cm" && params.get("won") === "1",
	}
}

/** The filters as address parameters; null takes one out. */
export function filterParams(filters: GalleryFilters): Record<string, string | null> {
	return {
		uma: filters.uma === null ? null : String(filters.uma),
		card: filters.card === null ? null : String(filters.card),
		styles: filters.styles.join(",") || null,
		supporters: filters.supporters,
		won: filters.won ? "1" : null,
	}
}

export function anyFilter(filters: GalleryFilters): boolean {
	return Object.values(filterParams(filters)).some((value) => value !== null)
}

/**
 * What an empty list says. "Yet" only when nothing but the win (and whose) was
 * asked for: with a card or a style on too, she may well have won without it.
 * `umaName` is undefined for an uma who is not in the catalogue.
 */
export function noTeamsText(filters: GalleryFilters, umaName: string | undefined): string {
	if (!filters.won) return "No teams match."
	if (anyFilter({ ...filters, uma: null, won: false })) return "No winning teams match."
	if (filters.uma === null) return "No winning teams yet."
	return umaName ? `No winning ${umaName} yet.` : "No winning teams match."
}

/** How many of `style` the mix asks for. */
export function styleCount(styles: MemberStyle[], style: MemberStyle): number {
	return styles.filter((each) => each === style).length
}

/** The mix with `count` of `style`, the other styles as they were. */
export function withStyleCount(styles: MemberStyle[], style: MemberStyle, count: number): MemberStyle[] {
	return inStyleOrder([...styles.filter((each) => each !== style), ...Array<MemberStyle>(count).fill(style)])
}

/** "2 Front, 1 Late". */
export function mixText(styles: MemberStyle[]): string {
	return MEMBER_STYLES.filter((style) => styles.includes(style))
		.map((style) => `${styleCount(styles, style)} ${STYLE_LABELS[style]}`)
		.join(", ")
}
