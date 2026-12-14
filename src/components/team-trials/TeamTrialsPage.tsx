/**
 * The Team Trials planner (/app/team-trials), the PvP place's second page:
 * lay out fifteen runners by race, from the player's own veterans or from
 * umas they plan to train, and see what the lineup adds up to.
 * notes/team-trials-plan.md is the plan.
 *
 * WHAT IS THE SITE'S AND WHAT IS THE GAME'S. The navbar, the footer and the
 * bar under the navbar are the site's own and follow the theme. Everything
 * below that bar is drawn the game's way and keeps the game's colours on
 * every theme (teamTrials.css; the owner accepted the look on 2026-12-11).
 *
 * EARLY ACCESS for now (supporters, staff and accounts granted it): anyone
 * else gets the early-access card, and the API refuses the lineup routes
 * itself (views/team_trials.py EARLY_ACCESS_ONLY). Not prerendered and
 * noindex until it opens to everyone (PR 6 of the plan).
 *
 * THE DATA. Four reads, none of them this page's own to cache: the game's
 * rule tables (every sum takes them as a parameter, never a constant), the
 * team builder's catalogue (names, art, starting letters), the player's
 * veterans (the Collection's list), and the two saved lineups. A lineup on
 * the wire is ids only; `TrialsBook` is where an id becomes an uma or a
 * veteran.
 *
 * THE CLASS is a fact the account already holds for its income
 * (`team_trials_rank`): Class 1 fields one runner a race, Class 2 two, the
 * rest three. The page follows it and says which. There is no switch.
 *
 * Inside the /app loading gate, so it may read the account freely.
 */

import { useMemo, useState } from "react"
import { Loader2 } from "lucide-react"
import "./teamTrials.css"
import { usePvpAccess } from "../../hooks/usePvpAccess"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useTrialsLineups, type TrialsLineups } from "../../hooks/useTrialsLineups"
import { useCalculatorData } from "../../services/CalculatorContext"
import type { PvpTeamsSaveState } from "../../services/PvpTeamsContext"
import { useTeamTrialsRules } from "../../services/teamTrialsQueries"
import { useTrainedUmas } from "../../services/trainedUmaQueries"
import type { TeamTrialsRules, TrialsPlace, TrialsRaces, TrialsSlot } from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import {
	isEmpty, makeAce, placeRunner, removeRunner, setStyle, setTargets, slotAt, teamRating, type TrialsBook,
} from "../../utils/teamTrialsLineup"
import { runnersPerRace, runnersText } from "../../utils/teamTrialsRating"
import { ACTION_BUTTON } from "../pvp/gallery/galleryStyles"
import { PvpEarlyAccess } from "../pvp/PvpEarlyAccess"
import { PvpSwitch } from "../pvp/PvpSwitch"
import { SaveStatus } from "../pvp/SaveStatus"
import { GAME_ROOT } from "./gameArt"
import { SlotWindow } from "./SlotWindow"
import { TrialsBoard } from "./TrialsBoard"
import { TrialsPicker } from "./TrialsPicker"
import { RankEmblem, TrialsStage } from "./TrialsStage"

export function TeamTrialsPage() {
	const access = usePvpAccess()
	if (access === "pending") return <PvpEarlyAccess pending />
	if (access === "locked") {
		return (
			<PvpEarlyAccess
				pending={false}
				title="Team Trials is in early access"
				text="Our Patreon supporters get the Team Trials planner first."
			/>
		)
	}
	return <TrialsLoader />
}

/** The four reads. The planner draws once all of them are in. */
function TrialsLoader() {
	const rules = useTeamTrialsRules()
	const catalogue = usePvpCatalogue()
	const veterans = useTrainedUmas(true)
	const saved = useTrialsLineups(true)
	const { userStatsData, teamTrialsRankData } = useCalculatorData()

	const book = useMemo<TrialsBook | null>(() => {
		if (catalogue.status !== "ready" || !veterans.data) return null
		return { umasById: catalogue.umasById, veteransById: new Map(veterans.data.map((veteran) => [veteran.id, veteran])) }
	}, [catalogue, veterans.data])

	const failed = rules.isError || catalogue.status === "error" || veterans.isError || saved.status === "error"
	if (failed) {
		return (
			<>
				<TrialsBar />
				<div className="flex flex-col items-center gap-3 px-4 py-16 text-center text-sm text-gray-300" role="alert">
					<p>Team Trials didn&apos;t load.</p>
					<button
						type="button"
						className={ACTION_BUTTON}
						onClick={() => {
							// Whichever of the four failed. The catalogue's own hook retries on the next mount.
							if (rules.isError) void rules.refetch()
							if (veterans.isError) void veterans.refetch()
							if (saved.status === "error") saved.retry()
							if (catalogue.status === "error") window.location.reload()
						}}
					>
						Try again
					</button>
				</div>
			</>
		)
	}
	if (!rules.data || !book || !veterans.data || saved.status === "loading") {
		return (
			<>
				<TrialsBar />
				<div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-gray-400" role="status">
					<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
					Loading your lineup…
				</div>
			</>
		)
	}

	// The class the account plays in, by name ("Class 6"); null when none is set.
	const className = teamTrialsRankData.find((rank) => rank.id === userStatsData?.team_trials_rank)?.name ?? null
	return (
		<TrialsPlanner
			rules={rules.data}
			book={book}
			veterans={veterans.data}
			lineups={saved.lineups}
			saveState={saved.saveState}
			className={className}
			onLineup={(races) => saved.setLineup("current", races)}
		/>
	)
}

