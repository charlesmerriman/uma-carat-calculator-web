/**
 * The Team Trials tab's figures across every player (notes/team-trials-plan-2.md,
 * gated add-ons 7 and 8; backend analytics/team_trials_sitewide.py): each uma's
 * average score and each skill's fire rate from the matches players read, and
 * the support cards and parents of the veterans they field.
 *
 * NO FLOOR (owner, 2026-12-17), so these show while the lineup lists above
 * still wait for theirs. An average from few runs is never ranked above one
 * from many: the server sends the order and a trust mark per row, the way
 * What wins draws a CM Runs win rate (kit/Marks.tsx).
 *
 * Averages, rates and shares only: the server sends no count of matches,
 * runners or veterans.
 */

import type { ReactNode } from "react"
import type { TeamTrialsRankingsPayload, TrialsScoreRow, TrialsUmaTraining } from "../../types/rankingsTabs"
import type { PvpCatalogueIndex } from "../../hooks/usePvpCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { formatShare } from "../../utils/guideRankings"
import { hoverCardProps } from "../../utils/hoverCards"
import { skillHref } from "../../utils/skillSearch"
import { trialsRace } from "../../utils/teamTrialsRating"
import { drawnTraining, scoresOf, sitewideOf, topScorers, trainingOf, type TrialsRankingsView } from "../../utils/teamTrialsRankings"
import { FramedUma } from "../FramedUma"
import { CardArt } from "./kit/CardArt"
import { CardTypeChip } from "./kit/CardTypeChip"
import { Detail, DetailBlock } from "./kit/Detail"
import { Marks } from "./kit/Marks"
import { RankRow } from "./kit/RankRow"
import { RankedList } from "./kit/RankedList"

/** Two lists side by side once both fit at 27rem, and never three: they come in pairs. */
const GRID = "grid grid-cols-1 items-start gap-3.5 @min-[54.875rem]:grid-cols-2"
const NO_MATCHES = "No matches yet."
const NO_VETERANS = "No veterans yet."

/** "8,412": a whole-point average. */
const points = (value: number) => value.toLocaleString("en-US")

export function TrialsSitewide({ payload, view, catalogue }: { payload: TeamTrialsRankingsPayload; view: TrialsRankingsView; catalogue: PvpCatalogueIndex }) {
	const { skills, cards, parents } = sitewideOf(payload, view)
	const known = { skills: skills.filter((row) => catalogue.skillsById.has(row.skill)), cards: cards.filter((row) => catalogue.cardsById.has(row.card)) }
	const drawnParents = parents.filter((row) => catalogue.umasById.has(row.uma))
	return (
		<div className={GRID}>
			{view === "all" ? <TopScorers payload={payload} catalogue={catalogue} /> : <ScoreList payload={payload} race={view} catalogue={catalogue} />}
			<RankedList
				label="How Often Skills Fire"
				title
				items={known.skills}
				itemKey={(row) => row.skill}
				empty={NO_MATCHES}
				render={(row) => {
					const skill = catalogue.skillsById.get(row.skill)
					return (
						<RankRow
							// Most carried first, never by the rate the row shows, so no place: a #1 at 36% above a #2 at 78% read as wrong.
							place={null}
							art={
								<span className="grid h-12 w-12 place-items-center">
									{skill?.image ? <img src={skill.image} alt="" className="h-9 w-9" loading="lazy" decoding="async" /> : <span className="h-9 w-9 rounded-full bg-gray-700" />}
								</span>
							}
							name={skill?.name ?? "Unknown skill"}
							sub={`Carried by ${formatShare(row.carried)}`}
							count={formatShare(row.rate)}
							href={skill?.game_id ? skillHref(skill.game_id) : null}
						/>
					)
				}}
			/>
			<RankedList
				label="Support Cards"
				title
				hint="Share of veterans' decks."
				items={known.cards}
				itemKey={(row) => row.card}
				empty={NO_VETERANS}
				render={(row, index) => <CardRow card={row.card} share={row.share} place={index + 1} catalogue={catalogue} />}
			/>
			<RankedList
				label="Parents"
				title
				hint="Share of veterans with her as a parent."
				items={drawnParents}
				itemKey={(row) => row.uma}
				empty={NO_VETERANS}
				render={(row, index) => <UmaShareRow uma={row.uma} count={formatShare(row.share)} place={index + 1} catalogue={catalogue} />}
			/>
		</div>
	)
}

