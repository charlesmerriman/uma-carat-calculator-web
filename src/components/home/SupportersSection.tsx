import { useEffect, useState } from "react"
import { ArrowUpRight, Heart } from "lucide-react"
import { supportersFetch } from "../../services/supportersFetchCalls"
import type { PatreonSupporter, PatreonTier, SupportersResponse } from "../../types"
import { HOME_CARD } from "./homeStyles"
import { FramedUma } from "../FramedUma"
import { PATREON_URL } from "../../constants/links"

/**
 * Chip emphasis by tier, strongest first. Indexed by a tier's POSITION in the
 * response's FULL tier list (`tiers`, sorted by `order`), not by its name or
 * its id, so an editor can rename or renumber tiers in the admin without
 * touching this file. Position in the full list, not among the tiers that
 * happen to have someone named: each tier wears its own colour, so Senior
 * Class must stay red when nobody on Champion Class is named.
 *
 * There are four tiers (2026-12-20), top first:
 *  - Champion Class: the gallery's still SSR foil (`--ssr-rainbow`) on the
 *    1px edge with a faint tint inside, `.supporter-chip--foil` in App.css.
 *    No animation and no colour filled in behind the name (owner, 2026-12-20).
 *    Its rows also carry the person's favorite uma when they have one; that
 *    picture comes with the row (`portrait`), not from this style, see
 *    CHIP_WITH_PICTURE below.
 *  - Senior Class #992d22 and Classic Class #fa8fb3, the tiers' Discord role
 *    colours (chosen 2026-12-08). Fixed on purpose, the same on every theme,
 *    like a role colour.
 *  - Junior Class: past the end of this array, so BASE_TIER_STYLE.
 *
 * Only the edge and a faint tint carry a tier's colour; the name stays the
 * theme's own text colour, because a dark red name on the dark themes (or a
 * pink one on the light ones) would be hard to read at this size.
 *
 * Falling back to BASE_TIER_STYLE is the common case, not an edge case: most
 * supporters sit on the entry tier, and the dense chip field is designed
 * around it. A wall of quiet chips reads as a crowd, which is the impression
 * the block wants. A tier added above Champion Class would push these down
 * one place: give it its own entry first.
 */
const TIER_STYLES = [
	"supporter-chip--foil text-gray-100",
	"border-[#992d22] bg-[#992d22]/15 text-gray-100",
	"border-[#fa8fb3] bg-[#fa8fb3]/15 text-gray-100",
]
const BASE_TIER_STYLE = "border-gray-600 bg-gray-700 text-gray-200"

/**
 * Shape shared by every chip; only the colours above vary by tier. The weight
 * lives here rather than in TIER_STYLES so every name is bold regardless of
 * tier — two Tailwind font-weight classes on one element resolve by stylesheet
 * order, not by their order in the class string, so a per-tier weight here
 * would override this one unpredictably.
 */
const CHIP_BASE = "rounded-full border text-sm leading-tight font-bold"

/**
 * The chip's two shapes. Kept apart rather than one shape plus overrides for
 * the same reason as the weight above: two padding or display utilities on one
 * element resolve by stylesheet order, so "px-2.5" plus "pl-1" is a coin toss.
 *
 * A row the API sends a `portrait` for (a named Champion Class supporter with a
 * favorite that has art) draws the uma in its site frame before the name
 * (owner's option (a), 2026-12-20, notes/champion-class-plan.md). The chip
 * grows around the picture; the picture never shrinks to fit (owner,
 * 2026-12-20: 44px, big enough to tell which uma it is, and neither the frame
 * nor its ears may touch the chip's edge). The ears reach a sixth of the tile
 * (about 7px) above the frame, so the chip leaves 10px above it (the least
 * that keeps them about 3px off the edge; owner, 2026-12-20: no taller), and 10px
 * below too: the FRAME sits in the middle of the chip, not the drawing with
 * its ears (owner, 2026-12-20: an off-centre frame reads as sitting low).
 * 16px on the left keeps the frame's corners clear of the pill's
 * curve, which gets wider as the chip gets taller. Every other chip keeps the
 * plain shape.
 */
const CHIP_PLAIN = "inline-block px-2.5 py-1"
const CHIP_WITH_PICTURE = "inline-flex items-center gap-2.5 px-4 py-2.5"

/**
 * One rendered block: a tier's label and the supporters on it.
 *
 * `rank` is the tier's position in the full tier list (the index TIER_STYLES
 * is keyed by). It is null for supporters with no tier at all, and for a tier
 * the list does not carry (the API sends every tier, so that should not
 * happen); both get the base style.
 */
type SupporterGroup = {
	key: string
	label: string | null
	rank: number | null
	members: PatreonSupporter[]
}

/**
 * Group supporters by tier, strongest tier first, untiered last.
 *
 * The ordering is derived here rather than trusted from the response. The
 * backend orders by `tier__order`, but where a NULL tier lands in that sort is
 * database-dependent — last on PostgreSQL, first on SQLite — so an untiered
 * supporter would head the list in dev and tail it in prod. Deriving it makes
 * both agree.
 *
 * Within a tier the API's order is kept as-is: it is longest-standing first
 * (`patron_since`, nulls last), which is a deliberate editorial choice on the
 * model and not ours to re-sort.
 *
 * `tiers` is the response's full tier list. A group's rank is its tier's
 * index there, so a tier with nobody named still holds its place and the
 * tiers below it keep their own styles.
 */
