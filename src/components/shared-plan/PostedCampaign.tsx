/**
 * A campaign on an opened Library post (PlanRows): its line among the banner
 * rows, and the selectors, step-up picks and packs its author shared under it.
 */

import { Fragment } from "react"
import { Link } from "react-router-dom"
import type { SelectorCards } from "../../hooks/useSelectorCards"
import type { PlannerMarker } from "../../utils/plannerSections"
import type { PostedCampaign } from "../../utils/postedCampaigns"
import { timelineFocusHref } from "../../utils/timelineFocus"
import { SelectorTile, StepUpPicks } from "../selectors/SelectorTile"
import { PlayerNote } from "../notes/PlayerNote"

/**
 * The campaign's line, in the scenario band's look (PlannerSectionBand). A
 * scenario that starts with it is on the same line: "Grand Masters, 2nd
 * Anniversary". Some campaigns are named after their scenario, and one name is
 * said once.
 */
export function PostedCampaignBand({ markers }: { markers: PlannerMarker[] }) {
	const named = markers.filter((marker, at) => markers.findIndex((other) => other.name === marker.name) === at)
	return (
		<p className="flex min-h-9 w-full items-center justify-center border-y border-brand/20 bg-gray-900/45 px-4 py-1.5 text-center text-sm font-semibold tracking-wide text-brand @banner-table:text-base">
			<span>
				{named.map((marker, at) => (
					<Fragment key={marker.key}>
						{at > 0 && ", "}
						{/* A campaign with no dates has no card on the Timeline. */}
						{marker.startDate ? (
							<Link
								to={timelineFocusHref({ kind: marker.kind, id: marker.sourceId })}
								title={`View ${marker.name} on the timeline`}
								className="underline-offset-4 hover:underline"
							>
								{marker.name}
							</Link>
						) : (
							marker.name
						)}
					</Fragment>
				))}
			</span>
		</p>
	)
}

/** What the author plans to buy there, and their note on it. */
export function PostedCampaignContents({ campaign: { lines, stepUps, note }, cards: { catalogue, pickOf } }: {
	campaign: PostedCampaign
	cards: SelectorCards
}) {
	const selectors = lines.filter((line) => line.product.product_type !== "carat_pack")
	const packs = lines.filter((line) => line.product.product_type === "carat_pack")

	return (
		<div className="px-3 pt-3 pb-2.5">
			{/* On a wide post the packs sit beside the tiles. The space above every
			    row of tiles is the room a layered uma's ears need (FramedUma). */}
			{lines.length > 0 && (
				<div className="flex flex-wrap items-center gap-x-8 gap-y-2.5">
					{selectors.length > 0 && (
						<ul className="flex flex-wrap gap-x-5 gap-y-6 pt-3" aria-label="Selectors">
							{selectors.map((line) => (
								<li key={line.product.id}>
									<span className="sr-only">{line.product.product_type === "uma_selector" ? "Uma" : "SSR"}</span>
									<SelectorTile line={line} pick={pickOf(line)} onPage />
								</li>
							))}
						</ul>
					)}
					{packs.length > 0 && (
						<ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] leading-tight text-gray-100" aria-label="Packs">
							{packs.map(({ product, purchase }) => (
								<li key={product.id}>
									<span className="font-bold tabular-nums">{purchase.quantity}x</span> {product.name}
								</li>
							))}
						</ul>
					)}
				</div>
			)}
			{stepUps.map(({ stepUp, picks }) => (
				<StepUpPicks key={stepUp.id} stepUp={stepUp} picks={picks} catalogue={catalogue} onPage />
			))}
			{/* The author's own words: line breaks kept, and a long run of letters
			    broken anywhere, since nothing here may widen the post. The panel is
			    as wide as the page, and the lines stop short of it to stay readable. */}
			{note && <p className="mt-3.5 max-w-[74.25rem] border-l-4 border-brand/40 pl-3 text-sm whitespace-pre-line wrap-anywhere text-gray-200"><PlayerNote text={note} /></p>}
		</div>
	)
}
