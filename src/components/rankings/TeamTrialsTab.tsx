/**
 * The Rankings page's Team Trials tab (`?view=team-trials`): who players run
 * in their saved Team Trials lineups (notes/team-trials-plan.md, PR 11; canvas
 * still 23). Counted from Current lineups and linked veterans only, staff
 * out: what people field, never what they plan.
 *
 * Built from the kit, as the Players tab is: the hero (the most-run uma on
 * her colours), a lens for the race, then
 *
 *   All races   a wall of the most run, each race's strategies as
 *               shares, and each race's most common Ace
 *   one race    its most run and its Aces as ranked lists, and its strategies
 *
 * and under them, for either view, the figures across every player
 * (TeamTrialsSitewide.tsx): average scores and skill fire rates from stored
 * matches, the cards and parents of fielded veterans. They have no floor, so
 * they show while the lists above still count down to theirs.
 *
 * SHARES, NEVER A COUNT OF LINEUPS (the page's rule, owner 2026-10-28): the
 * still drew "On 261 of 412 saved lineups", and the tab says "In 63% of saved
 * lineups". The one count is the line a list shows before it has enough
 * lineups to be more than a few players' own teams (the server's floor):
 * how many more it waits for.
 *
 * The site's look, with every uma a FramedUma: the game's look is the
 * planner's alone.
 */

import { useState } from "react"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { isLimited, type TeamTrialsRankingsPayload, type TrialsRankingsRace, type TrialsShareRow } from "../../types/rankingsTabs"
import type { PvpStyle } from "../../types/pvpGuide"
import { useRankingsPayload } from "../../hooks/useRankingsPayload"
import { usePvpCatalogue, type PvpCatalogueIndex } from "../../hooks/usePvpCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { formatShare } from "../../utils/guideRankings"
import { hoverCardProps } from "../../utils/hoverCards"
import { movement } from "../../utils/rankingsMovement"
import { trialsRace } from "../../utils/teamTrialsRating"
import {
	TRIALS_RANKINGS_VIEWS,
	mostRun,
	needsLine,
	needsOf,
	raceOf,
	styleShares,
	topAces,
	topStyle,
	drawnTraining,
	trainingOf,
	whereSheRuns,
	type TrialsRankingsView,
} from "../../utils/teamTrialsRankings"
import { EmptyBox } from "../EmptyBox"
import { FramedUma } from "../FramedUma"
import { TrainingDetail, TrialsSitewide } from "./TeamTrialsSitewide"
import { useReportUpdated } from "./rankingsUpdated"
import { Lens } from "./kit/Lens"
import type { MovementValue } from "./kit/Movement"
import { Panel } from "./kit/Panel"
import { RankHero, type StatFigure } from "./kit/RankHero"
import { RankRow } from "./kit/RankRow"
import { RankedList } from "./kit/RankedList"
import { StyleLegend } from "./kit/StyleLegend"
import { Wall } from "./kit/Wall"
import { RankingsLimited } from "./kit/limited"

const PANEL_NOTE = "rk-panel p-4 text-sm text-gray-300"
/** Two lists side by side once both fit at 27rem, and never three: they come in pairs. */
const GRID = "grid grid-cols-1 items-start gap-3.5 @min-[54.875rem]:grid-cols-2"
const WAITING = "px-1 text-[13px] text-gray-400"

export function TeamTrialsTab() {
	const state = useRankingsPayload<TeamTrialsRankingsPayload>("/rankings/team-trials")
	const catalogue = usePvpCatalogue()
	const oguri = useOguriLeaves("rankings/team-trials", state.status === "ready" && catalogue.status === "ready")
	if (state.status === "refused") return <p className={PANEL_NOTE}>Rankings are open to supporters first.</p>
	if (state.status === "error" || catalogue.status === "error") {
		return <p className={PANEL_NOTE}>The rankings didn't load. Reload the page to try again.</p>
	}
	if (state.status !== "ready" || catalogue.status !== "ready") {
		return (
			<OguriLoading in="page" ref={oguri}>Counting the lineups...</OguriLoading>
		)
	}
	// A free reader's wall is cut at twenty and each race's lists at ten, by the server (kit/limited.ts).
	return (
		<RankingsLimited value={isLimited(state.payload)}>
			<TeamTrialsBody payload={state.payload} catalogue={catalogue} />
		</RankingsLimited>
	)
}