function groupByTier(supporters: PatreonSupporter[], tiers: PatreonTier[]): SupporterGroup[] {
	// Sorted here, not trusted from the response's order. `map` makes a new
	// array, so the sort never touches the response held in state.
	const tierOrders = tiers.map((t) => t.order).sort((a, b) => a - b)

	const orders = Array.from(
		new Set(supporters.map((s) => s.tier_order).filter((o): o is number => o !== null)),
	).sort((a, b) => a - b)

	const groups: SupporterGroup[] = orders.map((order) => {
		const members = supporters.filter((s) => s.tier_order === order)
		const position = tierOrders.indexOf(order)
		// Every member of a group shares one tier, so any of them carries its
		// name. `tier_name` and `tier_order` are set and cleared together by the
		// serializer, so a non-null order always has a name alongside it.
		return {
			key: String(order),
			label: members[0].tier_name,
			rank: position === -1 ? null : position,
			members,
		}
	})

	const untiered = supporters.filter((s) => s.tier_order === null)
	if (untiered.length > 0) {
		groups.push({ key: "untiered", label: null, rank: null, members: untiered })
	}

	return groups
}

/**
 * Public thank-you list for Patreon supporters.
 *
 * Renders nothing at all when there is nobody to thank or the fetch fails.
 * A thank-you list is not worth an error state or a skeleton — a visitor who
 * never sees it has lost nothing, whereas "Couldn't load supporters" on the
 * home page is pure noise.
 *
 * Names come from the API rather than the bundle so the client can update the
 * list from the admin panel when the monthly Patreon export changes, with no
 * frontend deploy. See backend/calculatorapi/admin_patreon_import.py.
 */
export const SupportersSection = () => {
	const [data, setData] = useState<SupportersResponse | null>(null)

	useEffect(() => {
		const controller = new AbortController()
		supportersFetch(controller.signal)
			.then((res) => (res.ok ? res.json() : null))
			.then((body: SupportersResponse | null) => {
				if (body) setData(body)
			})
			.catch(() => undefined)
		return () => controller.abort()
	}, [])

	const supporters = data?.supporters ?? []
	const anonymousCount = data?.anonymous_count ?? 0

	// Nothing to say yet — before the client has entered anyone, or if the
	// request failed. Hiding the whole section beats an empty heading.
	if (supporters.length === 0 && anonymousCount === 0) return null

	const groups = groupByTier(supporters, data?.tiers ?? [])

	const chipStyle = (rank: number | null) =>
		rank === null ? BASE_TIER_STYLE : TIER_STYLES[rank] ?? BASE_TIER_STYLE

	return (
		<section id="supporters" className="mt-10 scroll-mt-6 border-t border-gray-800 pt-8">
			<div className="flex flex-wrap items-baseline justify-between gap-3">
				<h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-gray-100">
					<Heart className="h-5 w-5 text-brand" aria-hidden="true" />
					Patreon supporters
				</h2>
				<a
					href={PATREON_URL}
					target="_blank"
					rel="noopener noreferrer"
					className="flex items-center gap-1 text-sm font-semibold text-brand transition hover:text-brand/75"
				>
					Support the project
					<ArrowUpRight className="h-4 w-4" aria-hidden="true" />
				</a>
			</div>

			<p className="mt-2 max-w-3xl text-gray-400">
				This calculator is free to use. Thank you to everyone on Patreon helping to keep it running.
			</p>

			<div className={`${HOME_CARD} mt-5 p-4`}>
				{groups.map((group, index) => (
					<div
						key={group.key}
						className={index > 0 ? "mt-4 border-t border-dashed border-gray-700 pt-4" : ""}
					>
						{/* No label for the untiered group — there is no honest one to
						    write, and a heading like "Other" ranks people the admin
						    never ranked. It reads as a trailing run of chips instead. */}
						{group.label && (
							<div className="mb-2.5 flex items-center gap-2.5">
								{/* The brand colour marks the first group SHOWN, not rank 0,
								    so the top named tier keeps it while nobody on the top
								    tier is named. Only a tiered group can be first (the
								    untiered one sorts last), so the label is always there. */}
								<h3
									className={`text-xs font-bold tracking-wider uppercase ${
										index === 0 ? "text-brand" : "text-gray-400"
									}`}
								>
									{group.label}
								</h3>
								<span aria-hidden="true" className="h-px flex-1 bg-gray-700" />
								{/* The list below already tells a screen reader how many
								    items it holds, so the visible count is decoration. */}
								<span aria-hidden="true" className="text-xs text-gray-500">
									{group.members.length}
								</span>
							</div>
						)}

						{/* items-center: a chip with a picture is a few pixels taller,
						    and a plain chip on the same line (a Champion with no
						    favorite art) would otherwise stretch to match with its
						    name stuck to the top. */}
						<ul className="flex flex-wrap items-center gap-1.5">
							{group.members.map((supporter) => (
								// Drawn by whether a picture was SENT, never by tier name
								// or rank: the server alone decides who gets one. Truthy,
								// not `!== null`, because an older API omits the field.
								<li
									key={supporter.id}
									className={`${CHIP_BASE} ${supporter.portrait ? CHIP_WITH_PICTURE : CHIP_PLAIN} ${chipStyle(group.rank)}`}
								>
									{supporter.portrait && (
										// No alt text: the name beside it says who this is,
										// and which uma they picked is decoration here.
										<FramedUma
											src={supporter.portrait}
											layers={supporter.portrait_layers}
											alt=""
											className="h-11 w-11 shrink-0"
										/>
									)}
									{supporter.display_name}
								</li>
							))}
						</ul>
					</div>
				))}

				{anonymousCount > 0 && (
					<p
						className={`text-sm text-gray-500 ${
							supporters.length > 0 ? "mt-4 border-t border-gray-700 pt-3" : ""
						}`}
					>
						{supporters.length > 0 ? "… and " : "Thank you to "}
						{anonymousCount} anonymous {anonymousCount === 1 ? "supporter" : "supporters"}.
					</p>
				)}
			</div>
		</section>
	)
}