/** One race's averages: the ranked rows placed, the thinner ones after them, muted, with no place. Each opens on her deck and parents. */
function ScoreList({ payload, race, catalogue }: { payload: TeamTrialsRankingsPayload; race: TeamTrialsRankingsPayload["by_race"][number]["race"]; catalogue: PvpCatalogueIndex }) {
	const known = (row: TrialsScoreRow) => catalogue.umasById.has(row.uma)
	const { ranked: allRanked, thin: allThin } = scoresOf(payload, race)
	const ranked = allRanked.filter(known)
	const thin = allThin.filter(known)
	const training = (uma: number) => {
		const drawn = drawnTraining(trainingOf(payload, uma), catalogue)
		return drawn && <TrainingDetail {...drawn} catalogue={catalogue} />
	}
	const row = (entry: TrialsScoreRow, place: number | null) => (
		<UmaShareRow
			uma={entry.uma}
			place={place}
			muted={place === null}
			count={points(entry.average)}
			share={<Marks marks={entry.marks} />}
			detail={training(entry.uma)}
			catalogue={catalogue}
		/>
	)
	return (
		<RankedList
			label="Best Average Score"
			title
			items={ranked}
			itemKey={(entry) => entry.uma}
			empty={NO_MATCHES}
			render={(entry, index) => row(entry, index + 1)}
			after={thin.map((entry) => <li key={entry.uma}>{row(entry, null)}</li>)}
		/>
	)
}

/** Every race's best average, one row a race. */
function TopScorers({ payload, catalogue }: { payload: TeamTrialsRankingsPayload; catalogue: PvpCatalogueIndex }) {
	const rows = topScorers(payload).filter((entry) => catalogue.umasById.has(entry.row.uma))
	return (
		<RankedList
			label="Best Average Score"
			title
			items={rows}
			itemKey={(entry) => entry.race}
			empty={NO_MATCHES}
			render={(entry) => (
				<UmaShareRow
					uma={entry.row.uma}
					place={null}
					sub={trialsRace(entry.race).label}
					count={points(entry.row.average)}
					share={<Marks marks={entry.row.marks} />}
					catalogue={catalogue}
				/>
			)}
		/>
	)
}

/** An uma as a ranked row: her frame, her name and her figure. */
function UmaShareRow({ uma: id, place, count, share, sub, muted, detail, catalogue }: {
	uma: number
	place: number | null
	count: ReactNode
	share?: ReactNode
	sub?: ReactNode
	muted?: boolean
	detail?: ReactNode
	catalogue: PvpCatalogueIndex
}) {
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	const uma = catalogue.umasById.get(id)
	return (
		<RankRow
			place={place}
			muted={muted}
			art={<FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshiIds.has(id)} className="w-14" />}
			name={uma?.name ?? "Unknown uma"}
			sub={sub}
			count={count}
			share={share}
			detail={detail}
			href={hrefs.uma(id)}
			hover={hoverCardProps("uma", id)}
		/>
	)
}

/** A card as a ranked row, with its type's chip, like the PvP tab's. */
function CardRow({ card: id, share, place, catalogue }: { card: number; share: number; place: number; catalogue: PvpCatalogueIndex }) {
	const hrefs = useEncyclopediaHrefs()
	const card = catalogue.cardsById.get(id)
	return (
		<RankRow
			place={place}
			art={<CardArt card={card} className="w-12" />}
			name={card?.name ?? "Unknown card"}
			sub={<CardTypeChip type={card?.card_type} />}
			count={formatShare(share)}
			href={hrefs.card(id)}
			hover={hoverCardProps("card", id)}
		/>
	)
}

/**
 * An opened uma row: her veterans' most common cards and parents, each with
 * its share of her veterans' decks or lineages (utils drawnTraining picks
 * what is drawn, and whether the row opens at all).
 */
export function TrainingDetail({ cards, parents, catalogue }: Pick<TrialsUmaTraining, "cards" | "parents"> & { catalogue: PvpCatalogueIndex }) {
	const oshiIds = useOshiIds()
	return (
		<Detail>
			{cards.length > 0 && (
				<DetailBlock heading="Deck">
					<ul className="flex flex-wrap gap-2">
						{cards.map((row) => (
							<Tile key={row.card} share={row.share} name={catalogue.cardsById.get(row.card)?.name}>
								<CardArt card={catalogue.cardsById.get(row.card)} className="w-11" />
							</Tile>
						))}
					</ul>
				</DetailBlock>
			)}
			{parents.length > 0 && (
				<DetailBlock heading="Parents">
					<ul className="flex flex-wrap gap-2">
						{parents.map((row) => {
							const uma = catalogue.umasById.get(row.uma)
							return (
								<Tile key={row.uma} share={row.share} name={uma?.name}>
									<FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshiIds.has(row.uma)} className="w-11" />
								</Tile>
							)
						})}
					</ul>
				</DetailBlock>
			)}
		</Detail>
	)
}

/** A picture over its share, the share on the picture's own edge. */
function Tile({ share, name, children }: { share: number; name: string | undefined; children: ReactNode }) {
	return (
		<li className="flex w-11 flex-col items-center gap-1" title={name}>
			{children}
			<span className="text-[11px] tabular-nums text-gray-300">{formatShare(share)}</span>
		</li>
	)
}