function TeamTrialsBody({ payload, catalogue }: { payload: TeamTrialsRankingsPayload; catalogue: PvpCatalogueIndex }) {
	useReportUpdated(payload.generated_at)
	const [view, setView] = useState<TrialsRankingsView>("all")
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	const pairs = catalogue.catalogue.character_colours
	const race = view === "all" ? undefined : raceOf(payload, view)
	const raceLabel = view === "all" ? "" : trialsRace(view).label
	const waiting = needsOf(payload, view) > 0
	const { rows, previous } = mostRun(payload, view)
	// Only the umas the catalogue can draw (the server leaves the rest out for a free reader already).
	const listed = rows.filter((row) => catalogue.umasById.has(row.uma))
	const moves = movement(listed.map((row) => row.uma), previous)
	const first = listed[0] ? catalogue.umasById.get(listed[0].uma) : undefined

	let figures: StatFigure[] = []
	if (first && view === "all") {
		// Where the most-run uma runs: her share of each race's lineups, and as its Ace.
		const where = whereSheRuns(payload, first.id)
		const [most] = where
		figures = [
			...where.slice(0, 2).map((entry) => ({ label: `Runs her in ${trialsRace(entry.race).label}`, value: formatShare(entry.share) })),
			...(most?.ace != null ? [{ label: `Their ${trialsRace(most.race).label} Ace`, value: formatShare(most.ace) }] : []),
		]
	} else if (first && race) {
		const style = topStyle(race)
		const ace = race.aces.find((row) => row.uma === first.id)
		figures = [
			...(ace ? [{ label: "As the Ace", value: formatShare(ace.share) }] : []),
			...(style ? [{ label: `${style.label} runners`, value: formatShare(style.share) }] : []),
			...(race.spread != null ? [{ label: "Run three strategies", value: formatShare(race.spread) }] : []),
		]
	}

	return (
		<div className="flex flex-col gap-[1.125rem]">
			<RankHero
				title={view === "all" ? "Who Players Run in Team Trials" : `Who Players Run in ${raceLabel}`}
				top={
					first && listed[0]
						? {
								place: "#1 most run",
								name: first.name,
								line: (
									<>
										In <b>{formatShare(listed[0].share)}</b> of {view === "all" ? "saved lineups" : `lineups with a ${raceLabel} runner`}
									</>
								),
								art: <FramedUma src={first.portrait ?? first.image} layers={first.portrait_layers} oshi={oshiIds.has(first.id)} className="enc-hero__art" />,
								shape: "uma",
								colours: first.character_id != null ? pairs?.[String(first.character_id)] : undefined,
								href: hrefs.uma(first.id),
								hover: hoverCardProps("uma", first.id),
							}
						: null
				}
				figures={figures}
			/>

			<Lens label="Race" options={TRIALS_RANKINGS_VIEWS.map((entry) => ({ id: entry.id, label: entry.label }))} value={view} onChange={setView} />

			{waiting ? (
				<EmptyBox>{needsLine(payload, view)}</EmptyBox>
			) : view === "all" ? (
				<div className={GRID}>
					<Panel title="Most Run" hint="Share of saved lineups that run her, in any race.">
						<Wall
							label="Most run, in any race"
							entries={listed.flatMap((row) => {
								const uma = catalogue.umasById.get(row.uma)
								return uma ? [{ uma, count: formatShare(row.share) }] : []
							})}
							colours={pairs}
						/>
					</Panel>
					<div className="flex min-w-0 flex-col gap-3.5">
						<Panel title="Strategies in Each Race" hint="Share of runners on each strategy.">
							{payload.by_race.map((entry) => (
								<div key={entry.race} className="flex flex-col gap-1.5">
									<h3 className="px-0.5 text-sm font-bold text-gray-100">{trialsRace(entry.race).label}</h3>
									{entry.needs > 0 ? <p className={WAITING}>{needsLine(payload, entry.race)}</p> : <StyleSplit race={entry} />}
								</div>
							))}
						</Panel>
						<Aces payload={payload} catalogue={catalogue} />
					</div>
				</div>
			) : (
				race && (
					<div className={GRID}>
						<UmaList
							label={`Most Run in ${raceLabel}`}
							hint={`Share of lineups with a ${raceLabel} runner.`}
							rows={listed}
							moves={moves}
							catalogue={catalogue}
							empty={`Nobody has a ${raceLabel} runner yet.`}
							training={payload}
						/>
						<div className="flex min-w-0 flex-col gap-3.5">
							<Panel
								title={`${raceLabel} Strategies`}
								hint={race.spread != null ? `${formatShare(race.spread)} of full ${raceLabel} teams run three different strategies.` : "Share of runners on each strategy."}
							>
								<StyleSplit race={race} />
							</Panel>
							<UmaList
								label={`${raceLabel} Aces`}
								hint="Share of lineups with her as this race's Ace."
								rows={race.aces.filter((row) => catalogue.umasById.has(row.uma))}
								catalogue={catalogue}
								empty="Nobody has picked an Ace here yet."
							/>
						</div>
					</div>
				)
			)}

			<TrialsSitewide payload={payload} view={view} catalogue={catalogue} />
		</div>
	)
}

