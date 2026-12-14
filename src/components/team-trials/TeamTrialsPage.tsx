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
import { ArrowLeftRight, ClipboardCheck, Loader2, Users } from "lucide-react"
import "./teamTrials.css"
import { usePvpAccess } from "../../hooks/usePvpAccess"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useTrialsLineups, type TrialsLineups } from "../../hooks/useTrialsLineups"
import { useCalculatorData } from "../../services/CalculatorContext"
import type { PvpTeamsSaveState } from "../../services/PvpTeamsContext"
import { useTeamTrialsRules } from "../../services/teamTrialsQueries"
import { useTrainedUmas } from "../../services/trainedUmaQueries"
import type { CatalogueSkill } from "../../types/pvpTeam"
import type { TeamTrialsRules, TrialsPlace, TrialsRaces, TrialsSlot, TrialsStyle } from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import { findings } from "../../utils/teamTrialsFindings"
import {
	isEmpty, makeAce, newSlot, placeRunner, placedCount, removeRunner, setStyle, setTargets, slotAt, slotSubject, teamRating,
	type TrialsBook,
} from "../../utils/teamTrialsLineup"
import { slotOffer } from "../../utils/teamTrialsOffer"
import { TRIALS_RACES, runnersPerRace, runnersText, trialsRace } from "../../utils/teamTrialsRating"
import { ACTION_BUTTON } from "../pvp/gallery/galleryStyles"
import { PvpEarlyAccess } from "../pvp/PvpEarlyAccess"
import { PvpSwitch } from "../pvp/PvpSwitch"
import { SaveStatus } from "../pvp/SaveStatus"
import { CompareWindow } from "./CompareWindow"
import { GAME_ROOT } from "./gameArt"
import { RulesWindow, ScoreCheck } from "./ScoreCheck"
import { SlotOfferLines } from "./SlotOfferLines"
import { SlotWindow } from "./SlotWindow"
import { TrialsBoard } from "./TrialsBoard"
import { TrialsPicker } from "./TrialsPicker"
import { RankEmblem, TitleBar, TrialsStage } from "./TrialsStage"
import { TrialsTabs, type TrialsTab } from "./TrialsTabs"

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

const NO_SKILLS = new Map<number, CatalogueSkill>()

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
			skillsById={catalogue.status === "ready" ? catalogue.skillsById : NO_SKILLS}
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

/** The (i) on the title bar: the score table, from any tab. */
function InfoButton({ onClick }: { onClick: () => void }) {
	return (
		<button type="button" className="g-i" aria-label="What scores in a race" title="What scores in a race" onClick={onClick}>
			i
		</button>
	)
}

type TabKey = "lineup" | "check"

