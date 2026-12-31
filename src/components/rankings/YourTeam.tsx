/**
 * "Your team" on the PvP tab (mock 09-pvp.png): where each uma on the
 * reader's own saved team for the event sits in "Umas players build", as
 * "#1 of 38 · Pace". Read from the reader's teams on this device or account
 * (usePvpTeams), which the page already has; nothing about anyone else.
 * The team is the event's focus team, else the one edited last.
 */

import { useEffect } from "react"
import { Link } from "react-router-dom"
import { OguriLoading } from "../OguriLoading"
import type { RaceEvent } from "../../types"
import type { PvpCatalogueIndex } from "../../hooks/usePvpCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { EncyclopediaName } from "../EncyclopediaLinks"
import { usePvpTeams } from "../../services/PvpTeamsContext"
import { STYLE_LABELS } from "../../utils/pvpGuide"
import { pvpEventHref, refForRaceEvent, shortEventName } from "../../utils/pvpEvent"
import { EmptyBox } from "../EmptyBox"
import { FramedUma } from "../FramedUma"
import { Panel } from "./kit/Panel"
import { useRankingsLimited } from "./kit/limited"
import { hoverCardProps } from "../../utils/hoverCards"

export function YourTeam({ event, ranked, catalogue }: {
	event: RaceEvent
	/** "Umas players build", in rank order: an uma's place is her index + 1. */
	ranked: number[]
	catalogue: PvpCatalogueIndex
}) {
	const { status, teams, ensureLoaded } = usePvpTeams()
	// A free reader's ranking stops at ten (kit/limited.ts): "of 10" would read as all of it.
	const limited = useRankingsLimited()
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	useEffect(ensureLoaded, [ensureLoaded])
	const ref = refForRaceEvent(event)
	const team = teams
		.filter((candidate) => candidate.kind === ref.kind && candidate.event === ref.id)
		.sort((a, b) => Number(b.isFocus) - Number(a.isFocus) || b.updatedAt - a.updatedAt)[0]
	const members = team ? [...team.members].sort((a, b) => a.position - b.position) : []

	return (
		<Panel title="Your Team" hint={`Where the umas on your saved ${shortEventName(event)} team sit in this ranking.`}>
			{status === "error" ? (
				<p className="px-1 text-xs text-gray-400">Your teams didn't load.</p>
			) : status !== "ready" ? (
				<OguriLoading in="row" className="text-xs text-gray-400">Loading your teams...</OguriLoading>
			) : members.length === 0 ? (
				<EmptyBox>
					Save a team for this event to see where it sits.{" "}
					<Link to={pvpEventHref(ref)} className="text-brand transition hover:text-brand/75">
						Build one on the PvP page
					</Link>
				</EmptyBox>
			) : (
				<ul className="flex flex-wrap gap-2">
					{members.map((member) => {
						const uma = catalogue.umasById.get(member.uma)
						const place = ranked.indexOf(member.uma) + 1
						return (
							<li key={member.position} className="flex min-w-0 items-center gap-2.5 rounded-xl bg-(--enc-inset) py-2 pl-2 pr-3.5" {...hoverCardProps("uma", member.uma)}>
								<FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshiIds.has(member.uma)} className="w-12" />
								<span className="flex min-w-0 flex-col">
									<EncyclopediaName href={hrefs.uma(member.uma)} name={uma?.name ?? "Unknown uma"} className="truncate text-sm font-bold text-gray-100" />
									<span className="text-xs tabular-nums text-gray-400">
										{place > 0 ? (
											<>
												<b className="font-semibold text-brand">#{place}</b>
												{limited ? "" : ` of ${ranked.length}`}
											</>
										) : limited ? (
											`Not in the top ${ranked.length}`
										) : (
											"Not on the list"
										)}{" "}
										· {STYLE_LABELS[member.style]}
									</span>
								</span>
							</li>
						)
					})}
				</ul>
			)}
		</Panel>
	)
}