/**
 * The bar under the navbar: the site's own, as on /app/pvp. The PvP switch at
 * the left, the class the page is following and the save state at the right.
 */
function TrialsBar({ classText, saveState, hasLineup = false }: { classText?: React.ReactNode; saveState?: PvpTeamsSaveState; hasLineup?: boolean }) {
	return (
		<div data-popup-top-bar="" className="border-y border-gray-700/60 bg-gray-950/40 md:bg-gray-950 md:shadow-[0_8px_24px_rgba(0,0,0,0.22)]">
			<div className="mx-auto flex w-full max-w-[96rem] flex-col items-stretch gap-2 px-3 py-2 md:grid md:grid-cols-[1fr_auto_1fr] md:items-center md:px-2">
				<PvpSwitch page="team-trials" className="md:col-start-1 md:justify-self-start" />
				<p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-400 md:col-start-3 md:justify-self-end md:pr-2">
					{classText}
					{saveState && <SaveStatus mode="account" saveState={saveState} hasTeam={hasLineup} />}
				</p>
			</div>
		</div>
	)
}

function TrialsPlanner({ rules, book, veterans, lineups, saveState, className, onLineup }: {
	rules: TeamTrialsRules
	book: TrialsBook
	veterans: TrainedUma[]
	lineups: TrialsLineups
	saveState: PvpTeamsSaveState
	className: string | null
	onLineup: (races: TrialsRaces) => void
}) {
	const races = lineups.current
	const perRace = runnersPerRace(rules, className)
	// The slot whose window is open, and the place the picker is choosing for.
	const [selected, setSelected] = useState<TrialsPlace | null>(null)
	const [picking, setPicking] = useState<TrialsPlace | null>(null)

	const openPlace = (place: TrialsPlace) => {
		// An empty place goes straight to the picker; a filled one opens (or closes) her window.
		if (!slotAt(races, place)) setPicking(place)
		else setSelected(selected?.race === place.race && selected.index === place.index ? null : place)
	}
	const pick = (place: TrialsPlace, slot: TrialsSlot) => {
		onLineup(placeRunner(races, place, slot, book))
		setPicking(null)
		setSelected(place)
	}

	const selectedSlot = selected ? slotAt(races, selected) : null
	// "Saved" shows for a lineup that exists; an untouched empty board says nothing.
	const hasLineup = saveState !== "idle" || !isEmpty(races)

	return (
		<>
			<TrialsBar
				classText={
					<span>
						{className && <b className="font-semibold text-gray-200">{className}</b>}
						{className ? " · " : ""}
						{runnersText(perRace)}
					</span>
				}
				saveState={saveState}
				hasLineup={hasLineup}
			/>
			<div className={`${GAME_ROOT} g-page`}>
				<section className="g-screen" data-view="lineup" aria-label="Lineup">
					<TrialsStage
						book={book}
						races={races}
						ranks={<RankEmblem rules={rules} value={teamRating(rules, races, perRace, book)} label="Your team" />}
						onOpen={openPlace}
					/>
					<TrialsBoard rules={rules} book={book} races={races} perRace={perRace} goal={false} selected={selected} onOpen={openPlace} />
				</section>
			</div>

			{selected && selectedSlot && !picking && (
				<SlotWindow
					rules={rules}
					book={book}
					place={selected}
					slot={selectedSlot}
					goal={false}
					onStyle={(style) => onLineup(setStyle(races, selected, style))}
					onTarget={(score) => onLineup(setTargets(races, selected, { target_score: score }))}
					onChange={() => setPicking(selected)}
					onAce={() => {
						onLineup(makeAce(races, selected))
						setSelected({ race: selected.race, index: 0 })
					}}
					onRemove={() => {
						onLineup(removeRunner(races, selected))
						setSelected(null)
					}}
					onClose={() => setSelected(null)}
				/>
			)}
			{picking && (
				<TrialsPicker
					rules={rules}
					book={book}
					veterans={veterans}
					races={races}
					place={picking}
					onPick={(slot) => pick(picking, slot)}
					onClose={() => setPicking(null)}
				/>
			)}
		</>
	)
}
