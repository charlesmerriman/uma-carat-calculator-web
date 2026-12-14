/**
 * The planner, once its four reads are in (TeamTrialsPage.tsx loads them):
 * the bar's lineup toggle, the tabs, the board, and every window.
 *
 * TWO LINEUPS, ONE BOARD. The bar's toggle swaps the board between the
 * Current lineup (the team fielded today) and the Goal (the team the player
 * is building toward). A Goal that holds nothing READS AS the Current lineup,
 * so the Goal starts as "the same as now" without anything being written;
 * the first edit made on the Goal saves that copy with the edit in it.
 *
 * WHAT EACH TAB READS. Lineup and Score check read the lineup on the board.
 * Train next always reads the Current lineup: it is about what to train for
 * the team that runs today.
 *
 * Every edit is a function from lineup to lineup (utils/teamTrialsLineup.ts);
 * this component only holds what is open and hands the result to the saver.
 */

import { useMemo, useState } from "react"
import { ArrowLeftRight, CalendarDays, ChevronsUp, ClipboardCheck, Copy, Dumbbell, Users } from "lucide-react"
import type { TrialsLineups } from "../../hooks/useTrialsLineups"
import type { PvpTeamsSaveState } from "../../services/PvpTeamsContext"
import { useTeamTrialsWeeks } from "../../services/teamTrialsQueries"
import type { CatalogueSkill, CatalogueUma } from "../../types/pvpTeam"
import type { TeamTrialsRules, TrialsLineupKind, TrialsPlace, TrialsRaces, TrialsSlot, TrialsStyle } from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import { findings } from "../../utils/teamTrialsFindings"
import {
	allStronger, goalChange, goalMode, goalSummary, isEmpty, makeAce, makeSame, makeStronger, newSlot, placeRunner,
	placedCount, removeRunner, sameRaces, setStyle, setTargets, slotAt, slotSubject, teamRating, type GoalMode,
	type TrialsBook,
} from "../../utils/teamTrialsLineup"
import { slotOffer } from "../../utils/teamTrialsOffer"
import { TRIALS_RACES, formatPoints, runnersPerRace, runnersText, trialsRace } from "../../utils/teamTrialsRating"
import { trainGaps, usualLevel } from "../../utils/teamTrialsTrainNext"
import { CompareWindow } from "./CompareWindow"
import { GAME_ROOT } from "./gameArt"
import { GameButton, GameWindow } from "./gamePieces"
import { GoalChoice, TargetLetters } from "./GoalChoice"
import { RulesWindow, ScoreCheck } from "./ScoreCheck"
import { SlotOfferLines } from "./SlotOfferLines"
import { SlotWindow } from "./SlotWindow"
import { TrainNext } from "./TrainNext"
import { TrialsBar } from "./TrialsBar"
import { TrialsBoard } from "./TrialsBoard"
import { TrialsPicker } from "./TrialsPicker"
import { RankEmblem, TitleBar, TrialsStage } from "./TrialsStage"
import { TrialsTabs, type TrialsTab } from "./TrialsTabs"
import { WeeklyLog } from "./WeeklyLog"

/** The (i) on the title bar: the score table, from any tab. */
function InfoButton({ onClick }: { onClick: () => void }) {
	return (
		<button type="button" className="g-i" aria-label="What scores in a race" title="What scores in a race" onClick={onClick}>
			i
		</button>
	)
}

type TabKey = "lineup" | "check" | "train" | "log"