/** A race's runners split by strategy, each in the running style's colour. */
function StyleSplit({ race }: { race: TrialsRankingsRace }) {
	const shares = styleShares(race)
	return (
		<>
			<StyleLegend entries={shares.map((entry) => [entry.style as PvpStyle, formatShare(entry.share)])} />
		</>
	)
}

/**
 * Umas as ranked rows: her frame, her name and her share.
 * With `training`, a row opens on her veterans' deck and parents.
 */
function UmaList({ label, hint, rows, moves, catalogue, empty, training }: {
	label: string
	hint: string
	rows: TrialsShareRow[]
	moves?: ReadonlyMap<number, MovementValue>
	catalogue: PvpCatalogueIndex
	empty: string
	training?: TeamTrialsRankingsPayload
}) {
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	const drawn = (uma: number) => {
		const shown = training && drawnTraining(trainingOf(training, uma), catalogue)
		return shown && <TrainingDetail {...shown} catalogue={catalogue} />
	}
	return (
		<RankedList
			label={label}
			asked={label}
			title
			hint={hint}
			items={rows}
			itemKey={(row) => row.uma}
			moves={moves}
			empty={empty}
			render={(row, index) => {
				const uma = catalogue.umasById.get(row.uma)
				return (
					<RankRow
						place={index + 1}
						art={<FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshiIds.has(row.uma)} className="w-14" />}
						name={uma?.name ?? "Unknown uma"}
						movement={moves?.get(row.uma) ?? null}
						count={formatShare(row.share)}
						detail={drawn(row.uma)}
						href={hrefs.uma(row.uma)}
						hover={hoverCardProps("uma", row.uma)}
					/>
				)
			}}
		/>
	)
}

/** Each listed race's most common Ace: her frame, her name over the race, and her share of that race's lineups. */
function Aces({ payload, catalogue }: { payload: TeamTrialsRankingsPayload; catalogue: PvpCatalogueIndex }) {
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	const aces = topAces(payload).filter((entry) => catalogue.umasById.has(entry.uma))
	if (aces.length === 0) return null
	return (
		<Panel title="The Ace of Each Race" hint="The uma most lineups make that race's Ace.">
			<ol className="flex flex-col divide-y divide-edge">
				{aces.map((entry) => {
					const uma = catalogue.umasById.get(entry.uma)
					return (
						<li key={entry.race}>
							<RankRow
								place={null}
								art={<FramedUma src={uma?.portrait ?? uma?.image} layers={uma?.portrait_layers} small={uma?.portrait_layers_small} oshi={oshiIds.has(entry.uma)} className="w-14" />}
								name={uma?.name ?? "Unknown uma"}
								sub={trialsRace(entry.race).label}
								count={formatShare(entry.share)}
								href={hrefs.uma(entry.uma)}
								hover={hoverCardProps("uma", entry.uma)}
							/>
						</li>
					)
				})}
			</ol>
		</Panel>
	)
}
