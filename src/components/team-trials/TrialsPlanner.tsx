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
 * A RACE'S PAGE is `?race=<key>` on this route (RacePage.tsx; the plan's
 * PR 4), read here from the URL so the browser's Back and a shared link both
 * work. A filled place on the board PUSHES its race's page (with the place in
 * the history entry's state, so a phone opens on her tab); the page's strip
 * REPLACES as it switches races, so one Back always returns to the board. An
 * unknown key reads as the board, never as Sprint. The picker stays a window
 * over either view, and a pick lands where the picker was opened from.
 *
 * PLANNED RUNNERS (the race pages' bench, PR 5.4) are one list per race shared
 * by both lineups. An edit that touches them reaches the saver as one change
 * with the lineups it moved (`commitPage`), so the saver can send the plans
 * before the lineup that names them.
 *
 * STORED MATCHES are read whenever the planner is up: the Score check's Ace
 * note argues from them (utils/teamTrialsFindings.ts `aceNote`), and its
 * count is on the tabs from every tab. They also feed the board's "Match
 * averages" switch, a race page (its runners' figures and "Ran it before"),
 * the Weekly log (its match lists) and the match file window ("Already
 * saved", "All new matches"). The figures are worked out once here
 * (utils/teamTrialsStats.ts) and handed down; nothing below computes them.
 * How often each runner's skills fired is a separate, smaller read, made only
 * while a race page or Train next is open (the list leaves the skill ids out).
 * A guest has none of these: the routes are an account's, so a guest's page
 * never asks, and the switch, the figures, the skill lines, the choice of
 * matches and "Ran it before" are not drawn for them.
 *
 * RECENT MATCHES ONLY (WindowChoice.tsx, utils/teamTrialsWindow.ts; the team,
 * 2026-12-21). One choice narrows every figure built from many matches, and it
 * is applied ONCE, here: `counted` is the narrowed list, `since` its start,
 * and the averages, the fire rates, Score check's Ace note, "Ran it before",
 * Train next and the share picture all come from those two. The full list goes
 * only where a match is a fact and not part of a figure: the Weekly log, the
 * match file window ("Already saved"), the newest Support Bonus, and whether
 * the board opens on averages (below).
 *
 * MATCH AVERAGES ARE THE BOARD'S DEFAULT (the team, 2026-12-19: they tell a
 * player more than the score, so they come first). Until the player presses the
 * switch it follows the matches: on once they have loaded and at least one
 * runner of the Current lineup has a stored match (the matches are the
 * Current team's games, so the Goal never decides it), off for an account
 * with none, whose board would read "No matches" on every slot. Every stored
 * match decides it, not the recent ones: picking "This week" on a Monday then
 * reads "No matches" under the player's own choice, and never swaps the board
 * to other figures. A press is kept until the page is left; nothing remembers
 * it on the device (the choice of matches is remembered: trialsWindowStore.ts).
 *
 * WATCHING THE MATCH FOLDER is the app's (services/umadumpWatch/), so new
 * matches are stored whichever /app page is open; this page's one control is
 * in the bar, beside the save state, on every tab (TrialsBar.tsx). The board's
 * tools row has no room for a fourth button: it would cover the title on a
 * phone and the Team Rank crest on a wide screen. A guest has no control:
 * a watched match is stored on the account.
 *
 * A GUEST OPENS ON THE GOAL. Every runner of theirs is a plan, and a plan
 * counts only on the Goal, so their Current lineup always adds up to 0. A
 * guest who switches to Current is opened there from then on, on this device
 * (services/guestTeamTrialsStore.ts).
 *
 * Every edit is a function from lineup to lineup (utils/teamTrialsLineup.ts);
 * this component only holds what is open and hands the result to the saver.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { ArrowLeftRight, CalendarDays, ChartColumn, ChevronsUp, ClipboardCheck, Copy, Dumbbell, FileUp, Undo2, Users } from "lucide-react"
import { toast } from "sonner"
import { useTrialsMatchFile } from "../../hooks/useTrialsMatchFile"
import type { TrialsChange, TrialsLineups } from "../../hooks/useTrialsLineups"
import { readGuestTrialsBoard, rememberGuestTrialsBoard } from "../../services/guestTeamTrialsStore"
import type { PvpTeamsSaveState } from "../../services/PvpTeamsContext"
import { useTeamTrialsMatchSkills, useTeamTrialsMatches, useTeamTrialsWeeks } from "../../services/teamTrialsQueries"
import { useTrialsWindow } from "../../services/trialsWindowStore"
import type { CatalogueSkill, CatalogueUma } from "../../types/pvpTeam"
import type {
	TeamTrialsRules, TrialsLineupKind, TrialsPlace, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle,
} from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import { findings } from "../../utils/teamTrialsFindings"
import {
	allStronger, goalChange, goalSummary, isEmpty, makeActive, makeStronger, newSlot, placeRunner, placedCount, sameRaces, slotAt,
	slotSubject, teamRating, type TrialsBook,
} from "../../utils/teamTrialsLineup"
import { lastMatchLine, matchPlayedText } from "../../utils/teamTrialsMatch"
import { addPlan, newPlan, planSlot, plansOf, putInSlot, takeBack } from "../../utils/teamTrialsPlans"
import { ifAllActivate, slotOffer } from "../../utils/teamTrialsOffer"
import { TRIALS_RACES, TRIALS_STYLES, formatPoints, runnersPerRace, runnersText, trialsRace, type TrialsRace } from "../../utils/teamTrialsRating"
import { averageSums, runnerStats, skillFires, statsKey, type RunnerStats } from "../../utils/teamTrialsStats"
import { runnerKey, runnerKeyOf } from "../../utils/trainedUmaKeys"
import { trainPlaces, usualCount, usualLevel } from "../../utils/teamTrialsTrainNext"
import { gameClassNames, weekStart } from "../../utils/teamTrialsWeeks"
import { matchesSince, windowSince } from "../../utils/teamTrialsWindow"
import { CompareWindow } from "./CompareWindow"
import { GAME_ROOT } from "./gameArt"
import { ShareLineupButton } from "./share/ShareLineupButton"
import { GameButton, GameWindow } from "./gamePieces"
import { MatchFileWindow } from "./MatchFileWindow"
import { MatchReview } from "./MatchReview"
import { RulesWindow, ScoreCheck } from "./ScoreCheck"
import type { DeckCatalogue } from "./PlannedRunnerColumn"
import { RacePage, type RaceMatches, type RacePageChange } from "./RacePage"
import { TrainNext } from "./TrainNext"
import { TrialsBar } from "./TrialsBar"
import { TrialsGuestContext } from "./trialsGuest"
import { TrialsSignIn } from "./TrialsSignIn"
import { TrialsBoard } from "./TrialsBoard"
import { TrialsPicker, type PickerRow, type PickerSort } from "./TrialsPicker"
import { RankEmblem, TitleBar, TrialsStage } from "./TrialsStage"
import { useRankUpMotion } from "./useRankUpMotion"
import { TrialsTabs, type TrialsTab } from "./TrialsTabs"
import { WeeklyLog } from "./WeeklyLog"
import { WindowChoice } from "./WindowChoice"
import type { GameIdIndex } from "../../utils/veteranGameData"

/** The (i) on the title bar: the score table, from any tab. */
function InfoButton({ onClick }: { onClick: () => void }) {
	return (
		<button type="button" className="g-i" aria-label="What Scores in a Race" title="What Scores in a Race" onClick={onClick}>
			i
		</button>
	)
}

type TabKey = "lineup" | "check" | "train" | "log"

/**
 * The lineup an account's board opens on: Current, unless nobody is in it and
 * the Goal has a team. That is what a lineup planned signed out looks like
 * once the account has it, and an empty Current would read as a lost one.
 */
const openingBoard = (lineups: TrialsLineups): TrialsLineupKind => (isEmpty(lineups.current) && !isEmpty(lineups.goal) ? "goal" : "current")

/** The toast that offers Undo for "Put in a slot": one at a time, the newest press. */
const PUT_IN_TOAST = "team-trials-put-in"

/** What a race page's history entry carries: it was opened from the board, and on which place. */
interface RaceState {
	fromBoard?: boolean
	slot?: number
}

/** `?race=` as one of the five races, or null for the board (an unknown key included). */
const raceFromParam = (value: string | null): TrialsRaceKey | null => TRIALS_RACES.find((race) => race.key === value)?.key ?? null

export function TrialsPlanner({ owner, guest = false, rules, book, veterans, umas, skillsById, cards, byGameId, lineups, plans, refusals, plansKeepNotes, saveState, className, onLineup, onCommit }: {
	/** The account's handle: whose match the device remembers. */
	owner: string
	/**
	 * A signed-out visitor, whose lineups are on this device. They plan with
	 * umas only: veterans, a match file, stored matches and the Weekly log are
	 * an account's, so those offer sign-in (or are left out) instead of asking
	 * the server for anything.
	 */
	guest?: boolean
	rules: TeamTrialsRules
	book: TrialsBook
	veterans: TrainedUma[]
	/** The catalogue's umas, in its own order: what Train next lists from. */
	umas: CatalogueUma[]
	skillsById: Map<number, CatalogueSkill>
	/** The catalogue's support cards: a plan's deck. */
	cards: DeckCatalogue
	/** The catalogue by the game's ids: a race page's decks and parents. */
	byGameId: GameIdIndex
	lineups: TrialsLineups
	/** Every planned runner on the account (hooks/useTrialsLineups.ts). */
	plans: readonly TrialsPlannedRunner[]
	/** The server's sentence for each plan it turned down, by key. */
	refusals: ReadonlyMap<string, string>
	/** Whether the API keeps notes, as the plans it sent say; null before it has sent one (hooks/useTrialsLineups.ts). */
	plansKeepNotes: boolean | null
	saveState: PvpTeamsSaveState
	className: string | null
	onLineup: (kind: TrialsLineupKind, races: TrialsRaces) => void
	/** Lineups and plans changed together, saved plans first. */
	onCommit: (change: TrialsChange) => void
}) {
	const perRace = runnersPerRace(rules, className)
	// A guest opens on the Goal, or where they last switched to (the header comment). This component
	// only draws inside the /app loading gate, so the read never runs in the build-time render.
	const [which, setWhich] = useState<TrialsLineupKind>(() => (guest ? readGuestTrialsBoard() : openingBoard(lineups)))
	const [tab, setTab] = useState<TabKey>("lineup")
	// The race page that is open, from the URL (the header comment), and the place the picker is choosing for.
	const [params, setParams] = useSearchParams()
	const location = useLocation()
	const navigate = useNavigate()
	const raceState = (location.state ?? {}) as RaceState
	const openRace = raceFromParam(params.get("race"))
	const [picking, setPicking] = useState<TrialsPlace | null>(null)
	// The race whose bench "Plan an uma" was pressed: the picker opens with no place.
	const [planning, setPlanning] = useState<TrialsRaceKey | null>(null)
	// A veteran from the picker, side by side with the runner in the place being picked for.
	const [comparing, setComparing] = useState<{ veteran: TrainedUma; style: TrialsStyle } | null>(null)
	const [rulesOpen, setRulesOpen] = useState(false)
	const [confirmingReset, setConfirmingReset] = useState(false)
	const [readingMatch, setReadingMatch] = useState(false)
	// The board's "Match averages" switch as the player pressed it; null until they do,
	// when it follows the stored matches (the header comment, `averagesOn` below).
	const [averagesChoice, setAveragesChoice] = useState<boolean | null>(null)

	const current = lineups.current
	// A Goal that holds nothing reads as the Current lineup (the header comment).
	const goalRaces = isEmpty(lineups.goal) ? current : lineups.goal
	const onGoal = which === "goal"
	const races = onGoal ? goalRaces : current
	const save = (next: TrialsRaces) => onLineup(which, next)
	// The lineup not on the board, as it reads (a Goal that holds nothing reads as the Current lineup).
	const otherKind: TrialsLineupKind = onGoal ? "current" : "goal"
	const otherRaces = onGoal ? current : goalRaces
	/** A race page's plan edit: `races` is the board's lineup, `other` the other one. */
	const commitPage = (change: RacePageChange) => {
		const out: TrialsChange = { plans: change.plans }
		if (change.races) out[which] = change.races
		// An empty Goal is never written just because a plan's strategy changed on the Current lineup.
		if (change.other && !(otherKind === "goal" && isEmpty(lineups.goal))) out[otherKind] = change.other
		onCommit(out)
	}
	/**
	 * "Make active" on a race page: the veteran a trained plan became, in her
	 * place on the Current lineup and on the Goal only where it held her
	 * (teamTrialsLineup.ts makeActive). The lineups AS SAVED go in, not the
	 * Goal as it reads: an empty Goal reads as the Current lineup and stays
	 * unwritten, as commitPage keeps it, and so does a Goal she was not on.
	 */
	const activate = (place: TrialsPlace, veteran: TrainedUma) => {
		const next = makeActive(lineups.current, lineups.goal, which, place, veteran, book)
		onCommit(next.goal === lineups.goal ? { current: next.current } : next)
	}
	// The lineups and plans as they are when Undo is pressed, not as they were when its toast was made.
	const latest = useRef({ lineups, plans })
	useEffect(() => {
		latest.current = { lineups, plans }
	}, [lineups, plans])
	// The Undo belongs to this page's copy of the lineups: it goes when the page does.
	useEffect(() => () => void toast.dismiss(PUT_IN_TOAST), [])
	/**
	 * "Put in a slot" on a race page: a bench plan, or a veteran who ran the
	 * race before, in a place of the lineup on the board, with an Undo
	 * (teamTrialsPlans.ts putInSlot, takeBack). `slot` is who goes in. Undo
	 * goes to the lineup she was put on, whichever one shows by then, and gives
	 * back what was SAVED: a Goal that held nothing holds nothing again.
	 */
	const putRunnerIn = (place: TrialsPlace, slot: TrialsSlot) => {
		const kind = which
		const put = putInSlot({ saved: lineups[kind], races, plans }, place, slot, book, () => crypto.randomUUID())
		onCommit({ [kind]: put.races, plans: put.plans })
		toast(`${book.umasById.get(slot.uma)?.name ?? "Unknown uma"} is in slot ${place.index + 1}`, {
			id: PUT_IN_TOAST,
			action: {
				label: "Undo",
				onClick: () => {
					const now = latest.current
					const back = takeBack(put.move, { races: now.lineups[kind], other: now.lineups[kind === "goal" ? "current" : "goal"], plans: now.plans }, book)
					onCommit({ [kind]: back.races, plans: back.plans })
				},
			},
		})
	}
	/** An uma picked from the bench's "Plan an uma": a plan at the foot of the race's bench, on no slot. */
	const addBenchPlan = (race: TrialsRaceKey, uma: number, style: TrialsStyle) => {
		onCommit({ plans: addPlan(plans, newPlan(plans, { key: crypto.randomUUID(), race, uma, style })) })
		setPlanning(null)
	}

	// The Weekly log: read here, not in its tab, because the tab's cell shows this week's best.
	const log = useTeamTrialsWeeks(!guest)
	const thisWeek = log.data?.weeks.find((week) => week.week_start === log.data.this_week)
	// Who "Top runner" offers: the Current lineup's umas, each once, in board order.
	const runners = useMemo(() => {
		const ids = new Set(TRIALS_RACES.flatMap((race) => current[race.key]).flatMap((slot) => (slot ? [slot.uma] : [])))
		return [...ids].map((id) => ({ id, name: book.umasById.get(id)?.name ?? "Unknown uma" }))
	}, [current, book])
	// The game's classes by name, lowest first.
	const classNames = useMemo(() => gameClassNames(rules), [rules])

	// A read match file: what the device remembers of it, and what a Save does.
	const matchFile = useTrialsMatchFile({ owner, rules, umas, veterans, skillsById, current, className, classNames, onLineup })

	const average = useMemo(() => usualLevel(veterans), [veterans])
	const averaged = useMemo(() => usualCount(veterans), [veterans])
	// Nobody in the Current lineup (a guest who only plans, or that plan once it is an account's): the
	// Goal stands alone. There is no "Now" to measure it against, every slot would be marked "Changed",
	// and "Start over from current" would only empty it.
	const goalAlone = isEmpty(current)
	const goal = useMemo(() => goalSummary(rules, current, goalRaces, perRace, book), [rules, current, goalRaces, perRace, book])
	const currentRating = teamRating(rules, current, perRace, book)

	/** Open a place's race page as a new history entry, so Back returns to where the player was. */
	const goToRace = (place: TrialsPlace) => {
		navigate({ search: `?race=${place.race}` }, { state: { fromBoard: true, slot: place.index } satisfies RaceState })
	}
	/**
	 * Back to the board. Opened from the board, that is the browser's own Back
	 * (so the history holds no extra board entry); reached by a link, the race
	 * page is swapped for the board in place, since Back would leave the site.
	 */
	const leaveRace = () => {
		if (!openRace) return
		if (raceState.fromBoard) navigate(-1)
		else {
			const next = new URLSearchParams(params)
			next.delete("race")
			setParams(next, { replace: true })
		}
	}
	const openPlace = (place: TrialsPlace) => {
		// An empty place goes straight to the picker; a filled one opens her race's page.
		if (!slotAt(races, place)) setPicking(place)
		else goToRace(place)
	}
	// A pick lands where the picker was opened from: the board stays the board, a race page stays open.
	const pick = (place: TrialsPlace, slot: TrialsSlot) => {
		save(placeRunner(races, place, slot, book))
		setPicking(null)
		setComparing(null)
	}
	/** From a Score check line: that slot's race page, or the picker for an empty place. */
	const goToPlace = (place: TrialsPlace) => {
		setTab("lineup")
		if (slotAt(races, place)) goToRace(place)
		else setPicking(place)
	}
	/** From a match review card: to that place's race page on a lineup. */
	const showPlace = (kind: TrialsLineupKind, place: TrialsPlace) => {
		setWhich(kind)
		setTab("lineup")
		setPicking(null)
		goToRace(place)
	}
	const showPlaceless = (kind: TrialsLineupKind, next: TabKey) => {
		setWhich(kind)
		setTab(next)
		closeAll()
		leaveRace()
	}
	// A match file fills a lineup with veterans and a row of the log: an account's, both.
	const matchButton = guest ? null : (
		<GameButton icon={FileUp} small narrow="Match file" onClick={() => setReadingMatch(true)}>
			Read a match file
		</GameButton>
	)
	const closeAll = () => {
		setPicking(null)
		setPlanning(null)
		setComparing(null)
	}

	// A race page shows only on the Lineup tab; another tab is the way off it (see TrialsTabs below).
	const racePageOpen = tab === "lineup" && openRace !== null

	// Stored matches, read whenever the planner is up (the header comment). Never for a guest.
	const storedMatches = useTeamTrialsMatches(!guest)
	// The matches the figures are over ("RECENT MATCHES ONLY" in the header). The running week is
	// the server's word; until the log has loaded, the same rule on this device's clock.
	const matchWindow = useTrialsWindow()
	const [weekHere] = useState(() => weekStart(new Date()))
	const since = windowSince(matchWindow, log.data?.this_week ?? weekHere)
	const counted = useMemo(() => (storedMatches.data ? matchesSince(storedMatches.data.matches, since) : null), [storedMatches.data, since])
	const stats = useMemo(() => (counted ? runnerStats(counted) : null), [counted])
	// For the views that wait for the figures: null only when there are none to wait for
	// (the read failed, or a guest, whose read never starts and would "load" for good).
	const noMatches = guest || storedMatches.isError
	const statsOrLoading = stats ?? (noMatches ? null : "loading")
	// Nothing stored, nothing to narrow. Drawn while the list loads, since most players have one.
	const windowChoice = guest || storedMatches.data?.matches.length === 0 ? null : <WindowChoice />
	// The Ace note waits for the stored matches; a failed read leaves it the last match alone.
	const storedForCheck = counted ?? (noMatches ? undefined : "loading")
	const found = useMemo(
		() => findings({ rules, races, perRace, book, skillsById, lastMatch: matchFile.forAce, stored: storedForCheck, guest }),
		[rules, races, perRace, book, skillsById, matchFile.forAce, storedForCheck, guest]
	)
	/**
	 * A slot's figures in its race: by the game's id for her veteran, never by
	 * slot. A plan, or a veteran the import gave no game id, has none (null).
	 * Only called once the matches have loaded, so null never stands in for
	 * "not loaded yet".
	 */
	const statsOf = useCallback(
		(slot: TrialsSlot, race: TrialsRace): RunnerStats | null => {
			const key = slot.trained_uma != null ? runnerKeyOf(book.veteransById.get(slot.trained_uma), book.umasById) : null
			return key != null ? stats?.get(statsKey(key, race.key)) ?? null : null
		},
		[book, stats]
	)
	// Train next's places: null while the matches load, so the cards never draw in one order
	// and jump to another. A failed read leaves the places to Team Rank alone.
	const trainNext = useMemo(
		() => (storedMatches.isPending ? null : trainPlaces({ rules, races: current, perRace, book, veterans, statsOf: stats ? statsOf : null })),
		[storedMatches.isPending, rules, current, perRace, book, veterans, stats, statsOf]
	)
	/**
	 * Whether the board shows match averages: as the player pressed it, else on
	 * once the matches have loaded and cover at least one runner of the Current
	 * lineup, however long ago (the header comment). Off while they load, so the
	 * board shows its usual figures until the averages are there to show.
	 */
	const averagesOn = useMemo(() => {
		if (averagesChoice !== null) return averagesChoice
		if (!storedMatches.data) return false
		const ran = new Set(
			storedMatches.data.matches.flatMap((match) => match.runners.flatMap((runner) => (runner.import_key != null ? [statsKey(runnerKey(runner.import_key, runner.card), runner.race)] : [])))
		)
		return TRIALS_RACES.some((race) =>
			current[race.key].slice(0, perRace).some((slot) => {
				const key = slot?.trained_uma != null ? runnerKeyOf(book.veteransById.get(slot.trained_uma), book.umasById) : null
				return key != null && ran.has(statsKey(key, race.key))
			})
		)
	}, [averagesChoice, storedMatches.data, current, perRace, book])
	/**
	 * With "Match averages" on and the matches loaded: each column's averages
	 * added up (its foot) and the team's (the pill by the Team Rank), for the
	 * lineup on the board. Null while off or still loading, which is also what
	 * keeps the board on its usual figures: the slots, the feet and the pill
	 * switch together, never some of them.
	 */
	const averages = useMemo(
		() => (averagesOn && stats ? averageSums(races, perRace, statsOf) : null),
		[averagesOn, stats, races, perRace, statsOf]
	)
	// Each runner's skills with how often they fired, named from the catalogue by
	// the game's id. Null until both the tally and the catalogue are in; the
	// race page then shows her figures without the skill lines. Train next's cards
	// list the ones that fail to fire, so its tab reads it too.
	const matchSkills = useTeamTrialsMatchSkills(!guest && (racePageOpen || tab === "train"), since)
	const fires = useMemo(() => {
		if (!matchSkills.data || skillsById.size === 0) return null
		const byGameId = new Map([...skillsById.values()].flatMap((skill) => (skill.game_id != null ? [[skill.game_id, skill] as const] : [])))
		return skillFires(matchSkills.data, byGameId)
	}, [matchSkills.data, skillsById])
	// The Support Bonus: the file read just now, else the newest stored match that has one (the API
	// sends newest first), however old. A stored 0 is a file that didn't say, so it is passed over.
	const supportBonus = matchFile.match?.support || (storedMatches.data?.matches.find((match) => match.support > 0)?.support ?? null)
	const raceMatches: RaceMatches = counted && stats
		? { status: "ready", matches: counted, stats, fires }
		: storedMatches.isError
			? { status: "error" }
			: { status: "loading" }
	// The runner the picker would replace, when she is one of the player's veterans: who "Compare with" compares to.
	const pickingSlot = picking ? slotAt(races, picking) : null
	const pickingVeteran = picking && pickingSlot ? slotSubject(pickingSlot, book).veteran : undefined
	// The picker's first order: what a veteran's skills on record could score in the
	// place being picked for, on the strategy her card shows. Worked out once when
	// the picker opens, for every veteran on each strategy (a sort asks for each
	// many times over, and a few hundred short sums cost nothing). It is the race
	// page's "If all activate" for her there (`ifAllActivate`: before any bonus,
	// so the Ace's slot reads the same figure as the others), so the two never
	// show one runner two ways.
	const pickingRace = picking?.race ?? null
	const pickerOffers = useMemo(() => {
		const offers = new Map<string, number | null>()
		if (!pickingRace) return offers
		const race = trialsRace(pickingRace)
		for (const veteran of veterans) {
			for (const style of TRIALS_STYLES) {
				const offer = slotOffer(rules, veteran, race, style.key, skillsById)
				// Null when her skills are not on record: never a 0 she did not earn.
				offers.set(`${veteran.id}|${style.key}`, offer === "unknown" ? null : ifAllActivate(offer))
			}
		}
		return offers
	}, [pickingRace, veterans, rules, skillsById])
	const pickerOffer = useCallback((row: PickerRow) => pickerOffers.get(`${row.veteran.id}|${row.style}`) ?? null, [pickerOffers])
	const pickerSorts = useMemo<PickerSort[]>(
		() =>
			pickingRace
				? [
						{
							value: "offer",
							label: `Skill points on offer in ${trialsRace(pickingRace).label}`,
							// Null with no skills on record: she goes under everyone who has them, both ways round.
							figure: pickerOffer,
						},
					]
				: [],
		[pickingRace, pickerOffer]
	)
	// "Saved" shows for a lineup that exists; an untouched empty board says nothing.
	const hasLineup = saveState !== "idle" || !isEmpty(current) || !isEmpty(lineups.goal)

	const tabs: Array<TrialsTab<TabKey>> = [
		{
			key: "lineup", icon: Users, label: onGoal ? "Goal Lineup" : "Lineup", narrow: onGoal ? "Goal" : undefined,
			figure: String(placedCount(races, perRace)), note: `of ${perRace * TRIALS_RACES.length} placed`,
		},
		{ key: "check", icon: ClipboardCheck, label: "Score Check", narrow: "Check", figure: String(found.length), note: "to look at" },
		guest
			? { key: "train", icon: Dumbbell, label: "Train Next", narrow: "Train", figure: "Sign in", note: "to use it" }
			: { key: "train", icon: Dumbbell, label: "Train Next", narrow: "Train", figure: trainNext ? String(trainNext.length) : "–", note: trainNext?.length === 1 ? "slot" : "slots" },
		guest
			? { key: "log", icon: CalendarDays, label: "Weekly Log", narrow: "Log", figure: "Sign in", note: "to keep one" }
			: { key: "log", icon: CalendarDays, label: "Weekly Log", narrow: "Log", figure: thisWeek ? formatPoints(thisWeek.best_score) : "No match", note: "this week" },
	]
	const info = <InfoButton onClick={() => setRulesOpen(true)} />
	const page = useRankUpMotion({ which, races, book, perRace, drawn: tab === "lineup" && !racePageOpen })
	const gain = goal.then - goal.now

	return (
		<TrialsGuestContext value={guest}>
			<TrialsBar
				which={which}
				// A race page stays open across the switch, showing that lineup's runners.
				onWhich={(kind) => {
					setWhich(kind)
					if (guest) rememberGuestTrialsBoard(kind)
					closeAll()
				}}
				className={className}
				runners={runnersText(perRace)}
				saveState={saveState}
				saveMode={guest ? "guest" : "account"}
				hasLineup={hasLineup}
			/>
			<div ref={page} className={`${GAME_ROOT} g-page`}>
				<TrialsTabs
					tabs={tabs}
					value={tab}
					// Any tab, the Lineup one included, leaves a race page for the board.
					onChange={(next) => {
						setTab(next)
						closeAll()
						leaveRace()
					}}
				/>
				<section className="g-screen" data-view={tab} role="tabpanel" aria-label={tabs.find((entry) => entry.key === tab)?.label}>
					{racePageOpen && (
						<RacePage
							// Keyed by race, so a phone's runner tab starts over on each race.
							key={openRace}
							raceKey={openRace}
							rules={rules}
							book={book}
							races={races}
							current={current}
							other={otherRaces}
							otherName={onGoal ? "Current Lineup" : "Goal Lineup"}
							plans={plans}
							refusals={refusals}
							plansKeepNotes={plansKeepNotes}
							perRace={perRace}
							goal={onGoal}
							skillsById={skillsById}
							cards={cards}
							byGameId={byGameId}
							matches={raceMatches}
							windowChoice={windowChoice}
							support={supportBonus}
							teamRank={currentRating}
							startAt={raceState.slot ?? 0}
							fromBoard={raceState.fromBoard === true}
							onEdit={save}
							onCommit={commitPage}
							onMakeActive={activate}
							onPutInSlot={putRunnerIn}
							onPick={setPicking}
							onNewPlan={() => setPlanning(openRace)}
							onBack={leaveRace}
						/>
					)}
					{tab === "lineup" && !racePageOpen && (
						<>
							<TrialsStage
								book={book}
								races={races}
								// The stage's room for two emblems, Now and Goal.
								goal={onGoal && !goalAlone}
								ranks={
									onGoal && goalAlone ? (
										<RankEmblem rules={rules} value={goal.then} label="Goal" />
									) : onGoal ? (
										<>
											<RankEmblem rules={rules} value={goal.now} label="Now" />
											<span className="g-to" aria-hidden="true" />
											{/* The pill goes on the board's lineup's emblem: on the Goal, the Goal's. */}
											<RankEmblem rules={rules} value={goal.then} label="Goal" average={averages?.team} />
										</>
									) : (
										<RankEmblem rules={rules} value={currentRating} label="Your team" average={averages?.team} />
									)
								}
								info={info}
								tools={
									<>
										{matchButton}
										{!guest && (
											<GameButton icon={ChartColumn} small narrow="Averages" aria-pressed={averagesOn} onClick={() => setAveragesChoice(!averagesOn)}>
												Match averages
											</GameButton>
										)}
										{windowChoice}
										{/* Either lineup, each with its own Team Rank; the panel starts on the board's. */}
										<ShareLineupButton
											rules={rules}
											book={book}
											stats={statsOrLoading}
											current={{ races: current, rating: currentRating }}
											goal={{ races: goalRaces, rating: goal.then }}
											hasGoal={!sameRaces(goalRaces, current)}
											perRace={perRace}
											onBoard={which}
											className={className}
										/>
									</>
								}
								onOpen={openPlace}
							/>
							{!onGoal && matchFile.filled && (
								<p className="g-note">
									<FileUp aria-hidden="true" />
									<span>Lineup filled from your match of {matchPlayedText(matchFile.filled.playedAt)}.</span>
									<GameButton
										icon={Undo2}
										small
										onClick={() => matchFile.undoFill()}
									>
										Undo
									</GameButton>
								</p>
							)}
							{onGoal && !goalAlone && (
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
										{/* Stronger means a veteran trained again, and a guest has none. */}
										{!guest && (
											<GameButton icon={ChevronsUp} small narrow="All stronger" onClick={() => save(allStronger(goalRaces, current, book))}>
												Same team, all stronger
											</GameButton>
										)}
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
								changeOf={onGoal && !goalAlone ? (place) => goalChange(rules, current, goalRaces, place, book) : undefined}
								// Until the matches land the board keeps its usual figures: never "No matches" for a list not read yet.
								averageOf={averages ? statsOf : undefined}
								sums={averages?.columns}
								onOpen={openPlace}
							/>
						</>
					)}
					{tab === "check" && (
						<>
							<header className="g-head">
								{/* The score table is on this tab already, so its (i) is left off. */}
								<TitleBar />
								{windowChoice && <div className="g-head__tools">{windowChoice}</div>}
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
								{windowChoice && <div className="g-head__tools">{windowChoice}</div>}
							</header>
							<div className="g-body">
								{guest ? (
									<TrialsSignIn card text="to see who to train next." />
								) : (
									<TrainNext
										places={trainNext}
										fires={fires ?? (matchSkills.isError ? null : "loading")}
										onRetrySkills={() => void matchSkills.refetch()}
										book={book}
										average={average}
										averaged={averaged}
										umas={umas}
										races={current}
										review={
											matchFile.match &&
											matchFile.review && (
												<MatchReview
													match={matchFile.match}
													rows={matchFile.review}
													// The board's averages: the cards wait while they load, and read the match alone if the read failed.
													stats={statsOrLoading}
													current={current}
													onStronger={(place) => {
														onLineup("goal", makeStronger(goalRaces, place, current, book))
														showPlace("goal", place)
													}}
													onOpen={(place) => showPlace("current", place)}
												/>
											)
										}
									/>
								)}
							</div>
						</>
					)}
					{tab === "log" && (
						<>
							<header className="g-head">
								<TitleBar info={info} />
							</header>
							<div className="g-body">
								{guest ? (
									<TrialsSignIn card text="to keep a weekly log." />
								) : (
									<WeeklyLog
										log={log.data ?? null}
										status={log.isError ? "error" : log.data ? "ready" : "loading"}
										onRetry={() => void log.refetch()}
										umasById={book.umasById}
										runners={runners}
										classNames={classNames}
										className={className}
										matches={storedMatches.data?.matches}
										tools={matchButton}
									/>
								)}
							</div>
						</>
					)}
				</section>
			</div>

			{picking && (
				<TrialsPicker
					rules={rules}
					book={book}
					veterans={veterans}
					races={races}
					race={picking.race}
					place={picking}
					plans={plansOf(plans, picking.race)}
					sorts={pickerSorts}
					cardExtra={(row) => {
						const points = pickerOffer(row)
						return <small>{points == null ? "Skills not on record" : `${formatPoints(points)} on offer here`}</small>
					}}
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
					onPickPlan={(plan) => pick(picking, planSlot(plan))}
					onClose={() => setPicking(null)}
				/>
			)}
			{planning && !picking && (
				<TrialsPicker
					rules={rules}
					book={book}
					veterans={veterans}
					races={races}
					race={planning}
					place={null}
					onPick={() => undefined}
					onNewPlan={(uma, style) => addBenchPlan(planning, uma, style)}
					onClose={() => setPlanning(null)}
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
					lastMatchLine={matchFile.match ? (veteran) => lastMatchLine(matchFile.match as NonNullable<typeof matchFile.match>, veteran, book.umasById) : undefined}
					onSwap={() => pick(picking, newSlot(comparing.veteran.uma, comparing.style, comparing.veteran.id))}
					onClose={() => setComparing(null)}
				/>
			)}
			{rulesOpen && <RulesWindow rules={rules} onClose={() => setRulesOpen(false)} />}
			{readingMatch && (
				<MatchFileWindow
					rules={rules}
					book={matchFile.matchBook}
					log={log.data ?? null}
					logged={matchFile.logged}
					stored={storedMatches.data?.matches}
					saving={matchFile.saving}
					onSave={(choice) => {
						matchFile.apply(choice)
						setReadingMatch(false)
						// Land where the first thing ticked shows: the board, else the review. A log-only save stays put.
						if (choice.lineup) showPlaceless("current", "lineup")
						else if (choice.review) showPlaceless(which, "train")
					}}
					onSaveMany={(matches) => {
						matchFile.applyMany(matches)
						setReadingMatch(false)
					}}
					onClose={() => setReadingMatch(false)}
				/>
			)}
			{confirmingReset && (
				<GameWindow
					title="Start Over from Current"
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
								}}
							>
								Start over
							</GameButton>
						</>
					}
				>
					<div className="g-dialog__body">
						<p className="g-confirm">Your Goal Lineup becomes a copy of your Current Lineup. Its targets and plans are replaced.</p>
					</div>
				</GameWindow>
			)}
		</TrialsGuestContext>
	)
}