export function TrialsPlanner({ rules, book, veterans, umas, skillsById, lineups, saveState, className, onLineup }: {
	rules: TeamTrialsRules
	book: TrialsBook
	veterans: TrainedUma[]
	/** The catalogue's umas, in its own order: what Train next lists from. */
	umas: CatalogueUma[]
	skillsById: Map<number, CatalogueSkill>
	lineups: TrialsLineups
	saveState: PvpTeamsSaveState
	className: string | null
	onLineup: (kind: TrialsLineupKind, races: TrialsRaces) => void
}) {
	const perRace = runnersPerRace(rules, className)
	const [which, setWhich] = useState<TrialsLineupKind>("current")
	const [tab, setTab] = useState<TabKey>("lineup")
	// The slot whose window is open, and the place the picker is choosing for.
	const [selected, setSelected] = useState<TrialsPlace | null>(null)
	const [picking, setPicking] = useState<TrialsPlace | null>(null)
	// A veteran from the picker, side by side with the runner in the place being picked for.
	const [comparing, setComparing] = useState<{ veteran: TrainedUma; style: TrialsStyle } | null>(null)
	const [rulesOpen, setRulesOpen] = useState(false)
	const [confirmingReset, setConfirmingReset] = useState(false)

	const current = lineups.current
	// A Goal that holds nothing reads as the Current lineup (the header comment).
	const goalRaces = isEmpty(lineups.goal) ? current : lineups.goal
	const onGoal = which === "goal"
	const races = onGoal ? goalRaces : current
	const save = (next: TrialsRaces) => onLineup(which, next)

	const found = useMemo(() => findings({ rules, races, perRace, book, skillsById }), [rules, races, perRace, book, skillsById])
	const average = useMemo(() => usualLevel(veterans), [veterans])
	const gaps = useMemo(
		() => trainGaps({ rules, races: current, perRace, book, veterans, umas }),
		[rules, current, perRace, book, veterans, umas]
	)
	const goal = useMemo(() => goalSummary(rules, current, goalRaces, perRace, book), [rules, current, goalRaces, perRace, book])

	// The Weekly log: read here, not in its tab, because the tab's cell shows this week's best.
	const log = useTeamTrialsWeeks(true)
	const thisWeek = log.data?.weeks.find((week) => week.week_start === log.data.this_week)
	// Who "Top runner" offers: the Current lineup's umas, each once, in board order.
	const runners = useMemo(() => {
		const ids = new Set(TRIALS_RACES.flatMap((race) => current[race.key]).flatMap((slot) => (slot ? [slot.uma] : [])))
		return [...ids].map((id) => ({ id, name: book.umasById.get(id)?.name ?? "Unknown uma" }))
	}, [current, book])
	// The game's classes by name, lowest first.
	const classNames = useMemo(
		() => rules.classes.map((entry) => entry.team_class).sort((a, b) => a - b).map((number) => `Class ${number}`),
		[rules]
	)

	const openPlace = (place: TrialsPlace) => {
		// An empty place goes straight to the picker; a filled one opens (or closes) her window.
		if (!slotAt(races, place)) setPicking(place)
		else setSelected(selected?.race === place.race && selected.index === place.index ? null : place)
	}
	const pick = (place: TrialsPlace, slot: TrialsSlot) => {
		save(placeRunner(races, place, slot, book))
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
	const closeAll = () => {
		setSelected(null)
		setPicking(null)
		setComparing(null)
	}
	const chooseGoal = (place: TrialsPlace, mode: GoalMode) => {
		if (mode === "same") save(makeSame(goalRaces, place, current, book))
		else if (mode === "stronger") save(makeStronger(goalRaces, place, current, book))
		else setPicking(place)
	}

	const selectedSlot = selected ? slotAt(races, selected) : null
	const selectedSubject = selected && selectedSlot ? slotSubject(selectedSlot, trialsRace(selected.race), book) : null
	// The runner the picker would replace, when she is one of the player's veterans: who "Compare with" compares to.
	const pickingSlot = picking ? slotAt(races, picking) : null
	const pickingVeteran = picking && pickingSlot ? slotSubject(pickingSlot, trialsRace(picking.race), book).veteran : undefined
	// "Saved" shows for a lineup that exists; an untouched empty board says nothing.
	const hasLineup = saveState !== "idle" || !isEmpty(current) || !isEmpty(lineups.goal)

	const tabs: Array<TrialsTab<TabKey>> = [
		{
			key: "lineup", icon: Users, label: onGoal ? "Goal lineup" : "Lineup", narrow: onGoal ? "Goal" : undefined,
			figure: String(placedCount(races, perRace)), note: `of ${perRace * TRIALS_RACES.length} placed`,
		},
		{ key: "check", icon: ClipboardCheck, label: "Score check", narrow: "Check", figure: String(found.length), note: "to look at" },
		{ key: "train", icon: Dumbbell, label: "Train next", narrow: "Train", figure: String(gaps.length), note: gaps.length === 1 ? "slot under your level" : "slots under your level" },
		{ key: "log", icon: CalendarDays, label: "Weekly log", narrow: "Log", figure: thisWeek ? formatPoints(thisWeek.best_score) : "No match", note: "this week" },
	]
	const info = <InfoButton onClick={() => setRulesOpen(true)} />
	const gain = goal.then - goal.now

	return (
		<>
			<TrialsBar
				which={which}
				onWhich={(kind) => {
					setWhich(kind)
					closeAll()
				}}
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
						closeAll()
					}}
				/>
				<section className="g-screen" data-view={tab} role="tabpanel" aria-label={tabs.find((entry) => entry.key === tab)?.label}>
					{tab === "lineup" && (
						<>
							<TrialsStage
								book={book}
								races={races}
								goal={onGoal}
								ranks={
									onGoal ? (
										<>
											<RankEmblem rules={rules} value={goal.now} label="Now" />
											<span className="g-to" aria-hidden="true" />
											<RankEmblem rules={rules} value={goal.then} label="Goal" />
										</>
									) : (
										<RankEmblem rules={rules} value={teamRating(rules, current, perRace, book)} label="Your team" />
									)
								}
								info={info}
								onOpen={openPlace}
							/>
							{onGoal && (
								<div className="g-goalbar">
									<p>
										<b className={gain < 0 ? "g-down" : "g-up"}>
											{gain < 0 ? "-" : "+"}
											{formatPoints(Math.abs(gain))}
										</b>
										<span>
											{goal.changed} {goal.changed === 1 ? "slot changes" : "slots change"} · {goal.toTrain} still to train
										</span>
									</p>
									<div>
										<GameButton icon={ChevronsUp} small narrow="All stronger" onClick={() => save(allStronger(goalRaces, current, book))}>
											Same team, all stronger
										</GameButton>
										<GameButton icon={Copy} small narrow="Start over" disabled={sameRaces(goalRaces, current)} onClick={() => setConfirmingReset(true)}>
											Start over from current
										</GameButton>
									</div>
								</div>
							)}
							<TrialsBoard
								rules={rules}
								book={book}
								races={races}
								perRace={perRace}
								goal={onGoal}
								selected={selected}
								changeOf={onGoal ? (place) => goalChange(rules, current, goalRaces, place, book) : undefined}
								onOpen={openPlace}
							/>
						</>
					)}
					{tab === "check" && (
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
					{tab === "train" && (
						<>
							<header className="g-head">
								<TitleBar info={info} />
							</header>
							<div className="g-body">
								<TrainNext gaps={gaps} book={book} average={average} />
							</div>
						</>
					)}
					{tab === "log" && (
						<>
							<header className="g-head">
								<TitleBar info={info} />
							</header>
							<div className="g-body">
								<WeeklyLog
									log={log.data ?? null}
									status={log.isError ? "error" : log.data ? "ready" : "loading"}
									onRetry={() => void log.refetch()}
									umasById={book.umasById}
									runners={runners}
									classNames={classNames}
									className={className}
								/>
							</div>
						</>
					)}
				</section>
			</div>

			{tab === "lineup" && selected && selectedSlot && selectedSubject && !picking && (
				<SlotWindow
					rules={rules}
					book={book}
					place={selected}
					slot={selectedSlot}
					goal={onGoal}
					goalChoice={
						onGoal && (
							<GoalChoice
								mode={goalMode(selectedSlot, slotAt(current, selected))}
								hasCurrent={slotAt(current, selected) !== null}
								hasVeteran={slotAt(current, selected)?.trained_uma != null}
								onChoose={(mode) => chooseGoal(selected, mode)}
							/>
						)
					}
					afterTarget={
						onGoal &&
						selectedSubject.kind !== "veteran" && (
							<TargetLetters
								apt={selectedSubject.apt}
								goalApt={selectedSubject.goalApt}
								race={trialsRace(selected.race)}
								style={selectedSlot.style}
								onChange={(targets) => save(setTargets(races, selected, targets))}
							/>
						)
					}
					extra={
						selectedSubject.veteran && (
							<SlotOfferLines
								rules={rules}
								offer={slotOffer(rules, selectedSubject.veteran, trialsRace(selected.race), selectedSlot.style, skillsById)}
								race={trialsRace(selected.race)}
								ace={selected.index === 0}
							/>
						)
					}
					onStyle={(style) => save(setStyle(races, selected, style))}
					onTarget={(score) => save(setTargets(races, selected, { target_score: score }))}
					onChange={() => setPicking(selected)}
					onAce={() => {
						save(makeAce(races, selected))
						setSelected({ race: selected.race, index: 0 })
					}}
					onRemove={() => {
						save(removeRunner(races, selected))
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
			{confirmingReset && (
				<GameWindow
					title="Start over from current"
					onClose={() => setConfirmingReset(false)}
					foot={
						<>
							<GameButton onClick={() => setConfirmingReset(false)}>Cancel</GameButton>
							<GameButton
								icon={Copy}
								go
								onClick={() => {
									onLineup("goal", current)
									setConfirmingReset(false)
									setSelected(null)
								}}
							>
								Start over
							</GameButton>
						</>
					}
				>
					<div className="g-dialog__body">
						<p className="g-confirm">Your goal lineup becomes a copy of your current lineup. Its targets and plans are replaced.</p>
					</div>
				</GameWindow>
			)}
		</>
	)
}