function TrialsPlanner({ rules, book, veterans, skillsById, lineups, saveState, className, onLineup }: {
	rules: TeamTrialsRules
	book: TrialsBook
	veterans: TrainedUma[]
	skillsById: Map<number, CatalogueSkill>
	lineups: TrialsLineups
	saveState: PvpTeamsSaveState
	className: string | null
	onLineup: (races: TrialsRaces) => void
}) {
	const races = lineups.current
	const perRace = runnersPerRace(rules, className)
	const [tab, setTab] = useState<TabKey>("lineup")
	// The slot whose window is open, and the place the picker is choosing for.
	const [selected, setSelected] = useState<TrialsPlace | null>(null)
	const [picking, setPicking] = useState<TrialsPlace | null>(null)
	// A veteran from the picker, side by side with the runner in the place being picked for.
	const [comparing, setComparing] = useState<{ veteran: TrainedUma; style: TrialsStyle } | null>(null)
	const [rulesOpen, setRulesOpen] = useState(false)

	const found = useMemo(() => findings({ rules, races, perRace, book, skillsById }), [rules, races, perRace, book, skillsById])

	const openPlace = (place: TrialsPlace) => {
		// An empty place goes straight to the picker; a filled one opens (or closes) her window.
		if (!slotAt(races, place)) setPicking(place)
		else setSelected(selected?.race === place.race && selected.index === place.index ? null : place)
	}
	const pick = (place: TrialsPlace, slot: TrialsSlot) => {
		onLineup(placeRunner(races, place, slot, book))
		setPicking(null)
		setComparing(null)
		setSelected(place)
	}
	/** From a Score check line: back to the board, with that slot open. */
	const goToPlace = (place: TrialsPlace) => {
		setTab("lineup")
		if (slotAt(races, place)) setSelected(place)
		else setPicking(place)
	}

	const selectedSlot = selected ? slotAt(races, selected) : null
	const selectedVeteran = selected && selectedSlot ? slotSubject(selectedSlot, trialsRace(selected.race), book).veteran : undefined
	// The runner the picker would replace, when she is one of the player's veterans: who "Compare with" compares to.
	const pickingSlot = picking ? slotAt(races, picking) : null
	const pickingVeteran = picking && pickingSlot ? slotSubject(pickingSlot, trialsRace(picking.race), book).veteran : undefined
	// "Saved" shows for a lineup that exists; an untouched empty board says nothing.
	const hasLineup = saveState !== "idle" || !isEmpty(races)

	const tabs: Array<TrialsTab<TabKey>> = [
		{ key: "lineup", icon: Users, label: "Lineup", figure: String(placedCount(races, perRace)), note: `of ${perRace * TRIALS_RACES.length} placed` },
		{ key: "check", icon: ClipboardCheck, label: "Score check", narrow: "Check", figure: String(found.length), note: "to look at" },
	]
	const info = <InfoButton onClick={() => setRulesOpen(true)} />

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
				<TrialsTabs
					tabs={tabs}
					value={tab}
					onChange={(next) => {
						setTab(next)
						setSelected(null)
					}}
				/>
				<section className="g-screen" data-view={tab} role="tabpanel" aria-label={tabs.find((entry) => entry.key === tab)?.label}>
					{tab === "lineup" ? (
						<>
							<TrialsStage
								book={book}
								races={races}
								ranks={<RankEmblem rules={rules} value={teamRating(rules, races, perRace, book)} label="Your team" />}
								info={info}
								onOpen={openPlace}
							/>
							<TrialsBoard rules={rules} book={book} races={races} perRace={perRace} goal={false} selected={selected} onOpen={openPlace} />
						</>
					) : (
						<>
							<header className="g-head">
								{/* The score table is on this tab already, so its (i) is left off. */}
								<TitleBar />
							</header>
							<div className="g-body">
								<ScoreCheck rules={rules} book={book} found={found} onOpen={goToPlace} />
							</div>
						</>
					)}
				</section>
			</div>

			{tab === "lineup" && selected && selectedSlot && !picking && (
				<SlotWindow
					rules={rules}
					book={book}
					place={selected}
					slot={selectedSlot}
					goal={false}
					extra={
						selectedVeteran && (
							<SlotOfferLines
								rules={rules}
								offer={slotOffer(rules, selectedVeteran, trialsRace(selected.race), selectedSlot.style, skillsById)}
								race={trialsRace(selected.race)}
								ace={selected.index === 0}
							/>
						)
					}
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
					cardAction={
						pickingVeteran
							? (row) =>
									row.veteran.id !== pickingVeteran.id && (
										<button type="button" className="g-vet__cmp" onClick={() => setComparing({ veteran: row.veteran, style: row.style })}>
											<ArrowLeftRight aria-hidden="true" />
											Compare with {book.umasById.get(pickingVeteran.uma)?.name ?? "her"}
										</button>
									)
							: undefined
					}
					// The compare opens over the picker, which keeps its search and filters for the way back.
					covered={comparing != null}
					onPick={(slot) => pick(picking, slot)}
					onClose={() => setPicking(null)}
				/>
			)}
			{picking && pickingSlot && pickingVeteran && comparing && (
				<CompareWindow
					rules={rules}
					book={book}
					races={races}
					place={picking}
					current={{ veteran: pickingVeteran, uma: book.umasById.get(pickingVeteran.uma), style: pickingSlot.style }}
					other={{ veteran: comparing.veteran, uma: book.umasById.get(comparing.veteran.uma), style: comparing.style }}
					skillsById={skillsById}
					onSwap={() => pick(picking, newSlot(comparing.veteran.uma, comparing.style, comparing.veteran.id))}
					onClose={() => setComparing(null)}
				/>
			)}
			{rulesOpen && <RulesWindow rules={rules} onClose={() => setRulesOpen(false)} />}
		</>
	)
}
